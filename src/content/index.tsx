import { gatherPageContext } from './pageContext';
import { hideOverlay, isOverlayMounted, mountOverlay } from './overlay';
import type { Category, PageContext } from '../shared/types';

interface BlockMsg {
  type: 'SHOW_BLOCK' | 'HIDE_BLOCK';
  tabId: number;
  reason?: string;
  category?: Category;
}

interface EvalMsg {
  type: 'EVAL_PAGE';
  tabId: number;
}

interface GetCtxMsg {
  type: 'GET_PAGE_CONTEXT';
}

let lastUrl = location.href;

async function evaluateAndMaybeBlock(): Promise<void> {
  const ctx = gatherPageContext();
  try {
    const res = (await chrome.runtime.sendMessage({
      type: 'CLASSIFY',
      ctx,
    })) as {
      ok: boolean;
      verdict?: { verdict: string; reason: string; category: Category };
      sessionActive?: boolean;
    };

    if (!res.ok || !res.verdict) return;

    if (res.verdict.verdict === 'BLOCKED' && res.sessionActive) {
      await mountOverlay(res.verdict.reason, res.verdict.category);
    } else {
      hideOverlay();
    }
  } catch {
    // Service worker asleep or extension reloading — ignore.
  }
}

// Listen for background push messages (SPA navigations, re-checks).
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const m = msg as BlockMsg | EvalMsg | GetCtxMsg;

  if (m.type === 'GET_PAGE_CONTEXT') {
    sendResponse(gatherPageContext());
    return false;
  }

  if (m.type === 'EVAL_PAGE') {
    void evaluateAndMaybeBlock();
    return false;
  }

  if (m.type === 'SHOW_BLOCK') {
    const b = m as BlockMsg;
    void mountOverlay(b.reason ?? 'Blocked by StudySlicer.', b.category ?? 'Distraction');
    return false;
  }

  if (m.type === 'HIDE_BLOCK') {
    hideOverlay();
    return false;
  }

  return false;
});

// Initial evaluation once the DOM is ready.
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void evaluateAndMaybeBlock(), {
    once: true,
  });
} else {
  // Small delay so the page has rendered some content for the snippet.
  setTimeout(() => void evaluateAndMaybeBlock(), 800);
}

// SPA navigations: re-check when the URL changes without a full reload.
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
    void evaluateAndMaybeBlock();
  }, 600);
}
