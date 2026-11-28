import type { FocusSession, LiveSummary, LlmStatus, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  provider: 'auto',
  geminiApiKey: '',
  geminiModel: 'gemini-3.8-flash',
  openaiApiKey: '',
  openaiModel: 'gpt-5.4-mini',
  anthropicApiKey: '',
  anthropicModel: 'claude-sonnet-5-5',
  ollamaBaseUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  seedColor: '#6750A4',
  strictness: 'balanced',
  customTopics: [],
  allowedDomains: [],
  presetAllowlist: ['pomodoro', 'calc', 'dict', 'exam'],
  darkMode: 'system',
};

const SETTINGS_KEY = 'settings';
const SESSION_KEY = 'focusSession';
const LLM_STATUS_KEY = 'llmStatus';
const TEMP_PASSES_KEY = 'tempPasses';
const LIVE_SUMMARY_KEY = 'liveSummary';

export async function getSettings(): Promise<Settings> {
  const res = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(res[SETTINGS_KEY] as Partial<Settings> | undefined) };
}

export async function setSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

export async function getSession(): Promise<FocusSession | null> {
  const res = await chrome.storage.local.get(SESSION_KEY);
  return (res[SESSION_KEY] as FocusSession | undefined) ?? null;
}

export async function setSession(session: FocusSession | null): Promise<void> {
  if (session) await chrome.storage.local.set({ [SESSION_KEY]: session });
  else await chrome.storage.local.remove(SESSION_KEY);
}

// ── Live summary (instant popup paint) ─────────────────────────────────────

export async function getLiveSummary(): Promise<LiveSummary | null> {
  const res = await chrome.storage.local.get(LIVE_SUMMARY_KEY);
  return (res[LIVE_SUMMARY_KEY] as LiveSummary | undefined) ?? null;
}

export async function setLiveSummary(summary: LiveSummary): Promise<void> {
  await chrome.storage.local.set({ [LIVE_SUMMARY_KEY]: summary });
}

export async function getLlmStatus(): Promise<LlmStatus> {
  const res = await chrome.storage.local.get(LLM_STATUS_KEY);
  return (
    (res[LLM_STATUS_KEY] as LlmStatus | undefined) ?? {
      provider: 'auto',
      reachable: null,
      lastChecked: 0,
    }
  );
}

export async function setLlmStatus(status: LlmStatus): Promise<void> {
  await chrome.storage.local.set({ [LLM_STATUS_KEY]: status });
}

// ── Temporary passes (typed-sentence override) ──────────────────────────────

export async function getTempPasses(): Promise<Record<string, number>> {
  const res = await chrome.storage.session.get(TEMP_PASSES_KEY);
  return (res[TEMP_PASSES_KEY] as Record<string, number> | undefined) ?? {};
}

export async function grantTempPass(url: string, minutes = 5): Promise<number> {
  const passes = await getTempPasses();
  const until = Date.now() + minutes * 60 * 1000;
  passes[url] = until;
  // prune expired
  for (const k of Object.keys(passes)) {
    if (passes[k] < Date.now()) delete passes[k];
  }
  await chrome.storage.session.set({ [TEMP_PASSES_KEY]: passes });
  return until;
}

export async function hasTempPass(url: string): Promise<boolean> {
  const passes = await getTempPasses();
  const until = passes[url];
  if (!until) return false;
  if (until < Date.now()) {
    delete passes[url];
    await chrome.storage.session.set({ [TEMP_PASSES_KEY]: passes });
    return false;
  }
  return true;
}
