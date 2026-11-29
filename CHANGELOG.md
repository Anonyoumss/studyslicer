# Changelog

All notable changes to StudySlicer. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions are `0.x` while in alpha.

## [0.0.9-alpha] — 2026-11-29

### Fixed
- **Arabic study pages always blocked**: JS `\b` treats Arabic letters as non-word characters, so every Arabic keyword inside `\b(...)\b` patterns (`تحصيلي`, `القدرات`, `قياس`, …) could never match — Arabic YouTube videos and pages scored zero and hit the distraction-domain hard-block before the AI judge ran. All `KEYWORD_RULES` now use lookaround boundaries that treat Arabic script as word characters. Verified: `تأسيس رياضيات يلو تحصيلي 26` → instant `ALLOWED` (SAAT), gaming videos still defer to the judge.
- **Offline matcher missed definite-article forms**: topics like `التحصيلي` now also match pages writing `تحصيلي` (and normalization folds alef/ya/taa-marbuta variants).
- **YouTube watch pages bypass the distraction hard-block**: `classifyHeuristic` accepts a `deferToJudge` flag — YouTube URLs always escalate to the LLM/offline matcher instead of being pre-blocked; strong study keywords still allow instantly.
- **Analytics missing short visits**: `closeSlice` now attributes the unticked tail (≤2 tick intervals) and persists `BLOCKED` visits — previously any visit under ~30s vanished from the log.
- **Companion showed raw JSON**: models returning `{"study_hint": "…"}` / `{"motivation": "…"}` now unwrap to the readable string for hints, smart actions, and the dream motto.
- **Companion state stalls**: failed Wikimedia Commons fetches are negative-cached for 15min so `GET_COMPANION_STATE` doesn't refetch on every poll.
- **Privacy/Terms links 404**: dashboard footer now uses `chrome.runtime.getURL()` — the pages live at the extension root, not next to `dashboard.html`.

## [0.0.8-alpha] — 2026-11-29

### Fixed
- **"AI offline" with mixed vault keys**: `probeProvider` now walks every enabled entry and reports the first healthy one as the serving provider, with a `fallback · provider #N` detail when a later entry takes over; `5xx` errors now count as retryable for cooldown/failover.
- **YouTube premature blocking**: `enrichAndClassify` skips URL-only classification on `youtube.com/watch`, `youtu.be`, `/shorts/`, `/live` — the content script waits for real video metadata before `CLASSIFY`.
- **Space key eaten by host pages**: Focus Shield card + debate textarea stop key event propagation (`stopImmediatePropagation`) so YouTube etc. can't hijack typing.

### Added
- **JSON backup**: Dashboard → Settings → Export/Import Data. Exports settings, popup presets, custom topics, learned keywords, dream profile + cached campus images, and study logs/searches. **"Include API keys" is unchecked by default** — secrets are stripped from exports unless explicitly opted in.
- **Retroactive tab sweep**: starting a session queries every open tab, injects the content script where missing (`scripting` permission), and fires `EVAL_PAGE` so already-open distractions block immediately.
- **Universal input-box inspector**: on every site during a session, Enter-submit / form submit / Send-click inside `textarea`, `input[type=text|search]`, or `[contenteditable]` gets the submitted text classified against session topics (8+ chars, 60s dedupe, ignored while the shield is up).

## [0.0.7-alpha] — 2026-11-29

### Fixed
- **Blocking speed**: classification already fired on `webNavigation.onCommitted`; now ambiguous pages show an instant non-blocking "Verifying study topic…" veil after 400ms (lifts the millisecond `ALLOWED` returns), the initial content delay dropped 800ms→300ms, and the LLM judge has a hard **3.5s budget** before the offline topic matcher decides.
- **AI chat sites blocked before typing**: new-chat screens on `claude.ai`, `chatgpt.com`, `gemini.google.com`, `perplexity.ai`, etc. are never page-classified — prompts are still gated on submit, and existing conversation threads still evaluate.
- **Study Companion visibility**: shadow host now uses hardened `!important` fixed positioning so page CSS cannot hide it; the FAB mounts instantly on any active session.

### Changed
- **120-character pass removed**: the Focus Shield no longer grants a 5-minute pass for typed text. It is now an **AI gatekeeper debate** — "This helps my study" arguments are judged against the page title/URL/topics (nonsense like "hi hi hi" is rebutted), and "Emergency" claims get one challenged attempt that grants a **one-time 2-minute window** logged as `EMERGENCY_OVERRIDE`.
- **Offline = debate disabled**: with no reachable AI entry the pass buttons are disabled entirely, so text can never be gamed offline.
- **Companion intelligence**: the card now shows goal university + first target test/score, plus three AI-powered actions — **Explain** (core concept of the current page), **Quiz** (one A/B/C/D practice question), and **Progress** (verified minutes, streak, Pomodoro block status) — via the new `COMPANION_ACTION` message.

## [0.0.6-alpha] — 2026-11-29

### Fixed
- **Gemini 404 NOT_FOUND**: `gemini-3.1-flash` was not a valid text model ID. Catalog corrected — default is now `gemini-3.1-flash-lite`, and any Gemini `404`/not-found automatically retries `gemini-3.1-flash-lite` then `gemini-3.5-flash-lite`.
- **Study Companion decoupled from AI**: the widget now mounts the instant a session is active, even when every API key fails — the FAB no longer waits on `GET_COMPANION_STATE`.

### Added
- **Unified API key vault** (Dashboard → Settings): unlimited entries, each storing provider (Gemini / OpenAI / Claude / Ollama Local / Custom OpenAI-compatible) + API key or base URL + model ID, with per-entry status badge (`Active` / `Rate-Limited` / `Invalid / 404` / `Untested`), Test and Remove buttons.
- **Sequential failover**: classification tries vault entries top-to-bottom; a `429`/`404`/network/timeout marks that entry cooled-down (60s) and immediately falls through to the next — the check never blocks on one dead key.
- **Strict offline topic-keyword blocker**: during an active session with AI offline/unconfigured, the local matcher checks title + URL + query + snippet against session topics and custom keywords (lowercased, Arabic diacritics stripped, word-boundary for short Latin tokens). Match → `ALLOWED` (`offline-keyword`); no match on a non-allowlisted domain → `BLOCKED` (`offline-strict`) with the Focus Shield.
- **Custom allowed keywords** chip input in Settings for tuning the offline blocker.
- **Live companion preview** in Dashboard Settings: motto, dream photo cycling, daily stats/streak, and a working Study hint button.
- Provider selector gained an **Auto failover** option; vault order is authoritative when entries exist.

## [0.0.5-alpha] — 2026-11-29

### Added
- **Adaptive Pomodoro engine**: Block 1 = 25:00 verified study → break displayed as `05:00` but really 3:00 (5/3 time-warp) → repeating 20:00 study / 02:00 micro-break rhythm. Toggle between Adaptive and Standard 25/5 in Settings.
- **Multi-test dream goal board**: university admission templates (KFUPM Early / Regular-Tahsili / SAT tracks), per-test target score + exam date, custom tests, application deadline, and upcoming registration/exam dates.
- **"Lookup dates with AI"**: connected AI populates deadline and upcoming test dates for your university and tests.
- **Days-remaining countdowns**: nearest deadline/test shown as a pill in the Dashboard header and Study Companion card.
- **Local campus image cache**: dream-goal images are fetched from Wikimedia Commons (multi-query fallback), converted to data URLs, and stored in Dexie IndexedDB — instant offline, no broken external links.
- **"What's New" card** in the Dashboard for every release.
- **CHANGELOG.md** with per-version release notes embedded into GitHub Releases.

### Fixed
- **Language double-click bug**: EN ↔ AR now flips direction and every translated string in a single click across popup, dashboard, Focus Shield, companion, and landing page.
- **Liquid-glass slider tints removed**: segmented controls now use solid `--surface-2` track + `--accent` thumb with `--on-accent` text.
- **Multi-token theme switching**: Tactile Academic and Counselor Signal presets now switch every semantic token (bg, surfaces, accent, highlight, borders) across light and dark.
- Landing page logo now resolves (`docs/logo.svg` added).

## [0.0.4-alpha] — 2026-11-29

### Added
- New logo: open book with broken-circle pocket clock (navy/ochre, transparent).
- Hybrid design system: custom palettes + Material 3 Expressive geometry, Light/Dark/Auto + EN/AR controls.
- Real Arabic translations (`shared/i18n.ts`) across extension UI.
- Popup presets capped at 4, user-selectable in Settings.
- Provider sliding pill selector; full Gemini model catalog; multi-key rotation.
- "Suggest topics" from 14-day study history via AI.
- Always-allowed presets fixed: `nur.sa` removed, Desmos → SAT, Qiyas → `etec.gov.sa`.
- Dream Goal Profile v1: university/exam/score, Wikimedia Commons images, AI motivational lines.
- `docs/privacy.html` + `docs/terms.html` (also shipped inside the extension).
- Landing page EN/AR + Light/Dark toggles, anime.js demos, blocking-first copy.
- README: SVG architecture diagram, asset previews, "Download Extension (ZIP)".

### Fixed
- Dashboard black-screen path closed via React ErrorBoundary.
- Zero judging when no session is active (content, popup, verdicts, AI).
- Session end requires written reason ≥80 chars; quiet hours removed.

## [0.0.3-alpha] — 2026-11-28

### Added
- Tactile Academic & Editorial design system (Warm Paper / Deep Slate, Navy + Ochre).
- Bilingual test presets (SAT · SAAT · GAT · KFUPM Early · STEP · IELTS · TOEFL · Custom) with Arabic keyword rules.
- Inline custom-topic bar in popup; reasoned session end; silent 25/5 Pomodoro rewards.
- Study Companion widget (mascot, dream board, stats, AI hints).
- Multi-key Gemini rotation; `gemini-3.1-flash` default.
- Landing page redesign; README rewrite; repo description/topics.

## [2.0.0] — 2026-11

- Topic-driven blocking, engagement-gated timer, 4-provider AI (Gemini/OpenAI/Claude/Ollama), M3 Expressive UI, always-allowed presets, AI-chat prompt interception, YouTube metadata waiter.

## [1.0.0] — 2026-11

- Initial release: domain/keyword heuristics, Gemini + Ollama judging, basic audit log and analytics.
