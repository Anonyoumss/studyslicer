# StudySlicer

A Chrome Manifest V3 extension (React + TypeScript + Vite) that pairs
context-aware AI distraction blocking for **SAT** and **GAT** prep with
automatic study logging — styled with Google Material 3 Expressive tokens.

## Features

- **Every-search logger** — intercepts navigations on Google, Bing, DuckDuckGo,
  YouTube and Wikipedia; extracts queries and records every study session slice
  in IndexedDB (Dexie).
- **AI Context Gatekeeper** — two-tier classifier:
  1. Instant local heuristics (SAT/GAT keyword rules, allowed domains, learned
     keywords) — always works offline.
  2. LLM judge via **Google Gemini** (`gemini-2.5-flash` by default) or local
     **Ollama** (`http://localhost:11434`). Verdicts are cached per
     URL+title hash for 24 h.
- **Offline resilience** — when an LLM judges a page, its study keywords are
     learned into IndexedDB; custom topics are expanded into keyword sets while
     the AI is reachable, so blocking keeps working with no network.
- **Focus Shield** — during an active focus session, blocked pages get a
  Shadow-DOM full-screen M3 overlay. A 120-character typed accountability
  sentence (paste/copy disabled) grants a 5-minute temporary pass.
- **Time slicing** — `chrome.idle` (60 s) + `chrome.tabs` tracking accrues
  active-tab time in 30 s slices via `chrome.alarms`.
- **Material 3 Expressive UI** — HCT tonal palette from
  `@material/material-color-utilities` (seed `#6750A4`, dark/light), Plus
  Jakarta Sans / Roboto Flex / JetBrains Mono (bundled via Fontsource — fully
  local, no CDN), 28 px cards, pill buttons, Framer Motion springs.
- **GitHub Actions release** — push a `v*` tag to build, zip `dist/`, and
  publish a GitHub Release.

## Development

```bash
npm install
npm run dev      # Vite dev server with HMR
npm run build    # tsc --noEmit && vite build → dist/
npm run zip      # pack dist/ into studyslicer.zip
```

Load `dist/` (or the dev build) at `chrome://extensions` → *Load unpacked*.
Works in Chrome and Brave on Linux.

## AI provider setup

### Gemini (cloud)

1. Get an API key at <https://aistudio.google.com/apikey>.
2. Dashboard → Settings → paste the key, pick a model (default `gemini-2.5-flash`).

### Ollama (local, private)

1. `ollama pull llama3.2` (or any instruct model).
2. **CORS is required** — Chrome extensions have their own origin. Start Ollama with:

   ```bash
   OLLAMA_ORIGINS="chrome-extension://*" ollama serve
   ```

   On Linux with the systemd user service, add to `~/.config/systemd/user/ollama.service`
   (or your service file):

   ```ini
   Environment="OLLAMA_ORIGINS=chrome-extension://*"
   ```

3. Dashboard → Settings → provider `ollama`, URL `http://localhost:11434`, model name.

### No AI configured

Tier-1 heuristics still classify obvious study/distraction pages. The dashboard
shows "AI offline · heuristics". Learned keywords accumulate as you browse, so
the local layer improves over time.

## Releasing

```bash
git tag v1.0.0 && git push origin v1.0.0
```

`.github/workflows/release.yml` builds the extension and attaches
`studyslicer-v1.0.0.zip` to a GitHub Release.

### Chrome Web Store (optional)

Set repo variable `CWS_PUBLISH=true` and secrets `CWS_CLIENT_ID`,
`CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`, `CWS_EXTENSION_ID` to enable the
auto-upload job.

### Self-hosted auto-update (Linux, no store)

Host the `.zip`/`.crx` and an `updates.xml` on GitHub Releases and point Chrome's
managed policy at it (`/etc/opt/chrome/policies/managed/`), or re-load unpacked
after each release.

## Architecture

```
src/
├── background/    service worker: navigation hooks, idle-aware slicer,
│                  message router, popup/dashboard API
├── content/       content script + Shadow-DOM BlockerOverlay
├── popup/         action popup (focus mode, timer, AI status, quick stats)
├── dashboard/     full-page activity log, analytics, settings
└── shared/        types, Dexie schema, heuristics, LLM clients, M3 theme
```
