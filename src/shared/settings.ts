import type {
  FocusSession,
  LiveSummary,
  LlmStatus,
  PomodoroState,
  Settings,
} from './types';
import { POMODORO_REWARD_MS, POMODORO_WORK_MS } from './types';

export const DEFAULT_SETTINGS: Settings = {
  provider: 'gemini',
  geminiApiKey: '',
  geminiApiKeys: [],
  geminiModel: 'gemini-3.1-flash-lite',
  openaiApiKey: '',
  openaiModel: 'gpt-5.4-mini',
  anthropicApiKey: '',
  anthropicModel: 'claude-sonnet-5-5',
  ollamaBaseUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  strictness: 'balanced',
  customTopics: [],
  customAllowedKeywords: [],
  allowedDomains: [],
  presetAllowlist: ['pomodoro', 'desmos', 'dict', 'khan'],
  darkMode: 'system',
  theme: 'academic',
  accent: 'navy',
  accentCustom: '#1C2B4A',
  language: 'en',
  popupPresets: ['sat', 'gat', 'saat', 'custom'],
  pomodoroMode: 'adaptive',
  companionEnabled: true,
  companionMotto: '',
  companionDreamImages: [],
  dreamUniversity: '',
  dreamTrack: '',
  dreamTests: [],
  applicationDeadline: '',
  upcomingDates: [],
  dreamExam: '',
  dreamScore: '',
  apiEntries: [],
};

// Rename allowlist preset ids across versions.
const PRESET_ID_MIGRATION: Record<string, string> = {
  calc: 'desmos',
};

const SETTINGS_KEY = 'settings';
const SESSION_KEY = 'focusSession';
const LLM_STATUS_KEY = 'llmStatus';
const TEMP_PASSES_KEY = 'tempPasses';
const LIVE_SUMMARY_KEY = 'liveSummary';
const POMODORO_KEY = 'pomodoro';
const LAST_END_KEY = 'lastSessionEnd';

export async function getSettings(): Promise<Settings> {
  const res = await chrome.storage.local.get(SETTINGS_KEY);
  const s = { ...DEFAULT_SETTINGS, ...(res[SETTINGS_KEY] as Partial<Settings> | undefined) };
  // Migrate legacy single key into the rotation pool.
  if (s.geminiApiKey && !s.geminiApiKeys.includes(s.geminiApiKey)) {
    s.geminiApiKeys = [s.geminiApiKey, ...s.geminiApiKeys];
  }
  if (!s.geminiApiKeys.length && s.geminiApiKey) s.geminiApiKeys = [s.geminiApiKey];
  // Migrate legacy preset ids + dropped fields.
  const migrated = (s.presetAllowlist ?? []).map((id) => PRESET_ID_MIGRATION[id] ?? id);
  s.presetAllowlist = [...new Set(migrated)];
  s.popupPresets = (s.popupPresets ?? []).filter((m) =>
    ['sat', 'saat', 'gat', 'kfupm', 'step', 'ielts', 'toefl', 'custom'].includes(m),
  ).slice(0, 4);
  if (!s.popupPresets.length) s.popupPresets = [...DEFAULT_SETTINGS.popupPresets];
  // @ts-expect-error legacy field removed in 0.0.4
  delete s.quietHours;
  // v0.0.5 defaults for new fields.
  s.pomodoroMode = s.pomodoroMode === 'standard' ? 'standard' : 'adaptive';
  s.dreamTrack = s.dreamTrack ?? '';
  s.dreamTests = Array.isArray(s.dreamTests) ? s.dreamTests : [];
  s.applicationDeadline = s.applicationDeadline ?? '';
  s.upcomingDates = Array.isArray(s.upcomingDates) ? s.upcomingDates : [];
  // v0.0.6 defaults.
  s.customAllowedKeywords = Array.isArray(s.customAllowedKeywords) ? s.customAllowedKeywords : [];
  s.apiEntries = Array.isArray(s.apiEntries) ? s.apiEntries : [];
  return s;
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

// ── Pomodoro (silent 25/5) ─────────────────────────────────────────────────

export const POMODORO_DEFAULTS = {
  workMs: 25 * 60 * 1000,
  adaptiveWorkMs: 20 * 60 * 1000,
  standardBreakMs: 5 * 60 * 1000,
  adaptiveFirstBreakRealMs: 3 * 60 * 1000, // displays as 05:00 at 5/3 warp
  adaptiveBreakRealMs: 2 * 60 * 1000,     // 02:00 micro-break thereafter
};

export async function getPomodoro(): Promise<PomodoroState> {
  const res = await chrome.storage.local.get(POMODORO_KEY);
  const p = (res[POMODORO_KEY] as PomodoroState | undefined) ?? {
    cycleActiveMs: 0,
    rewardUntil: 0,
    workTargetMs: POMODORO_DEFAULTS.workMs,
    rewardMs: POMODORO_DEFAULTS.standardBreakMs,
    rewardWarp: 1,
    blocksDone: 0,
  };
  // Fill fields added in v0.0.5 for stored v0.0.4 states.
  p.workTargetMs = p.workTargetMs || POMODORO_DEFAULTS.workMs;
  p.rewardMs = p.rewardMs || POMODORO_DEFAULTS.standardBreakMs;
  p.rewardWarp = p.rewardWarp || 1;
  p.blocksDone = p.blocksDone || 0;
  return p;
}

export async function setPomodoro(p: PomodoroState): Promise<void> {
  await chrome.storage.local.set({ [POMODORO_KEY]: p });
}

export function isRewardActive(p: PomodoroState, now = Date.now()): boolean {
  return p.rewardUntil > now;
}

export { POMODORO_WORK_MS, POMODORO_REWARD_MS };

// ── Session end audit ───────────────────────────────────────────────────────

export async function recordSessionEnd(reason: string): Promise<void> {
  await chrome.storage.local.set({
    [LAST_END_KEY]: { reason, at: Date.now() },
  });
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
