import { db, startOfDay } from '../shared/db';
import {
  expandCustomTopics,
  recordOverride,
  refreshLlmStatus,
} from '../shared/classifier';
import { generateSmart, probeEntry } from '../shared/llm';
import { effectiveSessionTopics } from '../shared/knowledge';
import {
  getLiveSummary,
  getSession,
  getSettings,
  grantTempPass,
  recordSessionEnd,
  setSession,
  setSettings,
} from '../shared/settings';
import type {
  Analytics,
  Category,
  CompanionState,
  ConcreteProvider,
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

/** End the active session, unblock every tab, and record the reason. */
async function endSession(reason: string): Promise<void> {
  await setSession(null);
  await recordSessionEnd(reason);
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (t.id !== undefined) {
      void chrome.tabs
        .sendMessage(t.id, { type: 'HIDE_BLOCK', tabId: t.id })
        .catch(() => {});
    }
  }
  await updateLiveSummary();
}

/**
 * Retroactive sweep: evaluate every already-open tab the moment a session
 * starts so pre-existing distractions (Discord, Reddit, YouTube…) are
 * blocked immediately instead of waiting for a refresh.
 */
async function sweepOpenTabs(): Promise<void> {
  const tabs = await chrome.tabs.query({});
  const csFile = chrome.runtime.getManifest().content_scripts?.[0]?.js?.[0];
  for (const t of tabs) {
    if (t.id === undefined || !t.url) continue;
    if (!t.url.startsWith('http://') && !t.url.startsWith('https://')) continue;
    try {
      await chrome.tabs.sendMessage(t.id, { type: 'EVAL_PAGE', tabId: t.id });
    } catch {
      // Content script not injected yet (or restricted page) — inject it.
      if (csFile) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: t.id },
            files: [csFile],
          });
        } catch {
          /* restricted page — skip */
        }
      }
    }
  }
}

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
        case 'REQUEST_PASS': {
          const kind = msg.kind === 'emergency' ? 'emergency' : 'study';
          const text = (msg.text ?? '').trim();
          if (text.length < 20) {
            sendResponse({ ok: false, error: 'Explain a bit more — the gatekeeper needs a real argument.' });
            break;
          }
          const settings = await getSettings();
          const session = await getSession();
          const topics = effectiveSessionTopics(
            session?.mode,
            session?.topics,
            settings.customTopics,
          );

          // One-time emergency flag — stored locally, never resettable.
          const flagKey = 'emergencyPassUsed';
          const flagRes = await chrome.storage.local.get(flagKey);
          if (kind === 'emergency' && flagRes[flagKey]) {
            sendResponse({
              ok: false,
              error: 'Emergency pass already used — it is one-time only. Get back to studying.',
            });
            break;
          }

          const pageDesc = `"${msg.title || msg.url}" (${msg.url})`;
          const prompt =
            kind === 'emergency'
              ? `A student blocked from ${pageDesc} during a study session claims a REAL-WORLD emergency requiring this exact browser tab. Their claim: "${text}". Reply with strict JSON only: {"grant":boolean,"reply":"string"}. Grant ONLY if the claim is a specific, coherent urgent need that genuinely requires this browser page (not just wanting to browse). Otherwise reject and tell them firmly to use their phone instead.`
              : `A student blocked from ${pageDesc} during a ${session?.mode.toUpperCase() ?? 'study'} session (topics: ${topics.slice(0, 8).join(', ')}) claims this page actually helps their studying. Their argument: "${text}". Reply with strict JSON only: {"grant":boolean,"reply":"string"}. Grant ONLY if the argument specifically and plausibly connects this page to their test topics. If it is nonsense, evasive, or just wants entertainment, reject with a sharp one-sentence rebuttal.`;

          try {
            const { text: raw } = await generateSmart(settings, prompt, 200);
            const m = raw.match(/\{[\s\S]*\}/);
            const parsed = m ? (JSON.parse(m[0]) as { grant?: unknown; reply?: unknown }) : null;
            const grant = parsed?.grant === true;
            const reply = typeof parsed?.reply === 'string' ? parsed.reply.slice(0, 300) : '';
            if (grant) {
              if (kind === 'emergency') {
                await chrome.storage.local.set({ [flagKey]: true });
                await grantTempPass(msg.url, 2);
                await recordOverride(msg.url, msg.title ?? msg.url, `EMERGENCY_OVERRIDE: ${text.slice(0, 80)}`);
              } else {
                // Session-scoped whitelist for this exact URL.
                await grantTempPass(msg.url, 24 * 60);
                await recordOverride(msg.url, msg.title ?? msg.url, `STUDY_JUSTIFICATION: ${text.slice(0, 80)}`);
              }
              if (sender.tab?.id) {
                await chrome.tabs
                  .sendMessage(sender.tab.id, { type: 'HIDE_BLOCK', tabId: sender.tab.id })
                  .catch(() => {});
              }
              sendResponse({ ok: true, granted: true, reply });
            } else {
              sendResponse({ ok: true, granted: false, reply: reply || 'Rejected.' });
            }
          } catch {
            sendResponse({
              ok: false,
              offline: true,
              error: 'AI offline — pass requests are disabled so they cannot be gamed.',
            });
          }
          break;
        }
        case 'COMPANION_ACTION': {
          sendResponse({ ok: true, text: await companionAction(msg) });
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
            await endSession('Ended from popup');
          } else {
            const session: FocusSession = {
              mode: msg.mode,
              startedAt: Date.now(),
              topics: msg.mode === 'custom' ? msg.topics : undefined,
            };
            await setSession(session);
            // Slight delay so content scripts observe the new session state
            // via storage.onChanged before EVAL_PAGE arrives.
            setTimeout(() => void sweepOpenTabs(), 400);
          }
          await updateLiveSummary();
          sendResponse({ ok: true });
          break;
        }
        case 'END_SESSION': {
          // Written reason required: minimum 80 characters, enforced here too.
          const reason = (msg.reason ?? '').trim();
          if (reason.length < 80) {
            sendResponse({ ok: false, error: 'A genuine reason of at least 80 characters is required.' });
            break;
          }
          await endSession(reason);
          sendResponse({ ok: true });
          break;
        }
        case 'GET_COMPANION_STATE': {
          const [session, settings, summary, streak] = await Promise.all([
            getSession(),
            getSettings(),
            getLiveSummary(),
            computeStreak(),
          ]);
          const topics = effectiveSessionTopics(
            session?.mode,
            session?.topics,
            settings.customTopics,
          );
          const state: CompanionState = {
            session,
            todayActiveSeconds: summary?.todayStats.allowedSeconds ?? 0,
            streak,
            pomodoro: summary?.pomodoro ?? { cycleActiveMs: 0, rewardUntil: 0, workTargetMs: 1500000, rewardMs: 300000, rewardWarp: 1, blocksDone: 0 },
            motto: await dreamMotto(settings),
            userMotto: settings.companionMotto,
            dreamImages: await dreamImages(settings),
            topics,
            goal: {
              university: settings.dreamUniversity,
              track: settings.dreamTrack,
              tests: settings.dreamTests,
              deadline: settings.applicationDeadline,
              dates: settings.upcomingDates,
            },
          };
          sendResponse({ ok: true, companion: state });
          break;
        }
        case 'COMPANION_HINT': {
          sendResponse({ ok: true, hint: await companionHint() });
          break;
        }
        case 'SUGGEST_TOPICS': {
          sendResponse({ ok: true, topics: await suggestTopics() });
          break;
        }
        case 'LOOKUP_DATES': {
          sendResponse({ ok: true, dates: await lookupDates() });
          break;
        }
        case 'TEST_API_ENTRY': {
          const probe = await probeEntry(msg.entry);
          const status = probe.ok
            ? ('active' as const)
            : /404|not.?found/i.test(probe.error ?? '')
              ? ('invalid' as const)
              : /429|quota|rate/i.test(probe.error ?? '')
                ? ('rate-limited' as const)
                : ('invalid' as const);
          sendResponse({ ok: probe.ok, status, error: probe.error });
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
        case 'EXPORT_DATA': {
          sendResponse({ ok: true, data: await exportAllData(msg.includeKeys) });
          break;
        }
        case 'IMPORT_DATA': {
          sendResponse({ ok: true, result: await importAllData(msg.data) });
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

// ── Study companion hint ────────────────────────────────────────────────────

const FALLBACK_HINTS = [
  'Try a 2-minute active recall: close the page and write down everything you remember about this topic.',
  'Explain the last concept you studied out loud in one sentence — if you can, you know it.',
  'Do one practice question right now before moving on. Retrieval beats re-reading.',
  'Take three slow breaths, then answer: what is the single most important idea here?',
];

/** Models sometimes wrap answers in JSON ({"study_hint": "..."}) — extract the
 *  human-readable string instead of displaying raw JSON in the UI. */
function unwrapAiText(raw: string): string {
  const t = raw.trim();
  if (!t.startsWith('{')) return t.replace(/^["']|["']$/g, '');
  try {
    const obj = JSON.parse(t) as Record<string, unknown>;
    const preferred = [
      'hint', 'study_hint', 'motivation', 'motto', 'line', 'message',
      'answer', 'question', 'explanation', 'text', 'content',
    ];
    for (const k of preferred) {
      const v = obj[k];
      if (typeof v === 'string' && v.trim().length > 3) return v.trim();
    }
    for (const v of Object.values(obj)) {
      if (typeof v === 'string' && v.trim().length > 3) return v.trim();
    }
  } catch {
    /* not JSON after all */
  }
  return t.replace(/^["']|["']$/g, '');
}

async function companionHint(): Promise<string> {
  const [settings, session] = await Promise.all([getSettings(), getSession()]);
  const topics = effectiveSessionTopics(session?.mode, session?.topics, settings.customTopics);
  const prompt = `Give ONE short, practical study hint (max 25 words) to help a student studying: ${topics.slice(0, 6).join(', ') || 'standardized tests'}. No markdown, no preamble — just the hint.`;
  try {
    const { text } = await generateSmart(settings, prompt, 120);
    const hint = unwrapAiText(text);
    if (hint.length > 5) return hint.slice(0, 300);
  } catch {
    /* fall through to canned hint */
  }
  return FALLBACK_HINTS[Math.floor(Math.random() * FALLBACK_HINTS.length)];
}

// ── Companion smart actions (explain / quiz / progress) ────────────────────

const ACTION_FALLBACKS: Record<string, string> = {
  explain:
    'Focus on the core rule or formula on this page — write it down once from memory, then check. Retrieval beats re-reading.',
  quiz: 'Quick check: what is the single most important formula or rule from what you just studied? Try to recall it before looking again.',
};

async function companionAction(
  msg: Extract<Message, { type: 'COMPANION_ACTION' }>,
): Promise<string> {
  const [settings, session, summary] = await Promise.all([
    getSettings(),
    getSession(),
    getLiveSummary(),
  ]);
  const topics = effectiveSessionTopics(session?.mode, session?.topics, settings.customTopics);

  if (msg.action === 'progress') {
    const pom = summary?.pomodoro;
    const mins = Math.floor((summary?.todayStats.allowedSeconds ?? 0) / 60);
    const streak = await computeStreak();
    const block =
      pom && pom.rewardUntil > Date.now()
        ? `reward break (~${Math.max(1, Math.ceil(((pom.rewardUntil - Date.now()) * (pom.rewardWarp || 1)) / 60000))}m left)`
        : pom?.blocksDone
          ? 'next block: 20:00 study / 02:00 break'
          : 'first block: 25:00 study';
    return `Today: ${mins}m verified study · ${streak}d streak · ${block}. Topics: ${topics.slice(0, 4).join(', ') || 'general'}.`;
  }

  const page = msg.title || msg.url || 'this page';
  const prompt =
    msg.action === 'quiz'
      ? `The student is studying ${topics.slice(0, 6).join(', ') || 'standardized tests'} and is viewing "${page}". Generate ONE quick practice question (max 30 words) with four A/B/C/D options and the correct answer letter. Plain text only.`
      : `The student is studying ${topics.slice(0, 6).join(', ') || 'standardized tests'} and is viewing "${page}". In max 40 words, explain the single most important concept, formula, or rule they should extract from this page. Plain text, no markdown.`;

  try {
    const { text } = await generateSmart(settings, prompt, msg.action === 'quiz' ? 220 : 160);
    const out = unwrapAiText(text);
    if (out.length > 10) return out.slice(0, 600);
  } catch {
    /* offline — canned fallback */
  }
  return ACTION_FALLBACKS[msg.action] ?? '';
}

// ── Dream goal board: auto-curated images + generated motto ────────────────

const DREAM_MOTTO_CACHE = 'dreamMottoCache';

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

interface CommonsPage {
  imageinfo?: { thumburl?: string; url?: string }[];
}

/** Multi-query Wikimedia Commons search → up to `limit` image URLs. */
async function commonsSearch(queries: string[], limit: number): Promise<string[]> {
  const out: string[] = [];
  for (const q of queries) {
    try {
      const api =
        'https://commons.wikimedia.org/w/api.php?action=query&generator=search' +
        `&gsrsearch=${encodeURIComponent(q)}&gsrnamespace=6&gsrlimit=8` +
        '&prop=imageinfo&iiprop=url&iiurlwidth=800&format=json&origin=*';
      const r = await fetch(api);
      const data = (await r.json()) as { query?: { pages?: Record<string, CommonsPage> } };
      for (const p of Object.values(data.query?.pages ?? {})) {
        const u = p.imageinfo?.[0]?.thumburl ?? p.imageinfo?.[0]?.url;
        if (u && /\.(jpe?g|png)/i.test(u) && !out.includes(u)) out.push(u);
      }
    } catch {
      /* try next query */
    }
    if (out.length >= limit) break;
  }
  return out.slice(0, limit);
}

/**
 * Dream-goal images: Wikimedia Commons → fetched as blobs → stored as data
 * URLs in Dexie (dreamImages table) so they render instantly offline. Manual
 * URLs/uploads from settings are always appended.
 */
async function dreamImages(settings: import('../shared/types').Settings): Promise<string[]> {
  const userImages = settings.companionDreamImages ?? [];
  const uni = settings.dreamUniversity.trim();
  if (!uni) return userImages;
  const key = uni.toLowerCase();

  const cached = await db.dreamImages.where('university').equals(key).toArray();
  if (cached.length) {
    return [...cached.map((r) => r.dataUrl), ...userImages].slice(0, 10);
  }

  // Negative cache: if Commons recently yielded nothing, don't refetch on
  // every companion-state poll (it would stall the whole response for seconds).
  const missKey = `dreamImagesMiss:${key}`;
  const missRaw = await chrome.storage.local.get(missKey);
  const missAt = (missRaw[missKey] as number | undefined) ?? 0;
  if (Date.now() - missAt < 15 * 60 * 1000) return userImages;

  const queries = [
    `${uni} campus university`,
    `${uni} university campus`,
    uni,
  ];
  const urls = await commonsSearch(queries, 6);
  const dataUrls: string[] = [];
  for (const u of urls) {
    try {
      const r = await fetch(u);
      if (!r.ok) continue;
      const blob = await r.blob();
      if (blob.size > 2_000_000) continue;
      const dataUrl = await blobToDataUrl(blob);
      dataUrls.push(dataUrl);
      await db.dreamImages.add({
        university: key,
        dataUrl,
        sourceUrl: u,
        createdAt: Date.now(),
      });
    } catch {
      /* skip broken candidate */
    }
    if (dataUrls.length >= 6) break;
  }
  if (dataUrls.length) {
    await chrome.storage.local.remove(missKey);
    return [...dataUrls, ...userImages].slice(0, 10);
  }
  await chrome.storage.local.set({ [missKey]: Date.now() });
  return userImages;
}

/** One motivational line referencing the user's goal; cached per goal tuple. */
async function dreamMotto(settings: import('../shared/types').Settings): Promise<string> {
  const uni = settings.dreamUniversity.trim();
  const tests = settings.dreamTests ?? [];
  const testSummary =
    tests.length > 0
      ? tests.map((t) => `${t.name}${t.targetScore ? ` (${t.targetScore})` : ''}`).join(', ')
      : settings.dreamExam || '';
  const score = settings.dreamScore.trim();
  if (!uni && !testSummary) return settings.companionMotto || '';

  const key = `${uni}|${testSummary}|${score}`.toLowerCase();
  const res = await chrome.storage.local.get(DREAM_MOTTO_CACHE);
  const cache = res[DREAM_MOTTO_CACHE] as { key: string; line: string } | undefined;
  if (cache && cache.key === key && cache.line) return cache.line;

  const fallback = uni
    ? `Every problem solved brings you closer to ${uni}${score ? ` — ${score} is within reach` : ''}.`
    : 'Keep walking — your goal is waiting.';

  try {
    const prompt = `Write ONE short motivational study line (max 20 words) for a student whose dream goal is: university "${uni || 'their dream university'}", required tests "${testSummary || 'standardized tests'}"${score ? `, overall target "${score}"` : ''}. No markdown, no quotes, just the line.`;
    const { text } = await generateSmart(settings, prompt, 80);
    const line = unwrapAiText(text);
    if (line.length > 5) {
      await chrome.storage.local.set({ [DREAM_MOTTO_CACHE]: { key, line: line.slice(0, 200) } });
      return line.slice(0, 200);
    }
  } catch {
    /* offline — use fallback */
  }
  await chrome.storage.local.set({ [DREAM_MOTTO_CACHE]: { key, line: fallback } });
  return fallback;
}

// ── AI topic suggestions from study history ────────────────────────────────

async function suggestTopics(): Promise<string[]> {
  const settings = await getSettings();
  const session = await getSession();
  const since = startOfDay(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const slices = await db.slices.where('timestamp').aboveOrEqual(since).toArray();
  const recent = slices
    .filter((s) => s.verdict === 'ALLOWED' && s.searchQuery)
    .slice(-40)
    .map((s) => s.searchQuery)
    .filter(Boolean) as string[];
  const cats = [...new Set(slices.filter((s) => s.verdict === 'ALLOWED').map((s) => s.category))];

  // Offline fallback: learned keywords + recent categories.
  const fallback = [
    ...cats.filter((c) => c !== 'Uncategorized').slice(0, 4),
    ...recent.slice(-8),
  ].slice(0, 10);

  try {
    const prompt = `A student studies for standardized tests (SAT, SAAT, GAT, KFUPM, STEP, IELTS, TOEFL). Based on their recent allowed study activity below, suggest up to 8 specific study topics or keywords they should add to their focus list. Reply with JSON only: {"topics": ["..."]}\n\nRecent allowed searches:\n${recent.slice(-20).map((q) => `- ${q}`).join('\n') || '(none)'}\n\nCategories studied: ${cats.join(', ') || '(none)'}\n\nCurrent session topics: ${effectiveSessionTopics(session?.mode, session?.topics, settings.customTopics).join(', ')}`;
    const { text } = await generateSmart(settings, prompt, 300);
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      const parsed = JSON.parse(m[0]) as { topics?: unknown };
      const topics = Array.isArray(parsed.topics)
        ? parsed.topics.filter((x): x is string => typeof x === 'string').slice(0, 8)
        : [];
      if (topics.length) return topics;
    }
  } catch {
    /* fall through */
  }
  return fallback;
}

// ── AI lookup of application deadlines & exam dates ────────────────────────

async function lookupDates(): Promise<{ deadline: string; dates: { label: string; date: string }[] }> {
  const settings = await getSettings();
  const uni = settings.dreamUniversity.trim() || 'the target university';
  const tests = (settings.dreamTests ?? []).map((t) => t.name).join(', ') || 'standardized tests';
  const today = new Date().toISOString().slice(0, 10);
  const prompt = `Today is ${today}. For a student applying to "${uni}" who must take these tests: ${tests}. Reply with STRICT JSON only (no markdown): {"deadline":"YYYY-MM-DD application deadline or empty string","dates":[{"label":"short label e.g. GAT exam / SAT registration","date":"YYYY-MM-DD"}]}. Include the application deadline and up to 6 upcoming registration/exam dates for the next 12 months. Use empty strings if unknown.`;

  try {
    const { text } = await generateSmart(settings, prompt, 500);
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      const parsed = JSON.parse(m[0]) as {
        deadline?: unknown;
        dates?: unknown;
      };
      const iso = (v: unknown) =>
        typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '';
      const dates = Array.isArray(parsed.dates)
        ? parsed.dates
            .map((d) => {
              const o = d as { label?: unknown; date?: unknown };
              return { label: String(o.label ?? ''), date: iso(o.date) };
            })
            .filter((d) => d.date)
            .slice(0, 8)
        : [];
      return { deadline: iso(parsed.deadline), dates };
    }
  } catch {
    /* all entries failed */
  }
  return { deadline: '', dates: [] };
}

// ── Settings & data backup: JSON export / import ────────────────────────────

/** Fields that hold secrets — blanked unless the user opts in at export. */
function stripSecrets(s: import('../shared/types').Settings): import('../shared/types').Settings {
  const c = JSON.parse(JSON.stringify(s)) as import('../shared/types').Settings;
  c.geminiApiKey = '';
  c.geminiApiKeys = [];
  c.openaiApiKey = '';
  c.anthropicApiKey = '';
  c.apiEntries = (c.apiEntries ?? []).map((e) => ({
    ...e,
    // Ollama "apiKey" holds a local base URL, not a secret — keep it.
    apiKey: e.provider === 'ollama' ? e.apiKey : '',
  }));
  return c;
}

async function exportAllData(includeKeys: boolean) {
  const settings = await getSettings();
  const [learnings, dreamImages, slices, searches] = await Promise.all([
    db.learnings.toArray(),
    db.dreamImages.toArray(),
    db.slices.toArray(),
    db.searches.toArray(),
  ]);
  return {
    app: 'studyslicer',
    version: chrome.runtime.getManifest().version,
    exportedAt: Date.now(),
    settings: includeKeys ? settings : stripSecrets(settings),
    learnings,
    dreamImages,
    slices,
    searches,
  };
}

async function importAllData(raw: unknown): Promise<{ slices: number; searches: number; learnings: number; dreamImages: number }> {
  const data = raw as {
    settings?: Record<string, unknown>;
    learnings?: Record<string, unknown>[];
    dreamImages?: Record<string, unknown>[];
    slices?: Record<string, unknown>[];
    searches?: Record<string, unknown>[];
  } | null;
  if (!data || typeof data !== 'object' || !data.settings) {
    throw new Error('Not a StudySlicer backup file.');
  }

  // Settings replace wholesale so removed keys don't linger.
  await chrome.storage.local.set({ settings: data.settings });

  const stripIds = (rows?: Record<string, unknown>[]) =>
    (rows ?? []).map((r) => {
      const { id, ...rest } = r;
      void id;
      return rest;
    });

  const learnings = stripIds(data.learnings);
  const dreamImages = stripIds(data.dreamImages);
  const slices = stripIds(data.slices);
  const searches = stripIds(data.searches);

  await Promise.all([
    db.learnings.clear().then(() => db.learnings.bulkAdd(learnings as never[])),
    db.dreamImages.clear().then(() => db.dreamImages.bulkAdd(dreamImages as never[])),
    db.slices.clear().then(() => db.slices.bulkAdd(slices as never[])),
    db.searches.clear().then(() => db.searches.bulkAdd(searches as never[])),
  ]);
  await updateLiveSummary();
  return {
    slices: slices.length,
    searches: searches.length,
    learnings: learnings.length,
    dreamImages: dreamImages.length,
  };
}

// ── Popup state ─────────────────────────────────────────────────────────────

async function buildPopupState(tabId?: number): Promise<PopupState> {
  const session = await getSession();
  const dayStart = startOfDay();
  const [slices, searches, llmStatus, summary] = await Promise.all([
    db.slices.where('timestamp').aboveOrEqual(dayStart).toArray(),
    db.searches.where('timestamp').aboveOrEqual(dayStart).count(),
    refreshLlmStatus(false),
    getLiveSummary(),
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
  // No session → no verdict display anywhere.
  if (session && tabId !== undefined) {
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
    pomodoro: summary?.pomodoro ?? { cycleActiveMs: 0, rewardUntil: 0, workTargetMs: 1500000, rewardMs: 300000, rewardWarp: 1, blocksDone: 0 },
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
