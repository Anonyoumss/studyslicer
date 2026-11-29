import { db, startOfDay } from '../shared/db';
import { classify } from '../shared/classifier';
import { extractSearchQuery, isYouTubeWatchUrl } from '../shared/knowledge';
import {
  getLlmStatus,
  getPomodoro,
  getSession,
  getSettings,
  isRewardActive,
  setLiveSummary,
  setPomodoro,
  POMODORO_DEFAULTS,
} from '../shared/settings';
import type {
  Category,
  LiveSummary,
  PageContext,
  PomodoroState,
  SessionMode,
  VerdictResult,
} from '../shared/types';

const TICK_MS = 30_000;
const ACTIVITY_WINDOW_MS = 45_000;

interface TrackedTab {
  tabId: number;
  windowId: number;
  url: string;
  title: string;
  query?: string;
  engine?: string;
  domain: string;
  sliceStart: number;
  accumulatedMs: number;
  lastTick: number;
  verdict?: VerdictResult;
  sliceId?: number;
}

const tracked = new Map<number, TrackedTab>();
const lastVerdicts = new Map<number, VerdictResult>();
const lastActivity = new Map<number, number>(); // tabId → last user-activity ts
let systemIdle = false;
let focusedWindowId: number = chrome.windows.WINDOW_ID_NONE;
let lastTickAt = Date.now();

function isHttpUrl(url: string | undefined): url is string {
  return !!url && (url.startsWith('http://') || url.startsWith('https://'));
}

/** Active tabs: tabId → windowId. */
async function activeTabs(): Promise<Map<number, number>> {
  const tabs = await chrome.tabs.query({ active: true });
  const out = new Map<number, number>();
  for (const t of tabs) {
    if (t.id !== undefined) out.set(t.id, t.windowId);
  }
  return out;
}

/** Real user activity reported by the content script (input or playing video). */
export function noteActivity(tabId: number): void {
  lastActivity.set(tabId, Date.now());
}

export function setFocusedWindow(windowId: number): void {
  focusedWindowId = windowId;
}

/** Persist the currently-open slice row (create or update). */
async function persistSlice(tab: TrackedTab): Promise<void> {
  const focus = await getSession();
  const data = {
    timestamp: tab.sliceStart,
    durationSeconds: Math.max(1, Math.round(tab.accumulatedMs / 1000)),
    domain: tab.domain,
    url: tab.url,
    pageTitle: tab.title,
    searchQuery: tab.query,
    category: tab.verdict?.category ?? ('Uncategorized' as Category),
    verdict: tab.verdict?.verdict ?? ('ALLOWED' as const),
    aiReason: tab.verdict?.reason ?? '',
    focusMode: (focus?.mode ?? null) as SessionMode | null,
  };
  if (tab.sliceId !== undefined) {
    await db.slices.update(tab.sliceId, data);
  } else {
    tab.sliceId = await db.slices.add(data);
  }
}

async function closeSlice(tab: TrackedTab): Promise<void> {
  const now = Date.now();
  // Attribute the unticked tail (up to two tick intervals) so short visits
  // that never survived a 30 s tick still land in analytics.
  if (
    tab.verdict?.verdict === 'ALLOWED' &&
    (tab.accumulatedMs > 0 || tab.sliceId !== undefined)
  ) {
    tab.accumulatedMs += Math.min(now - tab.lastTick, TICK_MS * 2);
  }
  // Blocked visits are audit-worthy even with zero study seconds.
  const blocked = tab.verdict?.verdict === 'BLOCKED';
  if (tab.accumulatedMs <= 0 && tab.sliceId === undefined && !blocked) return;
  await persistSlice(tab);
}

let pomodoro: PomodoroState = {
  cycleActiveMs: 0,
  rewardUntil: 0,
  workTargetMs: POMODORO_DEFAULTS.workMs,
  rewardMs: POMODORO_DEFAULTS.standardBreakMs,
  rewardWarp: 1,
  blocksDone: 0,
};
let pomodoroLoaded = false;

async function ensurePomodoro(): Promise<PomodoroState> {
  if (!pomodoroLoaded) {
    pomodoro = await getPomodoro();
    pomodoroLoaded = true;
  }
  return pomodoro;
}

function countsTowardStudy(tab: TrackedTab, windowId: number | undefined, now: number): boolean {
  if (focusedWindowId === chrome.windows.WINDOW_ID_NONE) return false;
  if (windowId !== focusedWindowId) return false;
  if (systemIdle) return false;
  // Only ALLOWED pages count as study time.
  if (tab.verdict?.verdict !== 'ALLOWED') return false;
  // Reward window is a break — it never accrues study seconds.
  if (isRewardActive(pomodoro, now)) return false;
  // Real engagement: input or playing video within the last 45 s.
  const last = lastActivity.get(tab.tabId) ?? tab.lastTick;
  return now - last < ACTIVITY_WINDOW_MS;
}

/** Called on every alarm tick. */
export async function tick(): Promise<void> {
  const now = Date.now();
  const dt = Math.min(now - lastTickAt, TICK_MS * 2);
  lastTickAt = now;

  const active = await activeTabs();
  const focus = await getSession();
  await ensurePomodoro();

  let anyCounting = false;
  for (const tab of tracked.values()) {
    const windowId = active.get(tab.tabId);
    const isActiveTab = windowId !== undefined;
    if (isActiveTab && focus !== null && countsTowardStudy(tab, windowId, now)) {
      tab.accumulatedMs += dt;
      tab.lastTick = now;
      anyCounting = true;
      await persistSlice(tab);
    }
  }

  // Pomodoro engine. Adaptive mode (default): Block 1 = 25:00 verified study,
  // then a break displayed as 05:00 that really lasts 3:00 (5/3 warp), then
  // repeating 20:00 study / 02:00 micro-break blocks. Standard mode: flat
  // 25:00 / 05:00. No notifications, ever — the UI derives display time.
  if (anyCounting && !isRewardActive(pomodoro, now)) {
    pomodoro.cycleActiveMs += dt;
    const target = pomodoro.workTargetMs || POMODORO_DEFAULTS.workMs;
    if (pomodoro.cycleActiveMs >= target) {
      pomodoro.cycleActiveMs = 0;
      pomodoro.blocksDone += 1;
      const settings = await getSettings();
      const adaptive = settings.pomodoroMode !== 'standard';
      const isFirstBreak = pomodoro.blocksDone === 1;
      if (adaptive && isFirstBreak) {
        pomodoro.rewardMs = POMODORO_DEFAULTS.adaptiveFirstBreakRealMs;
        pomodoro.rewardWarp = 5 / 3;
      } else if (adaptive) {
        pomodoro.rewardMs = POMODORO_DEFAULTS.adaptiveBreakRealMs;
        pomodoro.rewardWarp = 1;
      } else {
        pomodoro.rewardMs = POMODORO_DEFAULTS.standardBreakMs;
        pomodoro.rewardWarp = 1;
      }
      pomodoro.rewardUntil = now + pomodoro.rewardMs;
      // Next work block: adaptive compresses to 20:00 after block 1.
      pomodoro.workTargetMs = adaptive ? POMODORO_DEFAULTS.adaptiveWorkMs : POMODORO_DEFAULTS.workMs;
    }
    void setPomodoro(pomodoro);
  }
  // Reward expiry cleanup (cycle stays at 0 — next work period starts fresh).
  if (isRewardActive(pomodoro, now) === false && pomodoro.rewardUntil > 0 && pomodoro.rewardUntil <= now) {
    pomodoro.rewardUntil = 0;
    pomodoro.rewardWarp = 1;
    void setPomodoro(pomodoro);
  }

  await updateLiveSummary();
}

export function markIdle(idle: boolean): void {
  systemIdle = idle;
}

/** Start tracking a tab (or reset tracking after navigation). */
export async function trackNavigation(tabId: number, url: string, title?: string): Promise<void> {
  if (!isHttpUrl(url)) return;

  const existing = tracked.get(tabId);
  if (existing && existing.url === url) {
    if (title) existing.title = title;
    return;
  }

  if (existing) await closeSlice(existing);

  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return;
  }
  const domain = u.hostname.replace(/^www\./, '');
  const search = extractSearchQuery(url);

  let windowId = -1;
  try {
    const t = await chrome.tabs.get(tabId);
    windowId = t.windowId;
  } catch {
    /* tab may be gone */
  }

  const tab: TrackedTab = {
    tabId,
    windowId,
    url,
    title: title ?? '',
    query: search?.query,
    engine: search?.engine,
    domain,
    sliceStart: Date.now(),
    accumulatedMs: 0,
    lastTick: Date.now(),
    sliceId: undefined,
  };
  tracked.set(tabId, tab);
  lastActivity.set(tabId, Date.now()); // page load counts as initial activity

  if (search) {
    await db.searches.add({
      timestamp: Date.now(),
      engine: search.engine,
      query: search.query,
      url,
      tabId,
    });
  }

  const ctx: PageContext = {
    url,
    title: title ?? '',
    query: search?.query,
    snippet: '',
    engine: search?.engine,
  };
  void enrichAndClassify(tabId, tab, ctx);
}

async function enrichAndClassify(
  tabId: number,
  tab: TrackedTab,
  ctx: PageContext,
): Promise<void> {
  // YouTube watch pages must wait for real video metadata — the content
  // script's EVAL_PAGE path handles the title wait, so skip the URL-only
  // early classify here entirely (prevents premature blocking).
  if (isYouTubeWatchUrl(ctx.url)) return;
  try {
    const response = (await chrome.tabs.sendMessage(tabId, {
      type: 'GET_PAGE_CONTEXT',
    })) as PageContext | undefined;
    if (response && response.url === ctx.url) {
      ctx.title = response.title || ctx.title;
      ctx.snippet = response.snippet || ctx.snippet;
      ctx.query = response.query ?? ctx.query;
      tab.title = ctx.title;
    }
  } catch {
    // Content script not ready — classify with what we have.
  }

  const verdict = await classify(ctx);
  tab.verdict = verdict;
  lastVerdicts.set(tabId, verdict);
  void updateLiveSummary();

  const session = await getSession();
  if (session && verdict.verdict === 'BLOCKED') {
    void chrome.tabs
      .sendMessage(tabId, {
        type: 'SHOW_BLOCK',
        tabId,
        reason: verdict.reason,
        category: verdict.category,
      })
      .catch(() => {});
  } else {
    void chrome.tabs.sendMessage(tabId, { type: 'HIDE_BLOCK', tabId }).catch(() => {});
  }
}

export function getLastVerdict(tabId: number): VerdictResult | undefined {
  return lastVerdicts.get(tabId);
}

export function getTrackedTab(tabId: number): TrackedTab | undefined {
  return tracked.get(tabId);
}

/** Content script asks the background to classify its own gathered context. */
export async function classifyFromContent(ctx: PageContext, tabId: number): Promise<VerdictResult> {
  const verdict = await classify(ctx);
  lastVerdicts.set(tabId, verdict);
  const tab = tracked.get(tabId);
  if (tab) {
    tab.verdict = verdict;
    tab.title = ctx.title || tab.title;
  }
  void updateLiveSummary();
  return verdict;
}

export async function handleTabRemoved(tabId: number): Promise<void> {
  const tab = tracked.get(tabId);
  if (tab) {
    await closeSlice(tab);
    tracked.delete(tabId);
  }
  lastVerdicts.delete(tabId);
  lastActivity.delete(tabId);
}

/** Rehydrate tracking for tabs that already exist when the SW starts. */
export async function rehydrate(): Promise<void> {
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (t.id === undefined || !isHttpUrl(t.url)) continue;
    if (!tracked.has(t.id)) {
      const search = extractSearchQuery(t.url ?? '');
      tracked.set(t.id, {
        tabId: t.id,
        windowId: t.windowId,
        url: t.url!,
        title: t.title ?? '',
        query: search?.query,
        engine: search?.engine,
        domain: (() => {
          try {
            return new URL(t.url!).hostname.replace(/^www\./, '');
          } catch {
            return '';
          }
        })(),
        sliceStart: Date.now(),
        accumulatedMs: 0,
        lastTick: Date.now(),
        sliceId: undefined,
      });
      lastActivity.set(t.id, Date.now());
    }
  }
}

// ── Live summary (chrome.storage.local → instant popup) ────────────────────

export async function updateLiveSummary(): Promise<void> {
  try {
    const [session, llmStatus, slices, searches, pom] = await Promise.all([
      getSession(),
      getLlmStatus(),
      db.slices.where('timestamp').aboveOrEqual(startOfDay()).toArray(),
      db.searches.where('timestamp').aboveOrEqual(startOfDay()).count(),
      getPomodoro(),
    ]);
    pomodoro = pom;
    pomodoroLoaded = true;
    const summary: LiveSummary = {
      session,
      pomodoro: pom,
      elapsedSeconds: session ? Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000)) : 0,
      todayStats: {
        searches,
        blocked: slices.filter((s) => s.verdict === 'BLOCKED').length,
        allowedSeconds: slices
          .filter((s) => s.verdict === 'ALLOWED')
          .reduce((a, s) => a + s.durationSeconds, 0),
        blockedSeconds: slices
          .filter((s) => s.verdict === 'BLOCKED')
          .reduce((a, s) => a + s.durationSeconds, 0),
      },
      llmStatus,
      updatedAt: Date.now(),
    };
    await setLiveSummary(summary);
  } catch {
    /* storage may be unavailable during teardown */
  }
}

export { TICK_MS };
