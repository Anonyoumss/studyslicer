import { buildJudgePrompt } from './knowledge';
import type {
  ConcreteProvider,
  LlmStatus,
  PageContext,
  Settings,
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

// Latest model catalogues (Nov 2026) — surfaced as dropdowns in Settings.
export const MODEL_CATALOG: Record<ConcreteProvider, { id: string; label: string }[]> = {
  gemini: [
    { id: 'gemini-3.1-flash', label: 'gemini-3.1-flash — Lightweight default (cheap, fast)' },
    { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash — Recommended (fast & accurate)' },
    { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite — Ultra-fast / high volume' },
    { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen — Gemini 4 fast reasoning' },
    { id: 'gemini-4-neon', label: 'gemini-4-neon — Gemini 4 flagship' },
    { id: 'gemini-4-carbon', label: 'gemini-4-carbon — Gemini 4 deep reasoning' },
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

// ── Raw text generation per provider ────────────────────────────────────────

/** All configured Gemini keys (primary + rotation pool, deduped). */
export function geminiKeys(settings: Settings): string[] {
  const pool = [settings.geminiApiKey, ...(settings.geminiApiKeys ?? [])]
    .map((k) => k.trim())
    .filter(Boolean);
  return [...new Set(pool)];
}

/** True when the error is a rate-limit / quota failure worth rotating keys for. */
function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|403|quota|rate.?limit|resource.?exhausted/i.test(msg);
}

async function generateGeminiWithKey(key: string, model: string, prompt: string, maxTokens: number): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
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
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
}

async function generateGemini(settings: Settings, prompt: string, maxTokens = 400): Promise<string> {
  const keys = geminiKeys(settings);
  if (!keys.length) throw new Error('Gemini: no API key configured');
  let lastErr: unknown = null;
  for (const key of keys) {
    try {
      return await generateGeminiWithKey(key, settings.geminiModel, prompt, maxTokens);
    } catch (e) {
      lastErr = e;
      // Rotate to the next key only on quota/rate-limit errors.
      if (!isQuotaError(e) || key === keys[keys.length - 1]) break;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Gemini failed');
}

async function generateOpenAI(settings: Settings, prompt: string, maxTokens = 400): Promise<string> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: settings.openaiModel,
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

async function generateAnthropic(settings: Settings, prompt: string, maxTokens = 400): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': settings.anthropicApiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: settings.anthropicModel,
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

async function generateOllama(settings: Settings, prompt: string, maxTokens = 400): Promise<string> {
  const base = settings.ollamaBaseUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: settings.ollamaModel,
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

/** Generate raw text from a concrete provider. */
export async function generateText(
  provider: ConcreteProvider,
  settings: Settings,
  prompt: string,
  maxTokens = 400,
): Promise<string> {
  switch (provider) {
    case 'gemini':
      return generateGemini(settings, prompt, maxTokens);
    case 'openai':
      return generateOpenAI(settings, prompt, maxTokens);
    case 'anthropic':
      return generateAnthropic(settings, prompt, maxTokens);
    case 'ollama':
      return generateOllama(settings, prompt, maxTokens);
  }
}

function providerConfigured(p: ConcreteProvider, s: Settings): boolean {
  switch (p) {
    case 'gemini': return geminiKeys(s).length > 0;
    case 'openai': return !!s.openaiApiKey;
    case 'anthropic': return !!s.anthropicApiKey;
    case 'ollama': return true; // reachable or not is discovered by probing
  }
}

function providerOrder(settings: Settings): ConcreteProvider[] {
  const all: ConcreteProvider[] = ['gemini', 'openai', 'anthropic', 'ollama'];
  const configured = all.filter((p) => providerConfigured(p, settings));
  if (settings.provider === 'auto') return configured;
  return configured.filter((p) => p === settings.provider);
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

export async function probeProvider(
  settings: Settings,
): Promise<{ ok: boolean; provider?: ConcreteProvider; model?: string; error?: string }> {
  const order = providerOrder(settings);
  if (!order.length) return { ok: false, error: 'no provider configured' };

  const errors: string[] = [];
  for (const p of order) {
    try {
      if (p === 'gemini') {
        const key = geminiKeys(settings)[0];
        await generateGeminiWithKey(key, settings.geminiModel, 'Reply with {"ok":true}', 20);
        return { ok: true, provider: 'gemini', model: settings.geminiModel };
      }
      if (p === 'openai') {
        const res = await fetch('https://api.openai.com/v1/models', {
          headers: { Authorization: `Bearer ${settings.openaiApiKey}` },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return { ok: true, provider: 'openai', model: settings.openaiModel };
      }
      if (p === 'anthropic') {
        const res = await fetch('https://api.anthropic.com/v1/models', {
          headers: {
            'x-api-key': settings.anthropicApiKey,
            'anthropic-version': '2023-06-01',
          },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return { ok: true, provider: 'anthropic', model: settings.anthropicModel };
      }
      // ollama
      const base = settings.ollamaBaseUrl.replace(/\/+$/, '');
      const res = await fetch(`${base}/api/tags`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { models?: { name: string }[] };
      const names = (data.models ?? []).map((m) => m.name);
      const hasModel = names.some(
        (n) => n === settings.ollamaModel || n.split(':')[0] === settings.ollamaModel.split(':')[0],
      );
      if (hasModel || names.length === 0) {
        return { ok: true, provider: 'ollama', model: settings.ollamaModel };
      }
      errors.push(`ollama: model "${settings.ollamaModel}" not pulled`);
    } catch (e) {
      errors.push(`${p}: ${e instanceof Error ? e.message : String(e)}`);
    }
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
  const order = providerOrder(settings);
  if (!order.length) throw new Error('no LLM provider configured');

  let lastErr: unknown = null;
  for (const p of order) {
    try {
      const text = await generateText(p, settings, prompt);
      const parsed = parseJudgeJson(text);
      if (parsed) return { result: parsed, provider: p };
      throw new Error(`${p} returned unparseable JSON`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('LLM unavailable');
}

export function statusFromProbe(
  prev: LlmStatus,
  probe: { ok: boolean; provider?: string; model?: string; error?: string },
): LlmStatus {
  return {
    provider: (probe.provider as LlmStatus['provider']) ?? prev.provider,
    reachable: probe.ok,
    model: probe.model ?? prev.model,
    lastChecked: Date.now(),
    lastError: probe.ok ? undefined : probe.error,
  };
}
