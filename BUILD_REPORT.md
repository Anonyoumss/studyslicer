# StudySlicer — Build Report

Chrome Manifest V3 extension for SAT & GAT prep: context-aware AI distraction
blocking + automatic study logging, styled with Google Material 3 Expressive.

- **Repo:** https://github.com/Anonyoumss/studyslicer (private)
- **Version:** `v1.0.0` — tag pushed; GitHub Actions release workflow triggered.
- **Stack:** React 19 · TypeScript · Vite 6 · `@crxjs/vite-plugin` (MV3) · Dexie
  (IndexedDB) · Framer Motion · lucide-react · `@material/material-color-utilities` ·
  Fontsource variable fonts.

---

## 1. File tree & module map

```
studyslicer/
├── manifest.json                  MV3 manifest (permissions, SW, content script)
├── vite.config.ts                 CRXJS plugin + React + MPA inputs (popup, dashboard)
├── package.json / tsconfig.json
├── .github/workflows/release.yml  tag → build → zip → GitHub Release (+ optional CWS upload)
├── public/icons/                  icon16/48/128.png
└── src/
    ├── shared/
    │   ├── types.ts               All interfaces + typed message protocol
    │   ├── db.ts                  Dexie schema + verdict cache + keyword learning
    │   ├── knowledge.ts           SAT/GAT keyword rules, engines, LLM judge prompt
    │   ├── heuristics.ts          Tier-1 instant classifier
    │   ├── llm.ts                 Gemini + Ollama REST clients, provider probe
    │   ├── classifier.ts          Full pipeline orchestrator + topic expansion
    │   ├── settings.ts            chrome.storage.local settings/session/temp-passes
    │   └── theme.ts               M3 HCT palette → --md-* CSS custom properties
    ├── background/
    │   ├── index.ts               Service worker: events, alarms, message router,
    │   │                          popup/dashboard APIs, streak, analytics
    │   └── tracker.ts             Navigation hooks, search extraction, 30s slicer
    ├── content/
    │   ├── index.tsx              Content script entry: context gather, classify,
    │   │                          SPA nav hooks, message handling
    │   ├── pageContext.ts         Title/snippet/YouTube-meta/search-query extraction
    │   ├── overlay.tsx            Shadow-DOM mount + BlockerOverlay React tree
    │   └── overlay.css            Overlay styles (M3 tokens via --md-*)
    ├── popup/                     Action popup (380×580)
    │   ├── popup.html / main.tsx / App.tsx / popup.css
    ├── dashboard/                 Full-page dashboard (chrome-extension page)
    │   ├── dashboard.html / main.tsx / App.tsx / dashboard.css
    └── styles/app.css             Shared M3 component styles (cards, chips, buttons)
```

### How each module works

- **`types.ts`** — `StudySlice`, `SearchRecord`, `VerdictResult`, `Settings`,
  `FocusSession`, `LlmStatus`, `PageContext`, plus the discriminated-union
  `Message` protocol shared by SW, popup, dashboard and content script.
- **`db.ts`** — Dexie DB `studyslicer` with four tables: `slices` (time-sliced
  activity), `searches` (every intercepted query), `verdictCache` (24 h TTL by
  URL+title hash), `learnings` (AI/user keywords with weights). Helpers:
  `hashKey`, `getCachedVerdict`/`putCachedVerdict`, `learnKeywords`,
  `getLearnedKeywords`.
- **`knowledge.ts`** — Regex rule sets mapping page text to
  `SAT Math | SAT Reading/Writing | GAT Quantitative | GAT Verbal`;
  strong-allow patterns for official resources (College Board, Qudrat, NUST…);
  `DISTRACTION_DOMAINS`; `SEARCH_ENGINES` + `extractSearchQuery()`;
  `buildJudgePrompt()` — the strict-JSON system prompt
  (`{allowed, subject, reason, keywords}`).
- **`heuristics.ts`** — Tier-1 classifier. Instant-allow for user-configured
  domains and official study resources; keyword scoring over title+query
  (weight 2) plus snippet (capped) plus learned keywords (weighted boost);
  hard-block for distraction domains under strict mode; returns `null` when
  ambiguous → escalates to the LLM.
- **`llm.ts`** — `geminiJudge()` →
  `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
  with `x-goog-api-key` header, `responseMimeType: application/json`,
  temperature 0.1. `ollamaJudge()` → `POST {base}/api/chat` with
  `format: "json"`, `stream: false`. `probeProvider()` pings Gemini with a
  tiny completion or Ollama `/api/tags` (and verifies the model is pulled).
  `judgeWithLlm()` tries providers in order and throws if all fail.
- **`classifier.ts`** — `classify()` pipeline:
  `temp-pass → 24 h cache → heuristics → LLM → offline fallback`.
  Every verdict (any source) is written back to `verdictCache`; ALLOWED LLM
  verdicts feed `learnKeywords()` so the offline layer improves. On LLM
  success/failure it refreshes the cached `LlmStatus` (60 s throttle) and, when
  reachable, fires `maybeExpandCustomTopics()`. `recordOverride()` logs the
  typed-sentence unlock as a BLOCKED slice.
- **`settings.ts`** — `chrome.storage.local` for `settings`, `focusSession`,
  `llmStatus`; `chrome.storage.session` for 5-minute temp passes keyed by URL.
- **`theme.ts`** — `buildThemeVars(seed)` uses
  `Hct.fromInt(argbFromHex(seed))` + `new SchemeExpressive(hct, isDark, 0)` and
  emits ~40 `--md-*` custom properties per mode; `applyTheme()` writes them to
  `documentElement` (extension pages) or the shadow host (overlay);
  `resolveMode()` handles system/light/dark.
- **`background/index.ts`** — SW entry: creates the `studyslicer-tick` alarm
  (0.5 min) and `chrome.idle.setDetectionInterval(60)`; wires
  `webNavigation.onCommitted`/`onHistoryStateUpdated`, `tabs.onUpdated`
  (complete → re-eval after 1.2 s for snippet), `tabs.onRemoved`,
  `idle.onStateChanged`, `idle.queryState(60)`; message router for
  `CLASSIFY`, `GET_VERDICT_STATE`, `OVERRIDE`, `GET_POPUP_STATE`,
  `SET_FOCUS_MODE`, `OPEN_DASHBOARD`, `GET_LOG`, `GET_ANALYTICS`,
  `GET/SET_SETTINGS`, `GET_LLM_STATUS`, `PROBE_LLM`/`TEST_CONNECTION`,
  `GET_STREAK`, `CLEAR_DATA`; `computeStreak()` (consecutive days with ≥1
  ALLOWED slice); `buildPopupState()`/`buildAnalytics()`.
- **`background/tracker.ts`** — In-memory per-tab `TrackedTab` map. On
  navigation: closes the previous slice, extracts the search query, inserts a
  `SearchRecord`, classifies (with a `GET_PAGE_CONTEXT` round-trip to the
  content script for title/snippet), and pushes `SHOW_BLOCK`/`HIDE_BLOCK`.
  `tick()` runs every alarm: for each tracked tab that is the active tab of its
  window while a focus session exists and the system isn't idle, it accrues
  real elapsed ms (capped at 60 s to survive SW sleeps) and upserts the open
  Dexie slice row. `rehydrate()` re-tracks existing tabs on SW start.
- **`content/index.tsx`** — Gathers `PageContext` (title, first 300 chars of
  `innerText`, `meta[name=description]`, YouTube `og:title`/description,
  search query from `location`), sends `CLASSIFY`, mounts the overlay only
  when `verdict === 'BLOCKED' && sessionActive`. Hooks `history.pushState`/
  `replaceState`/`popstate` for SPA re-evaluation and answers
  `GET_PAGE_CONTEXT`/`EVAL_PAGE`/`SHOW_BLOCK`/`HIDE_BLOCK` messages.
- **`content/overlay.tsx` + `overlay.css`** — Creates `#studyslicer-block-host`,
  attaches an open ShadowRoot, injects the compiled CSS + an M3-themed React
  tree: shield icon, category + AI reason, streak flame, "Back to Study"
  (`history.back()`), and the override box — `<textarea>` with
  `onPaste/onCopy/onCut/onDrop` all `preventDefault()`ed, live
  "N more characters" counter (min 120), submit → `OVERRIDE` message → SW
  grants a 5-min pass in `chrome.storage.session` and hides the overlay.
- **`popup/`** — 380×580 popup: GAT/SAT/Both segmented selector + End session,
  animated SVG progress ring (fills over a 50-min block, Framer Motion spring
  `stiffness:700, damping:47`), live AI status pill (live / offline·heuristics /
  checking), current-tab verdict chip, 4 quick stats, "Open dashboard" button.
  Polls `GET_POPUP_STATE` every 5 s; 1 s ticker drives the timer.
- **`dashboard/`** — Full-page `chrome-extension://` page with three tabs:
  **Activity Log** (merged slices+searches, filter chips all/search/allowed/
  blocked, verdict chips, durations, timestamps), **Analytics** (14-day
  per-category bars + per-day allowed/blocked), **Settings** (provider select —
  Auto = Gemini primary with Ollama optional fallback / Gemini only / Ollama
  only — Gemini key+model, Ollama URL+model, strictness segmented control,
  custom topics & allowed-domains textareas, seed-color picker, theme select,
  Test connection, Clear data).
- **`styles/app.css`** — Shared M3 Expressive component layer: tonal
  `surface-container-*` cards (28 px / 20 px radii, no shadows/borders),
  9999 px pill buttons, uppercase label chips, styled inputs.

---

## 2. AI pipeline & offline keyword-expansion fallback

```
page context ──► temp pass? ──► 24h cache? ──► Tier-1 heuristics ──► LLM judge ──► fallback
   (URL+title hash)   (5-min override)   (SAT/GAT regex + learned kw)  (Gemini→Ollama)  (never hard-blocks
                                                                                     unless strict+distraction)
```

- **Gemini is primary.** With `provider: "auto"` + an API key, both
  `judgeWithLlm()` and `probeProvider()` try Gemini first, Ollama second.
  `provider: "gemini"` forces Gemini only; `"ollama"` forces local-only.
- **Learning loop.** Every ALLOWED LLM verdict contributes up to 5
  `keywords` into `db.learnings` (`learnKeywords`, weight = hit count). The
  heuristic layer scores learned keywords with a `min(weight,3) × 0.5` boost —
  so pages the AI approved become recognizable offline.
- **Topic expansion (automatic).** When `refreshLlmStatus()` sees a reachable
  provider, `maybeExpandCustomTopics()` runs once per unique topic set
  (fingerprint stored in `chrome.storage.local` under `topicsExpandedHash`):
  it prompts the LLM for up to 40 study search phrases for your custom topics
  (`{"keywords": [...]}`), fault-isolated per provider — Gemini first, Ollama
  as optional fallback — and stores them via `learnKeywords(..., 'user-topic')`.
  It also re-runs immediately when you save settings with new topics
  (`SET_SETTINGS` → `expandCustomTopics()`). Re-expansion happens automatically
  whenever the topic list changes and the AI is reachable.
- **Offline behavior.** With no AI: heuristics still allow/block obvious cases;
  ambiguous pages get an ALLOWED fallback (`source: "fallback"`) except under
  `strict` mode where known distraction domains are blocked. The popup shows
  "AI offline · heuristics".

---

## 3. Material 3 Expressive implementation

- **Color:** `src/shared/theme.ts` — seed `#6750A4` (user-configurable via a
  color picker in Settings) → `argbFromHex` → `Hct.fromInt` →
  `SchemeExpressive` (the M3 Expressive scheme variant) → ~40 roles
  (`primary`…`surfaceContainerHighest`, `onSurfaceVariant`, `outline`,
  `inversePrimary`, `surfaceTint`, fixed variants…) emitted as `--md-*` CSS
  variables for both light and dark. `applyTheme()` targets
  `document.documentElement` on extension pages and the shadow host on blocked
  pages, plus `color-scheme`.
- **Typography:** Fontsource variable fonts bundled into `dist/` (no CDN, no IP
  leak): **Plus Jakarta Sans Variable** (display/headlines — Google Sans is
  proprietary), **Roboto Flex Variable** (body), **JetBrains Mono Variable**
  (timers/logs/override box). Type scale per M3: 34–40 px display timer,
  12 px uppercase labels with 0.4–1.2 px tracking.
- **Shape:** asymmetric M3 Expressive geometry — 28 px cards, 20 px
  "squircle" stat cards, 9999 px pill buttons/segmented controls.
- **Elevation:** tonal `surface-container-low → highest` steps instead of
  shadows/borders.
- **Motion:** Framer Motion springs — spatial `stiffness:700, damping:47`
  (cards/timer ring), fast `1400/67` (button taps), slow `300/35` (overlay
  takeover) — no linear eases.

---

## 4. Install & configure on Linux (Chrome / Brave)

1. **Build** (already done — `dist/` is committed-ready):

   ```bash
   cd studyslicer
   npm install
   npm run build      # → dist/
npm run zip        # optional: studyslicer.zip
   ```

2. **Load the extension**
   - Chrome: `chrome://extensions` → enable **Developer mode** →
     **Load unpacked** → select `/home/nothingos/Downloads/Devin/studyslicer/dist`.
   - Brave: `brave://extensions` → same steps.
   - The StudySlicer icon appears in the toolbar; click it for the popup.

3. **Configure Gemini**
   - Get a free key at <https://aistudio.google.com/apikey>.
   - Click the extension icon → **Open dashboard** → **Settings** tab.
   - Provider: `Auto — Gemini primary, Ollama optional fallback` (default).
   - Paste the API key, keep model `gemini-2.5-flash` (or any Gemini model).
   - **Save settings**, then **Test AI connection** — the header pill should
     flip to "AI connected".
   - Optional: add **Custom study topics** (one per line) — the AI expands
     them into a local keyword cache automatically while online.

4. **Ollama (optional, fully local)**

   ```bash
   ollama pull llama3.2
   OLLAMA_ORIGINS="chrome-extension://*" ollama serve
   ```

   Then in Settings choose provider `Local Ollama only` (or leave Auto — it
   will be used as fallback), URL `http://localhost:11434`, model `llama3.2`.
   Without `OLLAMA_ORIGINS` the browser blocks the request with CORS/403.

5. **Use it** — pick **GAT / SAT / Both** in the popup. While the session is
   active, off-topic pages get the Focus Shield; a 120-char typed sentence
   grants a 5-minute pass.

---

## 5. GitHub repo & release status

| Item | Status |
|---|---|
| Repo | https://github.com/Anonyoumss/studyslicer (private, `gh repo create`) |
| Branch | `master` pushed (2 commits) |
| Tag | `v1.0.0` pushed → triggered `Release` workflow |
| Workflow | `.github/workflows/release.yml` — `npm ci && npm run build`, zips `dist/` → `studyslicer-v1.0.0.zip`, `softprops/action-gh-release` with generated notes |
| Release asset | `studyslicer-v1.0.0.zip` attached to the `v1.0.0` GitHub Release |
| Chrome Web Store | Optional job gated on repo variable `CWS_PUBLISH=true` + secrets (`CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`, `CWS_EXTENSION_ID`) |

> Note: the repo is **private**, so the Release (and its zip) is only visible to
you while signed in — flip it public under repo Settings if you want to share
builds.
