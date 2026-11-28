// ── StudySlicer shared types ────────────────────────────────────────────────

export type FocusMode = 'gat' | 'sat' | 'both';

export type Category =
  | 'SAT Math'
  | 'SAT Reading/Writing'
  | 'GAT Quantitative'
  | 'GAT Verbal'
  | 'Distraction'
  | 'Uncategorized';

export type VerdictValue = 'ALLOWED' | 'BLOCKED';

export type LlmProvider = 'gemini' | 'ollama' | 'auto';

export type Strictness = 'lenient' | 'balanced' | 'strict';

export interface Settings {
  provider: LlmProvider;
  geminiApiKey: string;
  geminiModel: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  seedColor: string;
  strictness: Strictness;
  customTopics: string[]; // user-defined study topics
  allowedDomains: string[];
  darkMode: 'system' | 'light' | 'dark';
}

export interface FocusSession {
  mode: FocusMode;
  startedAt: number; // epoch ms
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
  focusMode?: FocusMode | null;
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
  | 'llm-gemini'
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
  query?: string;
  snippet: string; // top ~300 chars of visible text / video description
  engine?: string;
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
  | { type: 'GET_POPUP_STATE' }
  | { type: 'SET_FOCUS_MODE'; mode: FocusMode | null }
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
  byCategory: { category: Category; seconds: number; count: number }[];
  byDay: { date: string; seconds: number; allowedSeconds: number; blockedSeconds: number }[];
  searchesToday: number;
  blockedToday: number;
}
