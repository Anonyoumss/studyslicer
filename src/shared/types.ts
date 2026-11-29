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
/** Vault entry provider — adds OpenAI-compatible custom endpoints. */
export type VaultProvider = ConcreteProvider | 'custom-openai';

export type ApiEntryStatus = 'untested' | 'active' | 'rate-limited' | 'invalid';

/** One row in the unified API key vault. */
export interface ApiEntry {
  id: string;
  provider: VaultProvider;
  apiKey: string;      // API key, or Ollama base URL when provider==='ollama'
  baseUrl: string;     // custom-openai endpoint (e.g. https://openrouter.ai/api/v1)
  model: string;       // model ID (free text allowed)
  enabled: boolean;
  status?: ApiEntryStatus;
  lastError?: string;
}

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
  customAllowedKeywords: string[]; // offline topic keywords that force-allow
  allowedDomains: string[];
  presetAllowlist: string[];
  darkMode: 'system' | 'light' | 'dark';
  theme: UiTheme;
  accent: AccentId;
  accentCustom: string;
  language: UiLanguage;
  popupPresets: SessionMode[]; // which presets (max 4) show in the popup
  pomodoroMode: 'adaptive' | 'standard';
  companionEnabled: boolean;
  companionMotto: string;
  companionDreamImages: string[];
  dreamUniversity: string;
  dreamTrack: string;        // admissions template id, '' = custom
  dreamTests: DreamTest[];   // multi-test requirements builder
  applicationDeadline: string; // ISO yyyy-mm-dd or ''
  upcomingDates: UpcomingDate[];
  // Legacy single-goal fields kept for backwards compatibility.
  dreamExam: string;
  dreamScore: string;
  apiEntries: ApiEntry[]; // unified key vault (authoritative when non-empty)
}

export interface FocusSession {
  mode: SessionMode;
  startedAt: number;
  topics?: string[];
}

export interface DreamTest {
  id: string;
  name: string;        // e.g. 'GAT / القدرات', 'SAT', 'IELTS'
  targetScore: string; // e.g. '98%', '1550', '7.0'
  examDate: string;    // ISO yyyy-mm-dd or ''
}

/** Locally cached dream-goal image (data URL) in IndexedDB. */
export interface DreamImageRow {
  id?: number;
  university: string;   // lowercase query key
  dataUrl: string;
  sourceUrl: string;
  createdAt: number;
}

export interface UpcomingDate {
  label: string;       // e.g. 'GAT registration', 'SAT exam'
  date: string;        // ISO yyyy-mm-dd
}

/** Silent Pomodoro state. Adaptive mode warps break display (5:00 shown / 3:00 real). */
export interface PomodoroState {
  cycleActiveMs: number;   // verified-active ms accumulated in current work block
  rewardUntil: number;     // epoch ms; > now means a break window is open
  workTargetMs: number;    // ms of work required for the current block
  rewardMs: number;        // real ms of the active/next break
  rewardWarp: number;      // display multiplier for the active break (5/3 or 1)
  blocksDone: number;      // completed work blocks this session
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
  | 'reward'
  | 'offline-keyword'
  | 'offline-strict';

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
  detail?: string; // e.g. "fallback · openai #2" when a later vault entry serves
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
  | { type: 'OVERRIDE'; url: string; sentence: string } // legacy — unused since v0.0.7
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
  | { type: 'LOOKUP_DATES' }
  | { type: 'TEST_API_ENTRY'; entry: ApiEntry }
  | {
      type: 'REQUEST_PASS';
      url: string;
      title?: string;
      text: string;
      kind: 'study' | 'emergency';
    }
  | {
      type: 'COMPANION_ACTION';
      action: 'explain' | 'quiz' | 'progress';
      url?: string;
      title?: string;
    }
  | { type: 'EXPORT_DATA'; includeKeys: boolean }
  | { type: 'IMPORT_DATA'; data: unknown }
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
  goal: {
    university: string;
    track: string;
    tests: DreamTest[];
    deadline: string;
    dates: UpcomingDate[];
  };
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
