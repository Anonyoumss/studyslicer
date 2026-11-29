// ── StudySlicer shared types ────────────────────────────────────────────────

export type SessionMode =
  | 'sat' | 'saat' | 'gat' | 'kfupm' | 'step' | 'ielts' | 'toefl' | 'custom';

/** @deprecated kept for backwards compatibility with v1/v2 stored sessions */
export type FocusMode = 'gat' | 'sat' | 'both';

export type Category =
  | 'SAT Math'
  | 'SAT Reading/Writing'
  | 'SAAT'
  | 'GAT Quantitative'
  | 'GAT Verbal'
  | 'KFUPM'
  | 'STEP'
  | 'IELTS'
  | 'TOEFL'
  | 'Custom Topic'
  | 'Distraction'
  | 'Uncategorized';

export type VerdictValue = 'ALLOWED' | 'BLOCKED';

export type LlmProvider = 'auto' | 'gemini' | 'openai' | 'anthropic' | 'ollama';
export type ConcreteProvider = 'gemini' | 'openai' | 'anthropic' | 'ollama';

export type Strictness = 'lenient' | 'balanced' | 'strict';
export type UiTheme = 'academic' | 'signal';
export type AccentId = 'navy' | 'ochre' | 'teal' | 'amber' | 'custom';
export type UiLanguage = 'en' | 'ar';

export interface Settings {
  provider: LlmProvider;
  geminiApiKey: string;          // primary key (legacy single-key field)
  geminiApiKeys: string[];       // multi-key rotation pool
  geminiModel: string;
  openaiApiKey: string;
  openaiModel: string;
  anthropicApiKey: string;
  anthropicModel: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  strictness: Strictness;
  customTopics: string[];
  allowedDomains: string[];
  presetAllowlist: string[];
  darkMode: 'system' | 'light' | 'dark';
  theme: UiTheme;
  accent: AccentId;
  accentCustom: string;
  language: UiLanguage;
  popupPresets: SessionMode[]; // which presets (max 4) show in the popup
  companionEnabled: boolean;
  companionMotto: string;
  companionDreamImages: string[];
  dreamUniversity: string;
  dreamExam: string;
  dreamScore: string;
}

export interface FocusSession {
  mode: SessionMode;
  startedAt: number;
  topics?: string[];
}

/** Silent 25/5 Pomodoro state. */
export interface PomodoroState {
  cycleActiveMs: number;  // verified-active ms accumulated in current 25-min cycle
  rewardUntil: number;    // epoch ms; > now means a 5-min reward window is open
}

export const POMODORO_WORK_MS = 25 * 60 * 1000;
export const POMODORO_REWARD_MS = 5 * 60 * 1000;

/** Pre-computed summary stored in chrome.storage.local for instant popup paint. */
export interface LiveSummary {
  session: FocusSession | null;
  elapsedSeconds: number;
  todayStats: {
    searches: number;
    blocked: number;
    allowedSeconds: number;
    blockedSeconds: number;
  };
  llmStatus: LlmStatus;
  pomodoro: PomodoroState;
  updatedAt: number;
}

export interface StudySlice {
  id?: number;
  timestamp: number;
  durationSeconds: number;
  domain: string;
  url: string;
  pageTitle: string;
  searchQuery?: string;
  category: Category;
  verdict: VerdictValue;
  aiReason: string;
  focusMode?: SessionMode | null;
}

export interface SearchRecord {
  id?: number;
  timestamp: number;
  engine: string;
  query: string;
  url: string;
  tabId: number;
}

export interface VerdictCacheEntry {
  key: string;
  url: string;
  verdict: VerdictValue;
  category: Category;
  reason: string;
  source: VerdictSource;
  createdAt: number;
  expiresAt: number;
}

export type VerdictSource =
  | 'cache'
  | 'heuristic'
  | 'domain'
  | 'preset'
  | 'llm-gemini'
  | 'llm-openai'
  | 'llm-anthropic'
  | 'llm-ollama'
  | 'fallback'
  | 'temp-pass'
  | 'reward';

export interface VerdictResult {
  verdict: VerdictValue;
  category: Category;
  reason: string;
  source: VerdictSource;
  keywords?: string[];
}

export interface LearningEntry {
  id?: number;
  keyword: string;
  category: Category;
  source: 'llm' | 'user-topic' | 'user-manual';
  weight: number;
  createdAt: number;
}

export interface PageContext {
  url: string;
  title: string;
  query?: string;
  snippet: string;
  engine?: string;
  kind?: 'page' | 'chat-prompt';
}

export interface LlmStatus {
  provider: LlmProvider;
  reachable: boolean | null;
  model?: string;
  lastChecked: number;
  lastError?: string;
}

// ── Message protocol (typed) ────────────────────────────────────────────────

export type Message =
  | { type: 'CLASSIFY'; ctx: PageContext }
  | { type: 'GET_VERDICT_STATE'; tabId: number }
  | { type: 'EVAL_PAGE'; tabId: number }
  | { type: 'SHOW_BLOCK'; tabId: number; reason: string; category: Category }
  | { type: 'HIDE_BLOCK'; tabId: number }
  | { type: 'OVERRIDE'; url: string; sentence: string }
  | { type: 'ACTIVITY'; kind?: 'input' | 'video' }
  | { type: 'GET_POPUP_STATE' }
  | { type: 'GET_LIVE_SUMMARY' }
  | { type: 'SET_FOCUS_MODE'; mode: SessionMode | null; topics?: string[] }
  | { type: 'END_SESSION'; reason: string }
  | { type: 'OPEN_DASHBOARD' }
  | { type: 'GET_LOG'; limit?: number; offset?: number }
  | { type: 'GET_ANALYTICS'; days?: number }
  | { type: 'GET_SETTINGS' }
  | { type: 'SET_SETTINGS'; settings: Partial<Settings> }
  | { type: 'GET_LLM_STATUS' }
  | { type: 'PROBE_LLM' }
  | { type: 'GET_STREAK' }
  | { type: 'GET_COMPANION_STATE' }
  | { type: 'COMPANION_HINT' }
  | { type: 'SUGGEST_TOPICS' }
  | { type: 'CLEAR_DATA' }
  | { type: 'TEST_CONNECTION' };

export interface PopupState {
  session: FocusSession | null;
  elapsedSeconds: number;
  todayStats: {
    searches: number;
    blocked: number;
    allowedSeconds: number;
    blockedSeconds: number;
  };
  llmStatus: LlmStatus;
  pomodoro: PomodoroState;
  currentTab?: { url: string; verdict: VerdictResult } | null;
}

export interface CompanionState {
  session: FocusSession | null;
  todayActiveSeconds: number;
  streak: number;
  pomodoro: PomodoroState;
  motto: string;          // generated dream line (falls back to user motto)
  userMotto: string;
  dreamImages: string[];
  topics: string[];
  goal: { university: string; exam: string; score: string };
}

export interface LogEntry {
  kind: 'slice' | 'search';
  timestamp: number;
  url: string;
  title?: string;
  query?: string;
  engine?: string;
  category?: Category;
  verdict?: VerdictValue;
  reason?: string;
  durationSeconds?: number;
}

export interface Analytics {
  days: number;
  totalSeconds: number;
  allowedSeconds: number;
  blockedSeconds: number;
  blockRate: number;
  byCategory: { category: Category; seconds: number; count: number; share: number }[];
  byDay: { date: string; seconds: number; allowedSeconds: number; blockedSeconds: number }[];
  searchesToday: number;
  blockedToday: number;
}
