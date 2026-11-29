# Changelog

All notable changes to StudySlicer. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions are `0.x` while in alpha.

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
