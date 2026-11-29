import { gatherPageContext } from './pageContext';
import {
  hideOverlay,
  hideVerifyVeil,
  isOverlayMounted,
  mountOverlay,
  showVerifyVeil,
} from './overlay';
import { hideCompanion, isCompanionMounted, mountCompanion } from './companion';
import { AI_CHAT_HOSTS } from '../shared/knowledge';
import type { Category, PageContext, SessionMode } from '../shared/types';

interface ClassifyResponse {
  ok: boolean;
  verdict?: { verdict: string; reason: string; category: Category };
  sessionActive?: boolean;
}

// ── Session state (cached from chrome.storage for instant decisions) ────────

let sessionActive = false;
let sessionMode: SessionMode | null = null;
let companionEnabled = true;

async function refreshSessionState(): Promise<void> {
  try {
    const res = await chrome.storage.local.get(['focusSession', 'settings']);
    const s = res.focusSession as { mode?: SessionMode } | undefined;
    sessionActive = !!s?.mode;
    sessionMode = s?.mode ?? null;
    const st = res.settings as { companionEnabled?: boolean } | undefined;
    companionEnabled = st?.companionEnabled !== false;
  } catch {
    sessionActive = false;
  }
  syncCompanion();
}

function syncCompanion(): void {
  const shouldShow = sessionActive && companionEnabled;
  if (shouldShow && !isCompanionMounted()) void mountCompanion();
  else if (!shouldShow && isCompanionMounted()) hideCompanion();
}
void refreshSessionState();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.focusSession || changes.settings) void refreshSessionState();
});

// ── Subtle "scanning" badge (pre-screen curtain) ────────────────────────────

let badgeEl: HTMLDivElement | null = null;

function showScanBadge(): void {
  if (!sessionActive || badgeEl || document.getElementById('studyslicer-scan-badge')) return;
  badgeEl = document.createElement('div');
  badgeEl.id = 'studyslicer-scan-badge';
  badgeEl.style.cssText =
    'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483646;' +
    'display:flex;align-items:center;gap:8px;padding:6px 16px;border-radius:9999px;' +
    'background:rgba(28,43,74,0.9);color:#F6F5F1;font:600 12px/1 "IBM Plex Sans",system-ui,sans-serif;' +
    'letter-spacing:0.4px;backdrop-filter:blur(8px);pointer-events:none;' +
    'box-shadow:0 4px 14px rgba(0,0,0,0.25);opacity:0;transition:opacity .18s ease;';
  badgeEl.innerHTML =
    '<span style="width:8px;height:8px;border-radius:50%;background:#B8823F;animation:sspulse 1s infinite"></span>' +
    'StudySlicer is scanning this page…';
  const style = document.createElement('style');
  style.textContent =
    '@keyframes sspulse{0%,100%{opacity:1}50%{opacity:.25}}';
  badgeEl.appendChild(style);
  (document.body ?? document.documentElement).appendChild(badgeEl);
  requestAnimationFrame(() => {
    if (badgeEl) badgeEl.style.opacity = '1';
  });
}

function hideScanBadge(): void {
  if (!badgeEl) return;
  badgeEl.style.opacity = '0';
  const el = badgeEl;
  badgeEl = null;
  setTimeout(() => el.remove(), 220);
}

// ── Classification ──────────────────────────────────────────────────────────

/** True on AI-assistant new-chat screens — never page-classified. */
function isAiChatNewChat(): boolean {
  if (!isAiChatHost()) return false;
  const segs = location.pathname.split('/').filter(Boolean);
  return (
    segs.length === 0 ||
    (segs.length === 1 && ['new', 'app', 'chat', 'c'].includes(segs[0]))
  );
}

async function evaluateAndMaybeBlock(): Promise<void> {
  // Zero judging while idle: no session → no classify call, no verdict.
  if (!sessionActive) {
    hideOverlay();
    hideScanBadge();
    hideVerifyVeil();
    return;
  }
  // New-chat screens on AI assistants are always allowed — prompts are
  // gated on submit instead of blocking before the user can type.
  if (isAiChatNewChat()) {
    hideOverlay();
    hideScanBadge();
    hideVerifyVeil();
    return;
  }
  const ctx = gatherPageContext();
  // YouTube watch pages: wait for real metadata before classifying (handled
  // by the caller delay — see youtubeReady below).
  showScanBadge();
  // If classification takes >400ms, show the lightweight verifying veil so
  // the user knows a check is in flight (it lifts on ALLOWED instantly).
  const veilTimer = setTimeout(showVerifyVeil, 400);
  try {
    const res = (await chrome.runtime.sendMessage({
      type: 'CLASSIFY',
      ctx,
    })) as ClassifyResponse;

    hideScanBadge();
    hideVerifyVeil();
    if (!res.ok || !res.verdict) return;

    if (res.verdict.verdict === 'BLOCKED' && res.sessionActive) {
      await mountOverlay(res.verdict.reason, res.verdict.category);
    } else {
      hideOverlay();
    }
  } catch {
    hideScanBadge();
    hideVerifyVeil();
    // Service worker asleep or extension reloading — ignore.
  } finally {
    clearTimeout(veilTimer);
  }
}

/** Intercepted AI-chatbot prompt → classify it like a search query. */
async function evaluateChatPrompt(prompt: string): Promise<void> {
  if (!sessionActive) return;
  const clean = prompt.trim();
  if (clean.length < 3) return;
  const ctx: PageContext = {
    url: location.href,
    title: document.title,
    query: clean.slice(0, 300),
    snippet: clean.slice(0, 300),
    kind: 'chat-prompt',
  };
  try {
    const res = (await chrome.runtime.sendMessage({
      type: 'CLASSIFY',
      ctx,
    })) as ClassifyResponse;
    if (!res.ok || !res.verdict) return;
    if (res.verdict.verdict === 'BLOCKED' && res.sessionActive) {
      await mountOverlay(
        `AI chat prompt flagged: "${clean.slice(0, 80)}${clean.length > 80 ? '…' : ''}" — ${res.verdict.reason}`,
        res.verdict.category,
      );
    }
  } catch {
    /* ignore */
  }
}

// ── YouTube: wait for real video metadata, never stale titles ───────────────

function isYouTubeWatch(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname.includes('youtube.com') && u.pathname === '/watch';
  } catch {
    return false;
  }
}

function youtubeMetaReady(): boolean {
  // Real metadata lives in ytd-watch-metadata / h1 title renderers.
  const h1 = document.querySelector(
    'ytd-watch-metadata h1, h1.ytd-watch-metadata, yt-formatted-string.ytd-watch-metadata',
  );
  if (h1 && (h1.textContent ?? '').trim().length > 3) return true;
  // Fallback: title contains " - YouTube" AND isn't just the channel name.
  const t = document.title ?? '';
  return t.includes(' - YouTube') && t.length > 15;
}

async function waitForYouTubeMeta(maxMs = 5000): Promise<void> {
  const start = Date.now();
  let lastTitle = document.title;
  let stableSince = Date.now();
  while (Date.now() - start < maxMs) {
    if (youtubeMetaReady()) {
      // Title must be stable for ~700ms to avoid classifying mid-navigation.
      if (document.title !== lastTitle) {
        lastTitle = document.title;
        stableSince = Date.now();
      } else if (Date.now() - stableSince > 700) {
        return;
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

// ── AI chatbot prompt interception ──────────────────────────────────────────

function isAiChatHost(): boolean {
  return AI_CHAT_HOSTS.some((h) => location.hostname === h || location.hostname.endsWith('.' + h));
}

function extractChatPrompt(): string {
  // Prefer the editable the user just submitted from.
  const active = document.activeElement as HTMLElement | null;
  const editable =
    (active?.matches('textarea, [contenteditable="true"]') ? active : null) ??
    document.querySelector('textarea, [contenteditable="true"]');
  if (editable) {
    const text =
      editable instanceof HTMLTextAreaElement
        ? editable.value
        : (editable as HTMLElement).innerText;
    if (text.trim()) return text.trim();
  }
  // Fallback: last user-role message bubble.
  const bubble = document.querySelector(
    '[data-message-author-role="user"], [class*="user-message"], [class*="message-user"], [class*="human"]',
  );
  return (bubble?.textContent ?? '').trim();
}

let chatPromptTimer: ReturnType<typeof setTimeout> | undefined;
let lastPromptText = '';
let lastPromptAt = 0;

function isEditableTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el?.matches?.('textarea, [contenteditable="true"], input[type="text"], input[type="search"], input:not([type])');
}

function onPossiblePromptSubmit(explicitText?: string): void {
  if (!sessionActive || isOverlayMounted()) return;
  clearTimeout(chatPromptTimer);
  chatPromptTimer = setTimeout(() => {
    const prompt = (explicitText ?? extractChatPrompt()).trim();
    if (prompt.length < 8) return;
    // Dedupe: same submitted text within 60s is not re-judged.
    if (prompt === lastPromptText && Date.now() - lastPromptAt < 60_000) return;
    lastPromptText = prompt;
    lastPromptAt = Date.now();
    void evaluateChatPrompt(prompt);
  }, 400);
}

/**
 * Universal input-box inspector — attached on EVERY site. Any Enter-submit,
 * form submit, or Send-button click inside a text input during an active
 * session gets its text classified against the session topics.
 */
function attachUniversalPromptGuards(): void {
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' && !e.shiftKey && isEditableTarget(e.target)) {
        onPossiblePromptSubmit();
      }
    },
    true,
  );

  document.addEventListener(
    'submit',
    (e) => {
      const t = e.target as HTMLElement;
      const editable = t.querySelector?.('textarea, [contenteditable="true"], input[type="text"], input[type="search"]') as HTMLElement | null;
      if (editable) onPossiblePromptSubmit();
    },
    true,
  );

  document.addEventListener(
    'click',
    (e) => {
      const el = e.target as HTMLElement;
      const btn = el.closest?.('button, [role="button"]');
      if (!btn) return;
      const label = `${btn.getAttribute('aria-label') ?? ''} ${btn.className ?? ''} ${btn.textContent ?? ''}`;
      if (/send|submit|search/i.test(label)) onPossiblePromptSubmit();
    },
    true,
  );
}

/** AI-chat-host extras: re-evaluate when the conversation title changes. */
function attachChatObservers(): void {
  if (!isAiChatHost() || !document.head) return;

  let titleTimer: ReturnType<typeof setTimeout> | undefined;
  const obs = new MutationObserver(() => {
    clearTimeout(titleTimer);
    titleTimer = setTimeout(() => {
      if (location.href !== lastUrl) return;
      void evaluateAndMaybeBlock();
    }, 1500);
  });
  obs.observe(document.head, { childList: true, subtree: true, characterData: true });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
}

// ── Activity reporting (real engagement for the study timer) ────────────────

let lastPing = 0;
function pingActivity(kind: 'input' | 'video' = 'input'): void {
  if (!sessionActive) return;
  const now = Date.now();
  if (now - lastPing < 10_000) return; // throttle: max 1 ping / 10 s
  lastPing = now;
  void chrome.runtime.sendMessage({ type: 'ACTIVITY', kind }).catch(() => {});
}

function attachActivityListeners(): void {
  const events: (keyof WindowEventMap)[] = [
    'mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel',
  ];
  for (const ev of events) {
    window.addEventListener(ev, () => pingActivity('input'), { passive: true });
  }

  // Playing <video> on an allowed page counts as engagement.
  setInterval(() => {
    if (!sessionActive) return;
    const vids = document.querySelectorAll('video');
    for (const v of vids) {
      if (!v.paused && v.currentTime > 0) {
        pingActivity('video');
        break;
      }
    }
  }, 15_000);
}

// ── Message listener (background push) ──────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const m = msg as
    | { type: 'SHOW_BLOCK' | 'HIDE_BLOCK' | 'EVAL_PAGE'; tabId: number; reason?: string; category?: Category }
    | { type: 'GET_PAGE_CONTEXT' };

  if (m.type === 'GET_PAGE_CONTEXT') {
    sendResponse(gatherPageContext());
    return false;
  }
  if (m.type === 'EVAL_PAGE') {
    void (async () => {
      if (isYouTubeWatch(location.href)) await waitForYouTubeMeta();
      await evaluateAndMaybeBlock();
    })();
    return false;
  }
  if (m.type === 'SHOW_BLOCK') {
    const b = m as { reason?: string; category?: Category };
    void mountOverlay(b.reason ?? 'Blocked by StudySlicer.', b.category ?? 'Distraction');
    return false;
  }
  if (m.type === 'HIDE_BLOCK') {
    hideOverlay();
    hideScanBadge();
    return false;
  }
  return false;
});

// ── Boot ────────────────────────────────────────────────────────────────────

let lastUrl = location.href;

async function initialEval(): Promise<void> {
  await refreshSessionState();
  if (isYouTubeWatch(location.href)) {
    await waitForYouTubeMeta();
  } else {
    // Small delay so the page renders some content for the snippet.
    await new Promise((r) => setTimeout(r, 300));
  }
  await evaluateAndMaybeBlock();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void initialEval(), { once: true });
} else {
  void initialEval();
}

attachUniversalPromptGuards();
attachChatObservers();
attachActivityListeners();

// SPA navigations.
const origPush = history.pushState.bind(history);
const origReplace = history.replaceState.bind(history);
history.pushState = function (...args) {
  origPush(...args);
  onUrlMaybeChanged();
};
history.replaceState = function (...args) {
  origReplace(...args);
  onUrlMaybeChanged();
};
window.addEventListener('popstate', onUrlMaybeChanged);

let navTimer: ReturnType<typeof setTimeout> | undefined;
function onUrlMaybeChanged(): void {
  if (location.href === lastUrl) return;
  lastUrl = location.href;
  clearTimeout(navTimer);
  navTimer = setTimeout(() => {
    if (isOverlayMounted()) hideOverlay();
    hideScanBadge();
    void (async () => {
      if (isYouTubeWatch(location.href)) await waitForYouTubeMeta();
      await evaluateAndMaybeBlock();
    })();
  }, 600);
}
