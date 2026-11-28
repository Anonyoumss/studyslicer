import { db, startOfDay } from '../shared/db';
import {
  expandCustomTopics,
  recordOverride,
  refreshLlmStatus,
} from '../shared/classifier';
import {
  getLiveSummary,
  getSession,
  getSettings,
  grantTempPass,
  setSession,
  setSettings,
} from '../shared/settings';
import type {
  Analytics,
  Category,
  FocusSession,
  LogEntry,
  Message,
  PopupState,
} from '../shared/types';
import {
  classifyFromContent,
  getLastVerdict,
  getTrackedTab,
  handleTabRemoved,
  markIdle,
  noteActivity,
  rehydrate,
  setFocusedWindow,
  tick,
  trackNavigation,
  updateLiveSummary,
} from './tracker';

// ── Lifecycle ───────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('studyslicer-tick', { periodInMinutes: 0.5 });
  chrome.idle.setDetectionInterval(60);
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create('studyslicer-tick', { periodInMinutes: 0.5 });
  void rehydrate();
});

// Ensure alarm exists even after SW restart without install/startup events.
void chrome.alarms.create('studyslicer-tick', { periodInMinutes: 0.5 });
chrome.idle.setDetectionInterval(60);
void rehydrate();
void updateLiveSummary();

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'studyslicer-tick') void tick();
});

// ── Window focus (engagement gating) ────────────────────────────────────────

chrome.windows.onFocusChanged.addListener((windowId) => {
  setFocusedWindow(windowId);
});
void chrome.windows
  .getLastFocused()
  .then((w) => setFocusedWindow(w.id ?? chrome.windows.WINDOW_ID_NONE))
  .catch(() => {});

// ── Navigation & tab tracking ───────────────────────────────────────────────

chrome.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId !== 0) return;
  const tab = getTrackedTab(details.tabId);
  void trackNavigation(details.tabId, details.url, tab?.title);
});

chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
  if (details.frameId !== 0) return;
  void trackNavigation(details.tabId, details.url);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && changeInfo.url) {
    void trackNavigation(tabId, changeInfo.url, tab.title);
    setTimeout(() => {
      void chrome.tabs
        .sendMessage(tabId, { type: 'EVAL_PAGE', tabId })
        .catch(() => {});
    }, 1200);
  } else if (changeInfo.title && tab.url) {
    const tracked = getTrackedTab(tabId);
    if (tracked && tracked.url === tab.url) tracked.title = changeInfo.title;
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void handleTabRemoved(tabId);
});

// ── Idle detection (60s threshold) ─────────────────────────────────────────

chrome.idle.onStateChanged.addListener((state) => {
  markIdle(state !== 'active');
});
void chrome.idle
  .queryState(60)
  .then((s) => markIdle(s !== 'active'))
  .catch(() => {});

// ── Message router ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg: Message, sender, sendResponse) => {
  void (async () => {
    try {
      switch (msg.type) {
        case 'CLASSIFY': {
          const tabId = sender.tab?.id ?? 0;
          const verdict = await classifyFromContent(msg.ctx, tabId);
          const session = await getSession();
          sendResponse({ ok: true, verdict, sessionActive: !!session });
          if (session && verdict.verdict === 'BLOCKED' && sender.tab?.id) {
            await chrome.tabs
              .sendMessage(sender.tab.id, {
                type: 'SHOW_BLOCK',
                tabId: sender.tab.id,
                reason: verdict.reason,
                category: verdict.category,
              })
              .catch(() => {});
          }
          break;
        }
        case 'ACTIVITY': {
          if (sender.tab?.id !== undefined) noteActivity(sender.tab.id);
          sendResponse({ ok: true });
          break;
        }
        case 'GET_VERDICT_STATE': {
          const tab = getTrackedTab(msg.tabId);
          sendResponse({
            ok: true,
            verdict: getLastVerdict(msg.tabId) ?? tab?.verdict ?? null,
          });
          break;
        }
        case 'OVERRIDE': {
          const session = await getSession();
          if (!session) {
            sendResponse({ ok: false, error: 'No active focus session' });
            break;
          }
          await grantTempPass(msg.url, 5);
          await recordOverride(msg.url, msg.url, msg.sentence);
          if (sender.tab?.id) {
            await chrome.tabs
              .sendMessage(sender.tab.id, { type: 'HIDE_BLOCK', tabId: sender.tab.id })
              .catch(() => {});
          }
          sendResponse({ ok: true });
          break;
        }
        case 'GET_POPUP_STATE': {
          sendResponse({ ok: true, state: await buildPopupState(sender.tab?.id) });
          break;
        }
        case 'GET_LIVE_SUMMARY': {
          sendResponse({ ok: true, summary: await getLiveSummary() });
          break;
        }
        case 'SET_FOCUS_MODE': {
          if (msg.mode === null) {
            await setSession(null);
            const tabs = await chrome.tabs.query({});
            for (const t of tabs) {
              if (t.id !== undefined) {
                void chrome.tabs
                  .sendMessage(t.id, { type: 'HIDE_BLOCK', tabId: t.id })
                  .catch(() => {});
              }
            }
          } else {
            const session: FocusSession = {
              mode: msg.mode,
              startedAt: Date.now(),
              topics: msg.mode === 'custom' ? msg.topics : undefined,
            };
            await setSession(session);
          }
          await updateLiveSummary();
          sendResponse({ ok: true });
          break;
        }
        case 'OPEN_DASHBOARD': {
          await chrome.tabs.create({
            url: chrome.runtime.getURL('src/dashboard/dashboard.html'),
          });
          sendResponse({ ok: true });
          break;
        }
        case 'GET_LOG': {
          const limit = msg.limit ?? 100;
          const offset = msg.offset ?? 0;
          const [slices, searches] = await Promise.all([
            db.slices.orderBy('timestamp').reverse().limit(limit).offset(offset).toArray(),
            db.searches.orderBy('timestamp').reverse().limit(limit).offset(offset).toArray(),
          ]);
          const entries: LogEntry[] = [
            ...slices.map((s) => ({
              kind: 'slice' as const,
              timestamp: s.timestamp,
              url: s.url,
              title: s.pageTitle,
              query: s.searchQuery,
              category: s.category,
              verdict: s.verdict,
              reason: s.aiReason,
              durationSeconds: s.durationSeconds,
            })),
            ...searches.map((s) => ({
              kind: 'search' as const,
              timestamp: s.timestamp,
              url: s.url,
              query: s.query,
              engine: s.engine,
            })),
          ].sort((a, b) => b.timestamp - a.timestamp);
          sendResponse({ ok: true, entries: entries.slice(0, limit) });
          break;
        }
        case 'GET_ANALYTICS': {
          sendResponse({ ok: true, analytics: await buildAnalytics(msg.days ?? 7) });
          break;
        }
        case 'GET_SETTINGS': {
          sendResponse({ ok: true, settings: await getSettings() });
          break;
        }
        case 'SET_SETTINGS': {
          const next = await setSettings(msg.settings);
          if (msg.settings.customTopics) {
            void expandCustomTopics();
          }
          sendResponse({ ok: true, settings: next });
          break;
        }
        case 'GET_LLM_STATUS': {
          sendResponse({ ok: true, status: await refreshLlmStatus(false) });
          break;
        }
        case 'PROBE_LLM':
        case 'TEST_CONNECTION': {
          sendResponse({ ok: true, status: await refreshLlmStatus(true) });
          break;
        }
        case 'GET_STREAK': {
          sendResponse({ ok: true, streak: await computeStreak() });
          break;
        }
        case 'CLEAR_DATA': {
          await Promise.all([
            db.slices.clear(),
            db.searches.clear(),
            db.verdictCache.clear(),
            db.learnings.clear(),
          ]);
          await updateLiveSummary();
          sendResponse({ ok: true });
          break;
        }
        default:
          sendResponse({ ok: false, error: 'unknown message' });
      }
    } catch (e) {
      sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  })();
  return true;
});

// ── Popup state ─────────────────────────────────────────────────────────────

async function buildPopupState(tabId?: number): Promise<PopupState> {
  const session = await getSession();
  const dayStart = startOfDay();
  const [slices, searches, llmStatus] = await Promise.all([
    db.slices.where('timestamp').aboveOrEqual(dayStart).toArray(),
    db.searches.where('timestamp').aboveOrEqual(dayStart).count(),
    refreshLlmStatus(false),
  ]);

  const todayStats = {
    searches,
    blocked: slices.filter((s) => s.verdict === 'BLOCKED').length,
    allowedSeconds: slices
      .filter((s) => s.verdict === 'ALLOWED')
      .reduce((a, s) => a + s.durationSeconds, 0),
    blockedSeconds: slices
      .filter((s) => s.verdict === 'BLOCKED')
      .reduce((a, s) => a + s.durationSeconds, 0),
  };

  let currentTab: PopupState['currentTab'] = null;
  if (tabId !== undefined) {
    const verdict = getLastVerdict(tabId);
    const tracked = getTrackedTab(tabId);
    if (verdict && tracked) {
      currentTab = { url: tracked.url, verdict };
    }
  }

  return {
    session,
    elapsedSeconds: session ? Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000)) : 0,
    todayStats,
    llmStatus,
    currentTab,
  };
}

// ── Streak & analytics ──────────────────────────────────────────────────────

/** Consecutive days (ending today or yesterday) with at least one ALLOWED slice. */
async function computeStreak(): Promise<number> {
  const slices = await db.slices.orderBy('timestamp').reverse().limit(5000).toArray();
  const days = new Set(
    slices.filter((s) => s.verdict === 'ALLOWED').map((s) => new Date(s.timestamp).toDateString()),
  );
  let streak = 0;
  const d = new Date();
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  while (days.has(d.toDateString())) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

async function buildAnalytics(days: number): Promise<Analytics> {
  const since = startOfDay(Date.now() - (days - 1) * 24 * 60 * 60 * 1000);
  const slices = await db.slices.where('timestamp').aboveOrEqual(since).toArray();
  const searchesToday = await db.searches
    .where('timestamp')
    .aboveOrEqual(startOfDay())
    .count();
  const blockedToday = slices.filter(
    (s) => s.verdict === 'BLOCKED' && s.timestamp >= startOfDay(),
  ).length;

  const totalSeconds = slices.reduce((a, s) => a + s.durationSeconds, 0);
  const allowedSeconds = slices
    .filter((s) => s.verdict === 'ALLOWED')
    .reduce((a, s) => a + s.durationSeconds, 0);
  const blockedSeconds = totalSeconds - allowedSeconds;

  const catMap = new Map<Category, { seconds: number; count: number }>();
  const dayMap = new Map<string, { seconds: number; allowedSeconds: number; blockedSeconds: number }>();

  for (const s of slices) {
    const cat = catMap.get(s.category) ?? { seconds: 0, count: 0 };
    cat.seconds += s.durationSeconds;
    cat.count += 1;
    catMap.set(s.category, cat);

    const date = new Date(s.timestamp).toISOString().slice(0, 10);
    const day = dayMap.get(date) ?? { seconds: 0, allowedSeconds: 0, blockedSeconds: 0 };
    day.seconds += s.durationSeconds;
    if (s.verdict === 'ALLOWED') day.allowedSeconds += s.durationSeconds;
    else day.blockedSeconds += s.durationSeconds;
    dayMap.set(date, day);
  }

  return {
    days,
    totalSeconds,
    allowedSeconds,
    blockedSeconds,
    blockRate: totalSeconds > 0 ? blockedSeconds / totalSeconds : 0,
    byCategory: [...catMap.entries()].map(([category, v]) => ({
      category,
      ...v,
      share: totalSeconds > 0 ? v.seconds / totalSeconds : 0,
    })),
    byDay: [...dayMap.entries()]
      .map(([date, v]) => ({ date, ...v }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    searchesToday,
    blockedToday,
  };
}
