# StudySlicer — Build Report (v0.0.9-alpha)

Chrome Manifest V3 extension for standardized-test prep: topic-driven AI
distraction blocking, honest engagement timing, bilingual EN/AR support, a
total study audit trail, an adaptive Pomodoro engine, and a unified API key
vault with offline-first blocking — on your custom color palettes with
Material 3 Expressive geometry.

- **Repo:** https://github.com/Anonyoumss/studyslicer (public)
- **Landing page:** https://anonyoumss.github.io/studyslicer/ (GitHub Pages, `docs/`)
- **Version:** `0.0.9` — **Alpha phase**. Tagged `v0.0.9-alpha`.
- **Stack:** React 19 · TypeScript · Vite 6 · `@crxjs/vite-plugin` (MV3) · Dexie
  (IndexedDB, schema v2) · Framer Motion · anime.js (landing) · lucide-react ·
  Fontsource (IBM Plex Sans, IBM Plex Sans Arabic, Fraunces, Amiri, IBM Plex Mono).

---

## 0e. v0.0.9-alpha changelog

| Area | v0.0.8-alpha | v0.0.9-alpha |
|---|---|---|
| Arabic keywords | `\b` never matches Arabic script → all Arabic study pages scored 0 → distraction hard-block | `arBounded()` rewrites `\b` to lookarounds covering Arabic ranges; verified `تأسيس رياضيات يلو تحصيلي 26` → `ALLOWED`/SAAT, gaming titles still defer to judge |
| Offline matcher | `التحصيلي` topic missed `تحصيلي` text | Definite-article variants + alef/ya/taa-marbuta folding in `normalizeSearchText` |
| YouTube heuristic | Distraction-domain rule could pre-block watch pages | `deferToJudge` flag — YouTube always escalates to LLM/offline matcher |
| Analytics | Visits <30s never logged; blocked visits dropped | `closeSlice` attributes unticked tail (≤2 ticks) and persists `BLOCKED` rows |
| Companion text | Raw `{"study_hint": …}` JSON shown | `unwrapAiText` extracts readable strings for hints/actions/motto |
| Companion state | Failed Commons fetch refetched every poll | 15min negative cache per university |
| Legal links | `privacy.html`/`terms.html` relative → 404 | `chrome.runtime.getURL()` absolute paths |

## 0e. v0.0.8-alpha changelog

| Area | v0.0.7-alpha | v0.0.8-alpha |
|---|---|---|
| AI health check | First-entry failure could report offline | `probeProvider` walks **every** enabled vault entry, reports first healthy as server with `fallback · provider #N` detail; `5xx` now retryable; status chip shows `provider/model (detail)` |
| Backup | Storage reset on reload = data loss | **JSON export/import**: settings, presets, topics, learnings, dream profile + cached images, slices/searches; **Include API keys unchecked by default** (secrets stripped) |
| Open tabs | Only new navigations judged | **Retroactive sweep** on session start: `tabs.query({})` → `EVAL_PAGE` per tab, `chrome.scripting` injection fallback (`scripting` permission added) |
| YouTube | URL-only classify could block pre-title | `isYouTubeWatchUrl` skips early classify; content waits for `ytd-watch-metadata` title + description first |
| Prompt gating | AI hosts only | **Universal inspector**: Enter/submit/Send-click on any `textarea`/`input`/`contenteditable` during a session → text classified vs topics (8+ chars, 60s dedupe, shield-aware) |
| Debate typing | Host pages ate Space/hotkeys | Card + textarea `stopPropagation`/`stopImmediatePropagation` on keydown/keyup/keypress |

---

## 0d. v0.0.7-alpha changelog

| Area | v0.0.6-alpha | v0.0.7-alpha |
|---|---|---|
| Blocking speed | Page renders, then classify | Early classify on `onCommitted` + **"Verifying study topic…" veil** (shows after 400ms, lifts on ALLOWED), initial delay 800→300ms, **3.5s LLM budget** before offline matcher |
| AI chat sites | Could block claude.ai/chatgpt before typing | **New-chat rule**: `/`, `/new`, `/app`, `/chat`, `/c` screens on AI hosts are never page-classified; prompts gated on submit; existing threads still evaluate |
| Pass bypass | 120-char typed sentence → 5-min pass (gameable) | **AI gatekeeper debate**: "This helps my study" judged vs page/topics (nonsense rebutted → URL whitelisted for session); "Emergency" → challenged, grants **one-time 2-min** window logged `EMERGENCY_OVERRIDE`; **offline = buttons disabled** |
| Companion | FAB could stay hidden if state fetch failed | Hardened `!important` fixed host CSS + instant mount; card shows goal uni/test/score + **Explain / Quiz / Progress** AI actions (`COMPANION_ACTION`) |

### Bug fixes
- `OVERRIDE` message retired (legacy type kept in union); `REQUEST_PASS` enforces min-20-char + AI verdict in the service worker.
- Emergency pass is one-time via `chrome.storage.local` flag — cannot be repeated.

---

## 0c. v0.0.6-alpha changelog

| Area | v0.0.5-alpha | v0.0.6-alpha |
|---|---|---|
| Gemini models | `gemini-3.1-flash` default (invalid → 404) | **Valid catalog**: default `gemini-3.1-flash-lite`; 404/not-found auto-retries `gemini-3.1-flash-lite` → `gemini-3.5-flash-lite`; probes use real `generateContent` |
| API keys | Per-provider key boxes + Gemini chip pool | **Unified key vault**: unlimited entries = provider + key/URL + model + status badge (`Active`/`Rate-Limited`/`Invalid / 404`/`Untested`) + per-entry Test/Remove; providers incl. Ollama Local & Custom OpenAI-compatible |
| Failover | Rotate Gemini keys on 429 only | **Sequential failover**: `generateSmart()` tries every enabled entry top-to-bottom; any retryable error (429/404/network/timeout) cools the entry down 60 s and falls through — classification, hints, mottos, topic expansion, date lookup all use it |
| Offline blocking | Lenient `ALLOWED` fallback | **Strict topic matcher**: active session + AI down → title/URL/query/snippet matched against session topics + custom keywords (lowercase, Arabic diacritics stripped, word-boundary for ≤4-char Latin tokens). Match → `ALLOWED` (`offline-keyword`); no match → `BLOCKED` (`offline-strict`) + Focus Shield |
| Custom keywords | — | `customAllowedKeywords` chip input in Settings tunes the offline blocker |
| Companion | Mounted only after state fetch resolved | **Decoupled**: FAB mounts the instant `focusSession.active` — never gated on AI or `GET_COMPANION_STATE` success; live preview card added to Dashboard Settings (motto, dream-photo cycling, stats/streak, working hint button) |
| Provider selector | Gemini/Ollama/OpenAI/Claude | Added **Auto failover** option; vault order is authoritative when entries exist |

### Bug fixes
- `llm.ts` rewritten around `ApiEntry` credentials (`entriesFor`, `generateWithEntry`, `generateSmart`, `probeEntry`); legacy per-provider fields still synthesise entries so existing installs keep working.
- `TEST_API_ENTRY` message added for per-key vault testing.

---

## 0b. v0.0.5-alpha changelog

| Area | v0.0.4-alpha | v0.0.5-alpha |
|---|---|---|
| Language switch | dir flipped first click, strings second | **Atomic 1-click EN ↔ AR**: `setUiLanguage` + `dir`/`lang` + state update in the same handler (dashboard, landing, overlay, companion) |
| Sliders | translucent/washed tints possible | **Solid M3 tokens**: `--surface-2` track, `--accent` thumb, `--on-accent` label, 1px border; no backdrop-filter on controls |
| Theme presets | accent-only in places | **Full multi-token switch**: every `--bg/--surface/--accent/--highlight/--border` token flips across light+dark for Tactile Academic, Counselor Signal, custom accent |
| Pomodoro | flat 25/5 | **Adaptive engine**: 25:00 study → break displayed `05:00` / real 3:00 (5/3 warp) → 20:00 study / 02:00 micro-break; Standard 25/5 toggle in Settings; `PomodoroState` extended (workTargetMs, rewardMs, rewardWarp, blocksDone) |
| Dream goal | single exam + score | **Multi-test admissions builder**: KFUPM Early/Regular-Tahsili/SAT templates, per-test target score + exam date, custom tests, application deadline, upcoming dates, **"Lookup dates with AI"** (`LOOKUP_DATES`), days-remaining pills in Dashboard header + Companion |
| Campus images | remote URLs cached by query | **Dexie IndexedDB blob cache** (`dreamImages` table, schema v2): multi-query Commons search → fetch → data URLs, instant offline |
| Changelog | — | **`CHANGELOG.md`** (0.0.5→1.0.0), release.yml embeds the matching section as GitHub Release notes, "What's New" card in Dashboard + collapsible section on landing |
| Repo hygiene | untracked `logo.jpg`, missing `docs/logo.svg` | `logo.jpg` deleted; `docs/logo.svg` added so the landing navbar/footer logo renders |

### Bug fixes
- Language double-click: root cause was `setUiLanguage` running in a post-render effect while `t()` read the stale module language; now synchronous in the change handler.
- `PomodoroState` literals migrated to full v0.0.5 shape; `getPomodoro()` back-fills new fields for stored v0.0.4 states.

---

## 0a. v0.0.4-alpha changelog (hybrid DS + feature round)

| Area | v0.0.3-alpha | v0.0.4-alpha |
|---|---|---|
| Logo | Prism-blade emblem | **Open book + broken-circle pocket clock** (navy/ochre, transparent); PNGs re-rasterized with alpha |
| Extension DS | Tactile Academic only | **Your palettes + M3 Expressive geometry**: Tactile Academic (paper/slate + navy/ochre) and Counselor Signal (mineral mist + teal/amber) surfaces, 4 brand accents + custom hex picker, 24–28 px cards, pill buttons, `700/47` + `1400/67` springs |
| Theme labels | "Paper / Slate / Auto" | **Light / Dark / Auto** segmented control with Sun/Moon/Monitor icons; live system-theme listener |
| Arabic | `dir=rtl` only | **Real translations**: `shared/i18n.ts` dictionary wired through popup, dashboard, Focus Shield, companion; numbers/timers LTR-isolated |
| Popup presets | All 8 modes | **Max 4**, user-chosen in Settings (`popupPresets`) |
| Idle behavior | Verdicts shown while inactive | **Zero judging when no session**: content skips CLASSIFY, popup shows "Ready — no active session", `currentTab` verdict gated on session |
| Session end | Reason dropdown + quiet-hours auto-unlock | **Written reason ≥80 chars** (paste/copy disabled, enforced in background); quiet hours removed entirely |
| AI provider UI | Dropdown | **Animated sliding pill selector** (Gemini · Ollama · OpenAI · Claude), only selected provider's fields render; full Gemini catalog (3.1-flash default, 3.5-flash-lite, 3.8-flash, 4-hydrogen, 4-neon, 4-carbon + custom) |
| Topic suggestions | Static chips only | **"Suggest topics" button** → `SUGGEST_TOPICS` message → AI generates sub-topics from 14-day allowed-study history, offline keyword fallback |
| Always-allowed | incl. `nur.sa`, `qiyas.sa`, Desmos in generic calc preset | `noor.moe.gov.sa`/`nur.sa` removed; presets split into **Khan Academy, Desmos Graphing, ETEC/Qiyas Portal (`etec.gov.sa`), Pomodoro timers, Dictionary & translators, Official exam portals**; `calc`→`desmos` id migration |
| Dream goal | Free-text motto + manual image URLs only | **Dream Goal Profile**: university + target exam + target score; **Wikimedia Commons API** auto-curates campus images (cached per university); AI-generated motivational line referencing the goal (cached per goal tuple, offline fallback); custom quote chips + uploads kept |
| Dashboard | — | **React ErrorBoundary** fallback so the dashboard can never black-screen; settings footer links Privacy/Terms |
| Legal | — | `docs/privacy.html` + `docs/terms.html` (MIT, local storage, provider terms), also shipped inside the extension via `public/` |
| Landing page | Static DS page | **EN/عربي toggle + Light/Dark toggle**, blocking-first copy, "Built for students preparing for standardized tests" on its own line, functional HTML/CSS demos (popup ring, Focus Shield, companion) animated with **anime.js**, exam badges, footer legal links |
| README | Text architecture | **Rendered SVG architecture diagram** with clickable anchors (`#installation`, `#ai-providers`, `#architecture`, `#privacy`), `docs/assets/` UI previews, **"Download Extension (ZIP)"** label |

### Bug fixes
- Dashboard black-screen crash path closed via ErrorBoundary + simplified boot.
- `getSettings()` migration: legacy `quietHours` deleted, `calc` preset id → `desmos`, `popupPresets` validated to ≤4 known modes.
- `END_SESSION` enforces the 80-char minimum in the service worker, not just the UI.

---

## 0. v0.0.3-alpha changelog (design-system overhaul)

| Area | v2.0.0 | v0.0.3-alpha |
|---|---|---|
| Design system | Material 3 Expressive (`--md-*` tokens, purple seed, 28 px blobs) | **Tactile Academic & Editorial v1.0** — `--bg/--surface/--accent/--highlight` semantic tokens, 1 px structural borders, radii 4/6/12/16/pill, Warm Paper + Deep Slate, Academic Navy ↔ Warm Ochre brand switch. `@material/material-color-utilities` removed |
| Palette | Purple default | Navy `#1C2B4A` + Ochre `#B8823F` everywhere: icon, popup, dashboard, Focus Shield, companion, landing page |
| Logo | Hex-prism PNGs with visible edges | New transparent SVG emblem — distraction ring sliced by an ochre prism blade — rasterized to 16/48/128 PNG with alpha, zero fringes |
| Typography | Plus Jakarta / Roboto Flex / JetBrains Mono | IBM Plex Sans + IBM Plex Sans Arabic (UI), Fraunces/Amiri (display), IBM Plex Mono (timers) — all bundled, zero CDN |
| Bilingual | English only | Arabic keyword rules (التحصيلي، قدرات، قياس، نحو، أدب…), RTL layout option (`dir`/`lang` + logical properties), `ds-ltr` isolation for numbers/timers |
| Tests | SAT / GAT / SAT+GAT / Custom | **SAT · SAAT · GAT · KFUPM Early · STEP · IELTS · TOEFL · Custom** presets with bilingual topic lists |
| Topic suggestions | Vague chips (coding, biology…) | Realistic chips: SAT Math, SAAT, قدرات كمي/لفظي, KFUPM Early SAT, STEP, IELTS, TOEFL, English/Arabic Grammar |
| Custom session | Disabled until topics saved in Dashboard | **Inline quick-topic bar in the popup** — type topics, press Enter, start immediately; also persists them to settings |
| Session end | Hold-to-confirm button | **Reasoned end**: pick a reason (late night, daily target done, emergency, finished block) + optional **quiet hours** auto-unlock |
| Timer rewards | — | **Silent 25/5 Pomodoro**: 25 min verified-active → 5 min guilt-free reward window, zero notifications, badge-only |
| AI providers | All four forms shown at once | **Single-provider selector** — only the selected provider's fields render; Ollama featured first on the landing page |
| Gemini | Single key, `gemini-3.8-flash` | **Multi-key chip input with automatic rotation on 429/quota**; `gemini-3.1-flash` added as lightweight default |
| Always-allowed | 4 presets + bare domain input | Same presets + Saudi portals (ETEC, Qiyas, Noor, KFUPM) + clickable domain examples (khanacademy.org, desmos.com, etec.gov.sa) |
| Companion | — | **Study companion**: optional animated SVG mascot (idle/study/reward moods), dream-goal vision board (URL or uploaded photos + motto), daily stats, streak, reward status, on-demand AI study hints |
| Landing page | Purple M3 page | Full DS redesign — navy/ochre, zero emojis (inline SVG icons), real install links, Ollama-first AI section |
| Marketing copy | Taglines inside extension UI | Removed — labels only |
| Repo hygiene | — | README modeled on top OSS projects, repo description + topics set via `gh`, commits authored as `Anonyoumss` |

---

## 1. v2.0.0 changelog (what was fixed / rebuilt)

| Area | v1.0.0 | v2.0.0 |
|---|---|---|
| Blocking model | Domain/keyword heuristics + generic SAT/GAT judge | **Session-topic-driven**: every page/search/video/chat prompt judged against the *active session's* topics (SAT, GAT/Qudrat, SAT+GAT, or custom list) |
| Social/chat sites | Only blocked under strict mode or zero-signal heuristic | **Zero-grace block** while a session is active — Discord, Gmail, Reddit, X, Instagram, TikTok, WhatsApp, Teams, Slack etc. block instantly when no study signal exists |
| AI chatbots | Not handled | **Prompt interception** on Gemini, ChatGPT, Claude, Copilot, Perplexity, Poe, Character.ai via keydown/click observers + MutationObserver on chat titles; off-topic prompts trigger the Focus Shield |
| YouTube | Classified on possibly-stale nav title | **Waits for real metadata** (`ytd-watch-metadata`/`h1`, stable `document.title` ≥700 ms, 5 s cap) before judging; re-evaluates on SPA title changes |
| Pre-screen UX | Nothing while AI thought | **Subtle "scanning" badge** (top-center pill, non-blocking) on uncached pages during evaluation |
| Always-allowed | User domains only | **Toggleable preset chips**: Pomodoro timers, calculators/graphing (Desmos…), dictionary/translator, official exam portals (College Board, Qudrat, NUST, ETS, Khan) + custom domains |
| Session modes | GAT / SAT / Both + End button in popup | **SAT / GAT (Qudrat) / SAT+GAT / Custom Session** (topic chips); **no exit in popup** — sessions end only via hold-to-confirm (2.5 s press) in Dashboard → Settings |
| Timer | Accrued whenever tab active during session | **True engagement gating**: window must be focused (`chrome.windows.onFocusChanged`), tab verdict must be ALLOWED, and real user activity (input events or playing `<video>`) within 45 s — reported by content-script pings |
| Popup speed | Dexie scan on every open | **Instant paint**: background maintains `liveSummary` in `chrome.storage.local`, updated every tick/event; popup renders synchronously from storage then refreshes |
| AI providers | Gemini + Ollama | **Gemini, OpenAI, Anthropic Claude, Ollama** — each with API key + latest-model dropdown + custom model ID. Auto order: Gemini → OpenAI → Anthropic → Ollama |
| Topic input | Plain textarea | **M3 chip input** (Enter/comma to add, × to remove, backspace-delete) + one-click suggested chips |
| Theme switcher | `<select>` | **Animated M3 Expressive segmented control** with spring sliding thumb (Light/Dark/Auto) |
| Accent picker | "Seed Color" + raw input | **"Theme Accent Color"** + helper text + 6 preset swatches + custom picker |
| Analytics | Basic bars | Added **block rate %**, per-category **share %**, per-day allowed/blocked stacked bars |
| Branding | "S" text icon | New geometric **focus-prism logo** (hexagonal prism sliced into 3 beams) — SVG + PNG 16/48/128 |
| Repo hygiene | — | MIT `LICENSE`, `CONTRIBUTING.md`, restyled `README.md`, GitHub Discussions enabled, landing page at `docs/` (GitHub Pages) |

---

## 2. File tree & module map

```
studyslicer/
├── manifest.json                  MV3 manifest v2.0.0 (tabs, webNavigation,
│                                  storage, idle, alarms; <all_urls>)
├── vite.config.ts                 CRXJS + React + MPA inputs (popup, dashboard)
├── LICENSE                        MIT
├── CONTRIBUTING.md                dev setup + PR checklist
├── README.md                      badges, features, quickstart, architecture
├── docs/index.html                Landing page (GitHub Pages, self-contained M3)
├── .github/workflows/release.yml  tag → build → zip → GitHub Release (+ CWS job)
├── public/
│   ├── logo.svg                   Focus-prism logo (source)
│   └── icons/icon{16,48,128}.png  Rasterised logo
└── src/
    ├── shared/
    │   ├── types.ts               SessionMode, Settings (4 providers), LiveSummary,
    │   │                          VerdictSource per provider, Message union, Analytics
    │   ├── db.ts                  Dexie: slices, searches, verdictCache (24 h), learnings
    │   ├── knowledge.ts           SAT/GAT keyword rules, ALLOW_PRESETS, AI_CHAT_HOSTS,
    │   │                          SOCIAL_DISTRACTION_DOMAINS, extractSearchQuery,
    │   │                          effectiveSessionTopics/effectiveAllowedDomains,
    │   │                          buildJudgePrompt
    │   ├── heuristics.ts          Tier-1 classifier (allowlists → keyword scoring →
    │   │                          strictness-aware distraction rules)
    │   ├── llm.ts                 generateText() for gemini/openai/anthropic/ollama,
    │   │                          MODEL_CATALOG dropdowns, probeProvider, judgeWithLlm
    │   ├── classifier.ts          classify() pipeline + refreshLlmStatus +
    │   │                          maybeExpandCustomTopics + expandCustomTopics +
    │   │                          recordOverride
    │   ├── settings.ts            chrome.storage.local settings/session/liveSummary/
    │   │                          llmStatus; chrome.storage.session temp passes
    │   └── theme.ts               SchemeExpressive → ~40 --md-* vars, light+dark
    ├── background/
    │   ├── index.ts               SW: alarms, idle, window focus, nav hooks,
    │   │                          message router (CLASSIFY/ACTIVITY/SET_FOCUS_MODE/
    │   │                          GET_LIVE_SUMMARY/…), streak, analytics
    │   └── tracker.ts             Per-tab tracking, engagement-gated 30 s slicer,
    │                              liveSummary writer, rehydrate
    ├── content/
    │   ├── index.tsx              Session-state cache, scan badge, classify flow,
    │   │                          YouTube metadata waiter, AI-chat prompt observers,
    │   │                          activity pings, SPA nav hooks
    │   ├── pageContext.ts         title/snippet/YouTube-meta/query extraction
    │   ├── overlay.tsx            Shadow-DOM mount + BlockerOverlay (120-char unlock)
    │   └── overlay.css            M3-token overlay styles
    ├── popup/                     4-mode preset grid, timer ring, AI pill, stats;
    │                              renders instantly from liveSummary
    ├── dashboard/
    │   ├── App.tsx                Log / Analytics / Settings tabs, session card
    │   │                          with HoldToConfirm, provider blocks, chip inputs,
    │   │                          preset toggles, theme + accent pickers
    │   ├── components.tsx         ChipInput, SegmentedControl (layoutId thumb),
    │   │                          ModelPicker, HoldToConfirm, Field
    │   └── dashboard.css          v2 styles (chips, presets, swatches, hold-fill)
    └── styles/app.css             Shared M3 component layer
```

---

## 3. How the AI + offline keyword-expansion fallback works (v2)

```
page/chat context
   │
   ├─ temp pass (5-min override)?            → ALLOWED 'temp-pass'
   ├─ 24 h verdictCache (url+title hash)?    → cached verdict
   ├─ preset/user allowlist domain?          → ALLOWED 'domain'/'preset'
   ├─ Tier-1 heuristics (keywords+learned)  → definitive verdict
   ├─ session active && social domain && no study signal → BLOCKED (zero grace)
   ├─ session active? → LLM judge (Gemini→OpenAI→Anthropic→Ollama)
   │                    prompt includes ACTIVE session topics
   └─ fallback → ALLOWED (heuristics only; strict+distraction may still block)
```

- **LLM skipped when idle**: with no focus session, ambiguous pages go straight
  to the offline fallback — zero API spend while casually browsing.
- **Learning loop**: every ALLOWED LLM verdict contributes ≤5 keywords to
  `db.learnings` (weight = hits). Heuristics score learned keywords with a
  `min(weight,3) × 0.5` boost; custom-session topics inject as weight-4 boosts.
- **Automatic topic expansion**: `refreshLlmStatus()` (60 s throttle) detects a
  reachable provider → `maybeExpandCustomTopics()` prompts the LLM for ≤40
  study phrases for the effective session topics (`{"keywords":[…]}`), tries
  providers fault-isolated in auto order, stores via `learnKeywords(…, 'user-topic')`.
  Runs once per unique topic fingerprint (`topicsExpandedHash` in storage) and
  re-runs on settings save or when topics change.
- **Result**: with Gemini configured once, the local Dexie keyword cache keeps
  the blocker intelligent through rate limits, offline periods, and provider
  outages.

---

## 4. Engagement-gated timer & instant popup (v2 internals)

- Content script caches `focusSession` from `chrome.storage.local` and reports
  `ACTIVITY` pings (throttled 1/10 s) on `mousemove/mousedown/keydown/scroll/
  touchstart/wheel`, plus every 15 s while a `<video>` is actually playing.
- Background stores `lastActivity[tabId]`; `chrome.windows.onFocusChanged`
  tracks the focused window.
- Each 30 s `chrome.alarms` tick accrues slice time **only** when: tab is
  active in the focused window AND system not idle AND `verdict === 'ALLOWED'`
  AND `now − lastActivity < 45 s`.
- `updateLiveSummary()` rewrites `chrome.storage.local.liveSummary` on every
  tick, session change, verdict and CLEAR_DATA — the popup reads it directly
  and paints in <50 ms, then refreshes via `GET_POPUP_STATE`.

---

## 5. Material 3 Expressive implementation

- **Color**: `theme.ts` — seed → `argbFromHex` → `Hct.fromInt` →
  `SchemeExpressive` (the M3 Expressive scheme) → ~40 roles as `--md-*` vars in
  light+dark; applied to `documentElement` or the shadow host.
- **Typography**: Fontsource variable fonts bundled in `dist/` — Plus Jakarta
  Sans (display), Roboto Flex (body), JetBrains Mono (timers/logs) — no CDN.
- **Shape**: 28 px cards, 20 px squircles, 9999 px pills.
- **Elevation**: tonal `surface-container-*` steps, no borders/shadows.
- **Motion**: Framer Motion springs — `700/47` spatial, `1400/67` fast,
  `300/35` overlay; the theme segmented control animates a `layoutId` thumb.

---

## 6. Install & configure (Linux · Chrome/Brave)

```bash
cd studyslicer && npm install && npm run build   # → dist/
```

1. `chrome://extensions` or `brave://extensions` → Developer mode →
   **Load unpacked** → select `dist/`.
2. Click the toolbar icon → choose **SAT / GAT / SAT+GAT / Custom**.
   Custom sessions snapshot your topic chips from Dashboard → Settings.
3. **Dashboard → Settings**: provider keys (Gemini/OpenAI/Claude) or Ollama
   (`OLLAMA_ORIGINS="chrome-extension://*" ollama serve`), strictness, topic
   chips, always-allowed presets, theme accent + mode.
4. To end a session: Dashboard → Settings → **hold "Hold to end"** for 2.5 s.

---

## 7. Repo, release & community status

| Item | Status |
|---|---|
| Repo | https://github.com/Anonyoumss/studyslicer (public) |
| Tag | `v0.0.8-alpha` pushed → Release workflow builds `studyslicer-v0.0.8-alpha.zip` with CHANGELOG notes |
| Prior releases | `v2.0.0`, `v1.0.0` (superseded) |
| Version policy | Alpha phase — stays `0.0.x` until all features verified, then 1.0.0 |
| Discussions | Enabled — issues for bugs, discussions for ideas/features |
| Pages | Live at https://anonyoumss.github.io/studyslicer/ (`docs/` on master) |
| License | MIT (`LICENSE`) |
| Web Store | Optional CI job gated on `CWS_PUBLISH=true` + secrets |
