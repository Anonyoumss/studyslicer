// ── StudySlicer shared types ────────────────────────────────────────────────

export type SessionMode = 'sat' | 'gat' | 'both' | 'custom';

/** @deprecated kept for backwards compatibility with v1 stored sessions */
export type FocusMode = 'gat' | 'sat' | 'both';

export type Category =
  | 'SAT Math'
  | 'SAT Reading/Writing'
  | 'GAT Quantitative'
  | 'GAT Verbal'
  | 'Custom Topic'
  | 'Distraction'
  | 'Uncategorized';

export type VerdictValue = 'ALLOWED' | 'BLOCKED';

export type LlmProvider = 'auto' | 'gemini' | 'openai' | 'anthropic' | 'ollama';
export type ConcreteProvider = 'gemini' | 'openai' | 'anthropic' | 'ollama';

export type Strictness = 'lenient' | 'balanced' | 'strict';

export interface Settings {
  provider: LlmProvider;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  openaiModel: string;
  anthropicApiKey: string;
  anthropicModel: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  seedColor: string;
  strictness: Strictness;
  customTopics: string[]; // user-defined study topics (also feed Custom sessions)
  allowedDomains: string[];
  presetAllowlist: string[]; // ids of enabled ALWAYS_ALLOWED presets
  darkMode: 'system' | 'light' | 'dark';
}

export interface FocusSession {
  mode: SessionMode;
  startedAt: number; // epoch ms
  topics?: string[]; // snapshot of topics for 'custom' mode
}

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
  updatedAt: number;
}

export interface StudySlice {
  id?: number;
  timestamp: number; // epoch ms when slice started/last updated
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
  key: string; // hash(url + title)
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
  | 'temp-pass';

export interface VerdictResult {
  verdict: VerdictValue;
  category: Category;
  reason: string;
  source: VerdictSource;
  keywords?: string[]; // study terms learned from this verdict
}

export interface LearningEntry {
  id?: number;
  keyword: string;
  category: Category;
  source: 'llm' | 'user-topic' | 'user-manual';
  weight: number; // hit count
  createdAt: number;
}

export interface PageContext {
  url: string;
  title: string;
  query?: string; // search query OR submitted chat prompt
  snippet: string; // top ~300 chars of visible text / video description
  engine?: string;
  kind?: 'page' | 'chat-prompt'; // 'chat-prompt' = intercepted AI-chatbot submission
}

export interface LlmStatus {
  provider: LlmProvider;
  reachable: boolean | null; // null = not yet probed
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
  | { type: 'OPEN_DASHBOARD' }
  | { type: 'GET_LOG'; limit?: number; offset?: number }
  | { type: 'GET_ANALYTICS'; days?: number }
  | { type: 'GET_SETTINGS' }
  | { type: 'SET_SETTINGS'; settings: Partial<Settings> }
  | { type: 'GET_LLM_STATUS' }
  | { type: 'PROBE_LLM' }
  | { type: 'GET_STREAK' }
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
  currentTab?: { url: string; verdict: VerdictResult } | null;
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
  blockRate: number; // 0..1
  byCategory: { category: Category; seconds: number; count: number; share: number }[];
  byDay: { date: string; seconds: number; allowedSeconds: number; blockedSeconds: number }[];
  searchesToday: number;
  blockedToday: number;
}
