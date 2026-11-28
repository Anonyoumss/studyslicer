import { buildJudgePrompt } from './knowledge';
import type { LlmStatus, PageContext, Settings, Strictness } from './types';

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

function parseJudgeJson(text: string): LlmJudgeResult | null {
  // Extract the first JSON object from the response (models sometimes add prose).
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

async function geminiJudge(
  settings: Settings,
  prompt: string,
): Promise<LlmJudgeResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    settings.geminiModel,
  )}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': settings.geminiApiKey,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Gemini ${res.status}: ${body.slice(0, 160)}`);
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  const parsed = parseJudgeJson(text);
  if (!parsed) throw new Error('Gemini returned unparseable JSON');
  return parsed;
}

async function ollamaJudge(
  settings: Settings,
  prompt: string,
): Promise<LlmJudgeResult> {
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
          content:
            'You are a strict JSON classifier. Reply only with the requested JSON object.',
        },
        { role: 'user', content: prompt },
      ],
      options: { temperature: 0.1, num_predict: 300 },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Ollama ${res.status}: ${body.slice(0, 160)}`);
  }
  const data = (await res.json()) as { message?: { content?: string } };
  const parsed = parseJudgeJson(data.message?.content ?? '');
  if (!parsed) throw new Error('Ollama returned unparseable JSON');
  return parsed;
}

export async function probeProvider(
  settings: Settings,
): Promise<{ ok: boolean; provider?: string; model?: string; error?: string }> {
  const order: ('gemini' | 'ollama')[] =
    settings.provider === 'auto'
      ? settings.geminiApiKey
        ? ['gemini', 'ollama']
        : ['ollama', 'gemini']
      : [settings.provider];

  const errors: string[] = [];
  for (const p of order) {
    try {
      if (p === 'gemini') {
        if (!settings.geminiApiKey) {
          errors.push('gemini: no API key');
          continue;
        }
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          settings.geminiModel,
        )}:generateContent`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': settings.geminiApiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'Reply with {"ok":true}' }] }],
            generationConfig: { maxOutputTokens: 20, responseMimeType: 'application/json' },
          }),
        });
        if (res.ok) return { ok: true, provider: 'gemini', model: settings.geminiModel };
        errors.push(`gemini: HTTP ${res.status}`);
      } else {
        const base = settings.ollamaBaseUrl.replace(/\/+$/, '');
        const res = await fetch(`${base}/api/tags`, { method: 'GET' });
        if (!res.ok) {
          errors.push(`ollama: HTTP ${res.status}`);
          continue;
        }
        const data = (await res.json()) as { models?: { name: string }[] };
        const names = (data.models ?? []).map((m) => m.name);
        const hasModel = names.some(
          (n) => n === settings.ollamaModel || n.startsWith(settings.ollamaModel + ':') || n.split(':')[0] === settings.ollamaModel.split(':')[0],
        );
        if (hasModel || names.length === 0) {
          return { ok: true, provider: 'ollama', model: settings.ollamaModel };
        }
        errors.push(`ollama: model "${settings.ollamaModel}" not pulled (have: ${names.slice(0, 3).join(', ')})`);
      }
    } catch (e) {
      errors.push(`${p}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { ok: false, error: errors.join(' | ') || 'no provider reachable' };
}

/**
 * Ask the configured LLM whether the page is study-relevant.
 * Throws when no provider is reachable; caller falls back to heuristics.
 */
export async function judgeWithLlm(
  settings: Settings,
  ctx: PageContext,
): Promise<{ result: LlmJudgeResult; provider: 'gemini' | 'ollama' }> {
  const prompt = buildJudgePrompt(ctx, settings.strictness as Strictness, settings.customTopics);
  const order: ('gemini' | 'ollama')[] =
    settings.provider === 'auto'
      ? settings.geminiApiKey
        ? ['gemini', 'ollama']
        : ['ollama']
      : [settings.provider];

  let lastErr: unknown = null;
  for (const p of order) {
    try {
      const result = p === 'gemini' ? await geminiJudge(settings, prompt) : await ollamaJudge(settings, prompt);
      return { result, provider: p };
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
