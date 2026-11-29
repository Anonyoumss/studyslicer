import { buildJudgePrompt } from './knowledge';
import type {
  ApiEntry,
  ConcreteProvider,
  LlmStatus,
  PageContext,
  Settings,
  VaultProvider,
} from './types';

export interface LlmJudgeResult {
  allowed: boolean;
  subject: string;
  reason: string;
  keywords: string[];
}

interface RawJudge {
  allowed?: boolean;
  subject?: string;
  reason?: string;
  keywords?: unknown;
}

// Latest model catalogues — surfaced as dropdowns in the API key vault.
export const MODEL_CATALOG: Record<ConcreteProvider, { id: string; label: string }[]> = {
  gemini: [
    { id: 'gemini-3.1-flash-lite', label: 'gemini-3.1-flash-lite — Default (ultra-fast, low cost)' },
    { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite — Fast high-volume' },
    { id: 'gemini-3.6-flash', label: 'gemini-3.6-flash — Balanced' },
    { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash — High-capability Flash' },
    { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen — Gemini 4 fast' },
    { id: 'gemini-4-neon', label: 'gemini-4-neon — Gemini 4 flagship' },
  ],
  openai: [
    { id: 'gpt-5.4-mini', label: 'gpt-5.4-mini — Fast & cost-effective' },
    { id: 'gpt-5.6-luna', label: 'gpt-5.6-luna — Fast workload model' },
    { id: 'gpt-5.6-terra', label: 'gpt-5.6-terra — Balanced intelligence' },
    { id: 'gpt-6.1-terra', label: 'gpt-6.1-terra — Latest GPT-6.1' },
    { id: 'gpt-6-sol', label: 'gpt-6-sol — Flagship reasoning' },
  ],
  anthropic: [
    { id: 'claude-haiku-5-5', label: 'claude-haiku-5-5 — Fastest / lowest latency' },
    { id: 'claude-sonnet-5-5', label: 'claude-sonnet-5-5 — Latest balanced Sonnet 5.5' },
    { id: 'claude-opus-5-5', label: 'claude-opus-5-5 — Flagship Opus 5.5' },
  ],
  ollama: [], // free-form local model name
};

/** Fallback models tried automatically when a Gemini model ID 404s. */
const GEMINI_404_FALLBACKS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'];

function parseJudgeJson(text: string): LlmJudgeResult | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const raw = JSON.parse(match[0]) as RawJudge;
    if (typeof raw.allowed !== 'boolean') return null;
    const keywords = Array.isArray(raw.keywords)
      ? raw.keywords.filter((k): k is string => typeof k === 'string').slice(0, 5)
      : [];
    return {
      allowed: raw.allowed,
      subject: typeof raw.subject === 'string' ? raw.subject : 'Uncategorized',
      reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 200) : '',
      keywords,
    };
  } catch {
    return null;
  }
}

// ── Unified API key vault ───────────────────────────────────────────────────

/** All configured Gemini keys (primary + rotation pool, deduped). */
export function geminiKeys(settings: Settings): string[] {
  const pool = [settings.geminiApiKey, ...(settings.geminiApiKeys ?? [])]
    .map((k) => k.trim())
    .filter(Boolean);
  return [...new Set(pool)];
}

let entrySeq = 0;
export function newEntryId(): string {
  return `e${Date.now().toString(36)}${(entrySeq++).toString(36)}`;
}

/**
 * Ordered list of usable credentials. When the vault has entries it is
 * authoritative; otherwise legacy single-provider fields are synthesised
 * into entries (one per Gemini key for rotation).
 */
export function entriesFor(settings: Settings): ApiEntry[] {
  if (settings.apiEntries?.length) {
    // Vault order is authoritative: every enabled entry is tried
    // top-to-bottom with automatic failover.
    return settings.apiEntries.filter((e) => e.enabled !== false);
  }
  const legacy: ApiEntry[] = [];
  for (const key of geminiKeys(settings)) {
    legacy.push({ id: `legacy-gemini-${key.slice(-6)}`, provider: 'gemini', apiKey: key, baseUrl: '', model: settings.geminiModel, enabled: true });
  }
  if (settings.openaiApiKey) {
    legacy.push({ id: 'legacy-openai', provider: 'openai', apiKey: settings.openaiApiKey, baseUrl: '', model: settings.openaiModel, enabled: true });
  }
  if (settings.anthropicApiKey) {
    legacy.push({ id: 'legacy-anthropic', provider: 'anthropic', apiKey: settings.anthropicApiKey, baseUrl: '', model: settings.anthropicModel, enabled: true });
  }
  legacy.push({ id: 'legacy-ollama', provider: 'ollama', apiKey: settings.ollamaBaseUrl, baseUrl: '', model: settings.ollamaModel, enabled: true });
  if (settings.provider === 'auto') return legacy;
  return legacy.filter((e) => e.provider === settings.provider);
}

// ── Per-entry cooldowns (in-memory, service-worker lifetime) ────────────────

const cooldowns = new Map<string, number>();
const COOLDOWN_MS = 60_000;

function cooledDown(entry: ApiEntry): boolean {
  const until = cooldowns.get(entry.id) ?? 0;
  if (until <= Date.now()) {
    cooldowns.delete(entry.id);
    return false;
  }
  return true;
}

function markCooldown(entry: ApiEntry): void {
  cooldowns.set(entry.id, Date.now() + COOLDOWN_MS);
}

/** True when the error is a rate-limit / quota / model failure worth failing over for. */
function isRetryableEntryError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|40[34]|50[0-9]|quota|rate.?limit|resource.?exhausted|not.?found|timeout|network|failed to fetch|fetch/i.test(msg);
}

// ── Raw text generation per vault entry ─────────────────────────────────────

async function generateGeminiEntry(entry: ApiEntry, prompt: string, maxTokens: number): Promise<string> {
  const models = [entry.model, ...GEMINI_404_FALLBACKS.filter((m) => m !== entry.model)];
  let lastErr: unknown = null;
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': entry.apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: maxTokens,
              responseMimeType: 'application/json',
            },
          }),
        },
      );
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Gemini ${res.status}${body ? ` ${body.slice(0, 120)}` : ''}`);
      }
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      if (model !== entry.model) entry.model = model; // remember working fallback
      return text;
    } catch (e) {
      lastErr = e;
      const msg = e instanceof Error ? e.message : String(e);
      // Only fall back to other models on 404 / not-found errors.
      if (!/404|not.?found/i.test(msg)) break;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Gemini failed');
}

async function generateOpenAIEntry(entry: ApiEntry, prompt: string, maxTokens: number): Promise<string> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${entry.apiKey}`,
    },
    body: JSON.stringify({
      model: entry.model,
      temperature: 0.1,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content ?? '';
}

async function generateAnthropicEntry(entry: ApiEntry, prompt: string, maxTokens: number): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': entry.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: entry.model,
      max_tokens: maxTokens,
      temperature: 0.1,
      system: 'Reply with strict JSON only. No markdown, no prose.',
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}`);
  const data = (await res.json()) as {
    content?: { type: string; text?: string }[];
  };
  return (data.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
}

async function generateOllamaEntry(entry: ApiEntry, prompt: string, maxTokens: number): Promise<string> {
  const base = (entry.apiKey || entry.baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: entry.model,
      stream: false,
      format: 'json',
      messages: [
        {
          role: 'system',
          content: 'You are a strict JSON classifier. Reply only with the requested JSON object.',
        },
        { role: 'user', content: prompt },
      ],
      options: { temperature: 0.1, num_predict: maxTokens },
    }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}`);
  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content ?? '';
}

async function generateCustomOpenAIEntry(entry: ApiEntry, prompt: string, maxTokens: number): Promise<string> {
  const base = (entry.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(entry.apiKey ? { Authorization: `Bearer ${entry.apiKey}` } : {}),
    },
    body: JSON.stringify({
      model: entry.model,
      temperature: 0.1,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Custom ${res.status}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content ?? '';
}

export async function generateWithEntry(entry: ApiEntry, prompt: string, maxTokens = 400): Promise<string> {
  switch (entry.provider as VaultProvider) {
    case 'gemini': return generateGeminiEntry(entry, prompt, maxTokens);
    case 'openai': return generateOpenAIEntry(entry, prompt, maxTokens);
    case 'anthropic': return generateAnthropicEntry(entry, prompt, maxTokens);
    case 'ollama': return generateOllamaEntry(entry, prompt, maxTokens);
    case 'custom-openai': return generateCustomOpenAIEntry(entry, prompt, maxTokens);
  }
}

export interface SmartResult {
  text: string;
  provider: ConcreteProvider;
  entry: ApiEntry;
}

/** Map a vault provider onto the concrete provider used for verdict sources. */
export function concreteOf(p: VaultProvider): ConcreteProvider {
  return p === 'custom-openai' ? 'openai' : p;
}

/**
 * Try every enabled vault entry in order. On failure the entry is cooled
 * down and the next one is tried — classification never hard-fails while
 * any credential remains.
 */
export async function generateSmart(
  settings: Settings,
  prompt: string,
  maxTokens = 400,
): Promise<SmartResult> {
  const entries = entriesFor(settings);
  if (!entries.length) throw new Error('no API key configured');
  let lastErr: unknown = null;
  for (const entry of entries) {
    if (cooledDown(entry)) continue;
    try {
      const text = await generateWithEntry(entry, prompt, maxTokens);
      cooldowns.delete(entry.id);
      return { text, provider: concreteOf(entry.provider), entry };
    } catch (e) {
      lastErr = e;
      if (isRetryableEntryError(e)) markCooldown(entry);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('All API entries failed');
}

/** Generate raw text via the legacy (provider, settings) signature. */
export async function generateText(
  provider: ConcreteProvider,
  settings: Settings,
  prompt: string,
  maxTokens = 400,
): Promise<string> {
  const entry: ApiEntry = {
    id: `legacy-${provider}`,
    provider,
    apiKey:
      provider === 'gemini'
        ? (geminiKeys(settings)[0] ?? '')
        : provider === 'openai'
          ? settings.openaiApiKey
          : provider === 'anthropic'
            ? settings.anthropicApiKey
            : settings.ollamaBaseUrl,
    baseUrl: '',
    model: modelFor(provider, settings),
    enabled: true,
  };
  return generateWithEntry(entry, prompt, maxTokens);
}

export function modelFor(provider: ConcreteProvider, s: Settings): string {
  switch (provider) {
    case 'gemini': return s.geminiModel;
    case 'openai': return s.openaiModel;
    case 'anthropic': return s.anthropicModel;
    case 'ollama': return s.ollamaModel;
  }
}

// ── Probing ─────────────────────────────────────────────────────────────────

export async function probeEntry(entry: ApiEntry): Promise<{ ok: boolean; model?: string; error?: string }> {
  try {
    if (entry.provider === 'openai' || entry.provider === 'custom-openai') {
      const base = (entry.provider === 'custom-openai' ? entry.baseUrl : 'https://api.openai.com/v1').replace(/\/+$/, '');
      const res = await fetch(`${base}/models`, {
        headers: entry.apiKey ? { Authorization: `Bearer ${entry.apiKey}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { ok: true, model: entry.model };
    }
    if (entry.provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': entry.apiKey,
          'anthropic-version': '2023-06-01',
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { ok: true, model: entry.model };
    }
    if (entry.provider === 'ollama') {
      const base = (entry.apiKey || entry.baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
      const res = await fetch(`${base}/api/tags`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { models?: { name: string }[] };
      const names = (data.models ?? []).map((m) => m.name);
      const hasModel = names.some(
        (n) => n === entry.model || n.split(':')[0] === entry.model.split(':')[0],
      );
      if (hasModel || names.length === 0) return { ok: true, model: entry.model };
      throw new Error(`model "${entry.model}" not pulled`);
    }
    // gemini — real generateContent probe so 404 model IDs surface here too
    await generateGeminiEntry(entry, 'Reply with {"ok":true}', 20);
    return { ok: true, model: entry.model };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function probeProvider(
  settings: Settings,
): Promise<{ ok: boolean; provider?: ConcreteProvider; model?: string; detail?: string; error?: string }> {
  const entries = entriesFor(settings);
  if (!entries.length) return { ok: false, error: 'no API key configured' };
  const errors: string[] = [];
  // Probe EVERY enabled entry in order — the first healthy one wins and is
  // reported as the serving provider (later entries = automatic fallbacks).
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const probe = await probeEntry(entry);
    if (probe.ok) {
      return {
        ok: true,
        provider: concreteOf(entry.provider),
        model: probe.model,
        detail: i === 0 ? undefined : `fallback · ${entry.provider} #${i + 1}`,
      };
    }
    errors.push(`${entry.provider}: ${probe.error}`);
  }
  return { ok: false, error: errors.join(' | ') || 'no provider reachable' };
}

// ── Judge ───────────────────────────────────────────────────────────────────

export async function judgeWithLlm(
  settings: Settings,
  ctx: PageContext,
  topics: string[],
): Promise<{ result: LlmJudgeResult; provider: ConcreteProvider }> {
  const prompt = buildJudgePrompt(ctx, settings.strictness, topics);
  const { text, provider } = await generateSmart(settings, prompt);
  const parsed = parseJudgeJson(text);
  if (!parsed) throw new Error(`${provider} returned unparseable JSON`);
  return { result: parsed, provider };
}

export function statusFromProbe(
  prev: LlmStatus,
  probe: { ok: boolean; provider?: string; model?: string; detail?: string; error?: string },
): LlmStatus {
  return {
    provider: (probe.provider as LlmStatus['provider']) ?? prev.provider,
    reachable: probe.ok,
    model: probe.model ?? prev.model,
    detail: probe.ok ? probe.detail : undefined,
    lastChecked: Date.now(),
    lastError: probe.ok ? undefined : probe.error,
  };
}
