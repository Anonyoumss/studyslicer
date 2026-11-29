import {
  db,
  getCachedVerdict,
  getLearnedKeywords,
  learnKeywords,
  putCachedVerdict,
} from './db';
import {
  DISTRACTION_DOMAINS,
  effectiveAllowedDomains,
  effectiveSessionTopics,
  SOCIAL_DISTRACTION_DOMAINS,
} from './knowledge';
import { classifyHeuristic } from './heuristics';
import { generateText, judgeWithLlm, probeProvider, statusFromProbe } from './llm';
import {
  getLlmStatus,
  getPomodoro,
  getSession,
  getSettings,
  getTempPasses,
  hasTempPass,
  isRewardActive,
  setLlmStatus,
} from './settings';
import { geminiKeys } from './llm';
import type {
  Category,
  ConcreteProvider,
  LlmStatus,
  PageContext,
  VerdictResult,
} from './types';

const VALID_CATEGORIES: Category[] = [
  'SAT Math',
  'SAT Reading/Writing',
  'GAT Quantitative',
  'GAT Verbal',
  'Custom Topic',
  'Distraction',
  'Uncategorized',
];

function normalizeCategory(s: string): Category {
  return (VALID_CATEGORIES as string[]).includes(s) ? (s as Category) : 'Uncategorized';
}

const PROVIDER_SOURCE: Record<ConcreteProvider, VerdictResult['source']> = {
  gemini: 'llm-gemini',
  openai: 'llm-openai',
  anthropic: 'llm-anthropic',
  ollama: 'llm-ollama',
};

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Full classification pipeline:
 *   temp pass → preset/user allowlist → cache → Tier-1 heuristics
 *   → session-aware rules → LLM judge → offline fallback
 */
export async function classify(ctx: PageContext): Promise<VerdictResult> {
  const settings = await getSettings();
  const session = await getSession();
  const sessionActive = session !== null;
  const topics = effectiveSessionTopics(
    session?.mode,
    session?.topics,
    settings.customTopics,
  );
  const allowedDomains = effectiveAllowedDomains(
    settings.presetAllowlist,
    settings.allowedDomains,
  );

  // 0a. Silent 25/5 reward window — guilt-free break: nothing is blocked.
  const pomodoro = await getPomodoro();
  if (isRewardActive(pomodoro)) {
    return {
      verdict: 'ALLOWED',
      category: 'Uncategorized',
      reason: 'Reward break window — pages are not blocked right now.',
      source: 'reward',
    };
  }

  // 0b. Temporary pass from typed-sentence override.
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
      source: cached.source,
    };
  }

  // 2. Tier-1 instant heuristics (includes preset + user allowlists).
  const learned = await getLearnedKeywords();
  // Custom-session topics act as strong local keywords even before expansion.
  const topicBoosts =
    session?.mode === 'custom' && session.topics?.length
      ? session.topics.map((t) => ({
          keyword: t.toLowerCase(),
          category: 'Custom Topic' as Category,
          weight: 4,
        }))
      : [];
  const heur = classifyHeuristic(
    ctx,
    [...learned, ...topicBoosts],
    allowedDomains,
    sessionActive ? settings.strictness : 'lenient',
    sessionActive,
  );
  if (heur.result) {
    await cacheResult(ctx, heur.result);
    return heur.result;
  }

  // 3. Zero-grace social/distraction block while a session is active:
  //    if the page is a known social/chat domain and heuristics found no
  //    study signal, block immediately — no LLM round-trip needed.
  if (sessionActive) {
    const domain = domainOf(ctx.url);
    const isSocial = SOCIAL_DISTRACTION_DOMAINS.some((d) => domain === d || domain.endsWith('.' + d));
    const hasStudySignal = heur.matchedKeywords.length > 0;
    if (isSocial && !hasStudySignal && ctx.kind !== 'chat-prompt') {
      const verdict: VerdictResult = {
        verdict: 'BLOCKED',
        category: 'Distraction',
        reason: `"${domain}" is off-topic for your ${session.mode.toUpperCase()} session.`,
        source: 'heuristic',
      };
      await cacheResult(ctx, verdict);
      return verdict;
    }
  }

  // 4. LLM judge — session topics steer the decision. Skipped entirely when
  //    no focus session is active (saves quota; heuristics + fallback suffice
  //    for passive logging).
  if (sessionActive) {
    try {
    const { result, provider } = await judgeWithLlm(settings, ctx, topics);
    const verdict: VerdictResult = {
      verdict: result.allowed ? 'ALLOWED' : 'BLOCKED',
      category: normalizeCategory(result.subject),
      reason: result.reason || `Classified by ${provider}.`,
      source: PROVIDER_SOURCE[provider],
      keywords: result.keywords,
    };
    await cacheResult(ctx, verdict);
    if (result.allowed && result.keywords.length) {
      await learnKeywords(result.keywords, verdict.category, 'llm');
    }
      void refreshLlmStatus();
      return verdict;
    } catch {
      void refreshLlmStatus();
    }
  }

  // 5. Offline fallback — best-effort heuristic guess; never hard-blocks
  //    except obvious distraction domains under strict mode + active session.
  const fallback: VerdictResult = {
    verdict: 'ALLOWED',
    category: 'Uncategorized',
    reason:
      'AI providers unreachable — used local keyword heuristics. Configure an LLM provider for smarter blocking.',
    source: 'fallback',
    keywords: heur.matchedKeywords,
  };
  if (sessionActive && settings.strictness === 'strict' && heur.matchedKeywords.length === 0) {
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
    const session = await getSession();
    const topics = effectiveSessionTopics(
      session?.mode,
      session?.topics,
      settings.customTopics,
    );
    if (!topics.length) return;
    const fp = topicsFingerprint(topics);
    const res = await chrome.storage.local.get(EXPANSION_KEY);
    if (res[EXPANSION_KEY] === fp) return;
    const learned = await expandCustomTopics(topics);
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
 * Ask the configured LLM provider(s) for study keywords related to the given
 * topics and store them locally for offline/rate-limit resilience.
 * Providers are tried in auto order (Gemini → OpenAI → Anthropic → Ollama).
 */
export async function expandCustomTopics(topics?: string[]): Promise<number> {
  const settings = await getSettings();
  const session = await getSession();
  const list =
    topics ??
    effectiveSessionTopics(session?.mode, session?.topics, settings.customTopics);
  if (!list.length) return 0;

  const prompt = `List up to 40 short keywords or search phrases (1-4 words each) that a student would search while studying these topics. Reply with JSON only: {"keywords": ["..."]}\n\nTopics:\n${list
    .map((t) => `- ${t}`)
    .join('\n')}`;

  const order: ConcreteProvider[] =
    settings.provider === 'auto'
      ? (['gemini', 'openai', 'anthropic', 'ollama'] as ConcreteProvider[])
      : [settings.provider as ConcreteProvider];

  const hasKey: Record<ConcreteProvider, boolean> = {
    gemini: geminiKeys(settings).length > 0,
    openai: !!settings.openaiApiKey,
    anthropic: !!settings.anthropicApiKey,
    ollama: true,
  };

  for (const p of order) {
    if (p !== 'ollama' && !hasKey[p]) continue;
    try {
      const text = await generateText(p, settings, prompt, 500);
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
  const domain = domainOf(url);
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
