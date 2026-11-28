import { db, getCachedVerdict, getLearnedKeywords, learnKeywords, putCachedVerdict } from './db';
import { classifyHeuristic } from './heuristics';
import { DISTRACTION_DOMAINS, domainOf } from './knowledge';
import { judgeWithLlm, probeProvider, statusFromProbe } from './llm';
import { getLlmStatus, getSettings, getTempPasses, hasTempPass, setLlmStatus } from './settings';
import type { Category, LlmStatus, PageContext, VerdictResult } from './types';

const VALID_CATEGORIES: Category[] = [
  'SAT Math',
  'SAT Reading/Writing',
  'GAT Quantitative',
  'GAT Verbal',
  'Distraction',
  'Uncategorized',
];

function normalizeCategory(s: string): Category {
  return (VALID_CATEGORIES as string[]).includes(s) ? (s as Category) : 'Uncategorized';
}

/**
 * Full classification pipeline:
 *   temp pass → cache → Tier-1 heuristics → LLM judge → offline fallback
 */
export async function classify(ctx: PageContext): Promise<VerdictResult> {
  const settings = await getSettings();

  // 0. Temporary pass from typed-sentence override.
  if (await hasTempPass(ctx.url)) {
    return {
      verdict: 'ALLOWED',
      category: 'Uncategorized',
      reason: 'Temporary pass active (typed-sentence override).',
      source: 'temp-pass',
    };
  }

  // 1. 24h verdict cache.
  const cached = await getCachedVerdict(ctx.url, ctx.title);
  if (cached) {
    return {
      verdict: cached.verdict,
      category: cached.category,
      reason: cached.reason,
      source: 'cache',
    };
  }

  // 2. Tier-1 instant heuristics.
  const learned = await getLearnedKeywords();
  const heur = classifyHeuristic(ctx, learned, settings.allowedDomains, settings.strictness);
  if (heur.result) {
    await cacheResult(ctx, heur.result);
    if (heur.result.verdict === 'ALLOWED' && heur.result.keywords?.length) {
      await learnKeywords(heur.result.keywords, heur.result.category, 'llm');
    }
    return heur.result;
  }

  // 3. LLM judge.
  try {
    const { result, provider } = await judgeWithLlm(settings, ctx);
    const verdict: VerdictResult = {
      verdict: result.allowed ? 'ALLOWED' : 'BLOCKED',
      category: normalizeCategory(result.subject),
      reason: result.reason || `Classified by ${provider}.`,
      source: provider === 'gemini' ? 'llm-gemini' : 'llm-ollama',
      keywords: result.keywords,
    };
    await cacheResult(ctx, verdict);
    // Learn study keywords so the offline heuristic layer improves over time.
    if (result.allowed && result.keywords.length) {
      await learnKeywords(result.keywords, verdict.category, 'llm');
    }
    void refreshLlmStatus();
    return verdict;
  } catch {
    void refreshLlmStatus();
  }

  // 4. Offline fallback — best-effort heuristic guess.
  const fallback: VerdictResult = {
    verdict: heur.matchedKeywords.length > 0 ? 'ALLOWED' : 'ALLOWED', // never hard-block offline
    category: heur.matchedKeywords.length ? 'Uncategorized' : 'Uncategorized',
    reason:
      'AI providers unreachable — used local keyword heuristics. Configure Gemini or Ollama for smarter blocking.',
    source: 'fallback',
    keywords: heur.matchedKeywords,
  };
  // Under strict mode we can still block obvious distractions offline.
  if (settings.strictness === 'strict' && heur.matchedKeywords.length === 0) {
    const domain = domainOf(ctx.url);
    if (DISTRACTION_DOMAINS.some((d) => domain.includes(d.split('/')[0]))) {
      fallback.verdict = 'BLOCKED';
      fallback.category = 'Distraction';
      fallback.reason = 'Strict mode offline fallback: known distraction domain.';
    }
  }
  await cacheResult(ctx, fallback);
  return fallback;
}

async function cacheResult(ctx: PageContext, v: VerdictResult): Promise<void> {
  await putCachedVerdict(ctx.url, ctx.title, {
    verdict: v.verdict,
    category: v.category,
    reason: v.reason,
    source: v.source,
  });
}

let lastProbe = 0;
let probing: Promise<LlmStatus> | null = null;

/** Probe LLM reachability, throttled to once per 60s. */
export async function refreshLlmStatus(force = false): Promise<LlmStatus> {
  const now = Date.now();
  if (!force && now - lastProbe < 60_000) return getLlmStatus();
  if (probing) return probing;
  probing = (async () => {
    const settings = await getSettings();
    const prev = await getLlmStatus();
    const probe = await probeProvider(settings);
    const next = statusFromProbe(prev, probe);
    await setLlmStatus(next);
    lastProbe = Date.now();
    probing = null;
    // Whenever the AI comes online, refresh the offline keyword cache for
    // user-configured topics (no-op if already expanded for these topics).
    if (next.reachable) void maybeExpandCustomTopics();
    return next;
  })();
  return probing;
}

const EXPANSION_KEY = 'topicsExpandedHash';
let expansionInFlight = false;

function topicsFingerprint(topics: string[]): string {
  let h = 5381;
  for (const ch of topics.join('|').toLowerCase()) {
    h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0;
  }
  return h.toString(36);
}

/** Expand custom topics into local keywords once per unique topic set. */
async function maybeExpandCustomTopics(): Promise<void> {
  if (expansionInFlight) return;
  expansionInFlight = true;
  try {
    const settings = await getSettings();
    if (!settings.customTopics.length) return;
    const fp = topicsFingerprint(settings.customTopics);
    const res = await chrome.storage.local.get(EXPANSION_KEY);
    if (res[EXPANSION_KEY] === fp) return; // already expanded for these topics
    const learned = await expandCustomTopics();
    if (learned > 0) {
      await chrome.storage.local.set({ [EXPANSION_KEY]: fp });
    }
  } catch {
    /* offline or provider error — retry on next probe */
  } finally {
    expansionInFlight = false;
  }
}

/**
 * When the LLM is reachable, expand user custom topics into concrete study
 * keywords stored locally — keeps the extension useful offline afterwards.
 */
export async function expandCustomTopics(): Promise<number> {
  const settings = await getSettings();
  if (!settings.customTopics.length) return 0;

  const prompt = `List up to 40 short keywords or search phrases (1-4 words each) that a student would search while studying these topics. Reply with JSON only: {"keywords": ["..."]}\n\nTopics:\n${settings.customTopics
    .map((t) => `- ${t}`)
    .join('\n')}`;

  // Gemini is primary; Ollama is the optional local fallback. Each provider
  // is tried independently so one failing doesn't block the other.
  const attempts: { name: 'gemini' | 'ollama'; run: () => Promise<string> }[] = [];

  if (settings.geminiApiKey && settings.provider !== 'ollama') {
    attempts.push({
      name: 'gemini',
      run: async () => {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            settings.geminiModel,
          )}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': settings.geminiApiKey,
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
            }),
          },
        );
        if (!res.ok) throw new Error(`gemini HTTP ${res.status}`);
        const data = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      },
    });
  }

  if (settings.provider !== 'gemini') {
    attempts.push({
      name: 'ollama',
      run: async () => {
        const base = settings.ollamaBaseUrl.replace(/\/+$/, '');
        const res = await fetch(`${base}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: settings.ollamaModel,
            stream: false,
            format: 'json',
            messages: [{ role: 'user', content: prompt }],
            options: { temperature: 0.3, num_predict: 500 },
          }),
        });
        if (!res.ok) throw new Error(`ollama HTTP ${res.status}`);
        const data = (await res.json()) as { message?: { content?: string } };
        return data.message?.content ?? '';
      },
    });
  }

  for (const attempt of attempts) {
    try {
      const text = await attempt.run();
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) continue;
      const parsed = JSON.parse(match[0]) as { keywords?: unknown };
      const keywords = Array.isArray(parsed.keywords)
        ? parsed.keywords.filter((k): k is string => typeof k === 'string')
        : [];
      if (keywords.length) {
        await learnKeywords(keywords, 'Uncategorized', 'user-topic');
        return keywords.length;
      }
    } catch {
      // try next provider
    }
  }
  return 0;
}

/** Store a blocked attempt when the override sentence is submitted. */
export async function recordOverride(
  url: string,
  title: string,
  sentence: string,
): Promise<void> {
  const domain = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  })();
  await db.slices.add({
    timestamp: Date.now(),
    durationSeconds: 0,
    domain,
    url,
    pageTitle: title,
    category: 'Distraction',
    verdict: 'BLOCKED',
    aiReason: `Override used: "${sentence.slice(0, 80)}…"`,
  });
}

export { getTempPasses };
