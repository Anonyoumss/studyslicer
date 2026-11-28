import { extractSearchQuery } from '../shared/knowledge';
import type { PageContext } from '../shared/types';

function visibleTextSnippet(max = 300): string {
  try {
    // innerText approximates visible text; fall back to textContent.
    const text = (document.body?.innerText ?? document.body?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    return text.slice(0, max);
  } catch {
    return '';
  }
}

function youtubeMeta(): { title?: string; description?: string } {
  if (!location.hostname.includes('youtube.com')) return {};
  const title =
    document.querySelector('meta[property="og:title"]')?.getAttribute('content') ??
    document.querySelector('h1.ytd-watch-metadata yt-formatted-string')?.textContent ??
    undefined;
  const description =
    document
      .querySelector('meta[name="description"]')
      ?.getAttribute('content') ??
    document.querySelector('#description-inline-expander yt-attributed-string')?.textContent ??
    undefined;
  return { title, description };
}

export function gatherPageContext(): PageContext {
  const yt = youtubeMeta();
  const title = yt.title ?? document.title ?? '';
  const snippet =
    yt.description?.slice(0, 300) ??
    visibleTextSnippet(300);
  const search = extractSearchQuery(location.href);
  return {
    url: location.href,
    title,
    query: search?.query,
    snippet,
    engine: search?.engine,
  };
}
