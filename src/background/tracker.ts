import { db } from '../shared/db';
import { extractSearchQuery } from '../shared/knowledge';
import { classify } from '../shared/classifier';
import { getSession } from '../shared/settings';
import type {
  Category,
  FocusMode,
  PageContext,
  VerdictResult,
} from '../shared/types';

const TICK_MS = 30_000;

interface TrackedTab {
  tabId: number;
  windowId: number;
  url: string;
  title: string;
  query?: string;
  engine?: string;
  domain: string;
  sliceStart: number; // ms epoch of current slice start
  accumulatedMs: number; // ms banked for current url+verdict
  lastTick: number;
  verdict?: VerdictResult;
  sliceId?: number; // Dexie row id of the open slice
}

const tracked = new Map<number, TrackedTab>(); // tabId → state
const lastVerdicts = new Map<number, VerdictResult>();
let systemIdle = false;
let lastTickAt = Date.now();

function isHttpUrl(url: string | undefined): url is string {
  return !!url && (url.startsWith('http://') || url.startsWith('https://'));
}

async function activeTabIds(): Promise<Set<number>> {
  const tabs = await chrome.tabs.query({ active: true });
  return new Set(tabs.map((t) => t.id).filter((id): id is number => id !== undefined));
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
    focusMode: (focus?.mode ?? null) as FocusMode | null,
  };
  if (tab.sliceId !== undefined) {
    await db.slices.update(tab.sliceId, data);
  } else {
    tab.sliceId = await db.slices.add(data);
  }
}

async function closeSlice(tab: TrackedTab): Promise<void> {
  if (tab.accumulatedMs <= 0 && tab.sliceId === undefined) return;
  await persistSlice(tab);
}

/** Called on every 30s alarm tick. */
export async function tick(): Promise<void> {
  const now = Date.now();
  const dt = Math.min(now - lastTickAt, TICK_MS * 2); // cap at 60s to survive SW sleeps
  lastTickAt = now;

  const activeIds = await activeTabIds();
  const focus = await getSession();

  for (const tab of tracked.values()) {
    const isActive = activeIds.has(tab.tabId);
    const counts = isActive && !systemIdle && focus !== null;
    if (counts) {
      tab.accumulatedMs += dt;
      tab.lastTick = now;
      await persistSlice(tab);
    }
  }
}

export function markIdle(idle: boolean): void {
  systemIdle = idle;
}

export function isSystemIdle(): boolean {
  return systemIdle;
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

  const tab: TrackedTab = {
    tabId,
    windowId: -1,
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

  // Log the search event itself.
  if (search) {
    await db.searches.add({
      timestamp: Date.now(),
      engine: search.engine,
      query: search.query,
      url,
      tabId,
    });
  }

  // Classify the destination page in the background.
  const ctx: PageContext = {
    url,
    title: title ?? '',
    query: search?.query,
    snippet: '', // content script will provide a richer snippet; heuristics still work
    engine: search?.engine,
  };
  void enrichAndClassify(tabId, tab, ctx);
}

async function enrichAndClassify(
  tabId: number,
  tab: TrackedTab,
  ctx: PageContext,
): Promise<void> {
  // Prefer the richer context gathered by the content script.
  try {
    const response = (await chrome.tabs.sendMessage(tabId, {
      type: 'GET_PAGE_CONTEXT',
    })) as PageContext | undefined;
    if (response?.url === tab.url || (response && response.url === ctx.url)) {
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
  return verdict;
}

export async function handleTabRemoved(tabId: number): Promise<void> {
  const tab = tracked.get(tabId);
  if (tab) {
    await closeSlice(tab);
    tracked.delete(tabId);
  }
  lastVerdicts.delete(tabId);
}

export async function handleTabActivated(tabId: number): Promise<void> {
  // Nothing special needed — tick() checks chrome.tabs.query({active:true}).
  void tabId;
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
      });
    }
  }
}
export { TICK_MS };
