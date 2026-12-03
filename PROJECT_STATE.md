# StudySlicer — Project State

_Last updated: 2026-12-03 · Version `0.0.9` (alpha) · branch `master`_

Chrome Manifest V3 extension that blocks distractions during standardized-test
prep (SAT, SAAT/التحصيلي, GAT/قدرات, KFUPM Early, STEP, IELTS, TOEFL) using
local heuristics + a pluggable LLM judge, with an offline-first strict blocker,
an engagement-honest Pomodoro, and a study companion widget. Bilingual EN/AR.

- **Repo:** https://github.com/Anonyoumss/studyslicer (public)
- **Landing:** https://anonyoumss.github.io/studyslicer/ (`docs/`, GitHub Pages)
- **Stack:** React 19 · TypeScript · Vite 6 · `@crxjs/vite-plugin` (MV3) ·
  Dexie/IndexedDB (schema v2) · Framer Motion · lucide-react · Fontsource
  (IBM Plex Sans/Arabic, Fraunces, Amiri, IBM Plex Mono)

---

## 1. Architecture

```
src/
├── shared/                  # runs in BOTH service worker & content scripts
│   ├── types.ts             # Message union, Settings, StudySlice, CompanionState…
│   ├── settings.ts          # defaults + migrations for chrome.storage.local
│   ├── db.ts                # Dexie: slices, searches, verdictCache, learnings,
│   │                        #        dreamImages (v2)
│   ├── knowledge.ts         # KEYWORD_RULES (EN+AR), STRONG_ALLOW_PATTERNS,
│   │                        #        DISTRACTION_DOMAINS, isYouTubeWatchUrl,
│   │                        #        arBounded() Arabic-aware regex boundaries
│   ├── heuristics.ts        # Tier-1 instant classifier + offline topic matcher
│   ├── classifier.ts        # orchestrates heuristic → LLM → offline-strict
│   ├── llm.ts               # unified API-key vault, generateSmart failover,
│   │                        #        probeProvider health checks, catalogs
│   └── i18n.ts              # EN/AR string tables, setUiLanguage
├── background/
│   ├── index.ts             # SW: message router, session control, tab sweep,
│   │                        #        companion actions, export/import, debates
│   └── tracker.ts           # navigation tracking, slices, Pomodoro engine,
│                            #        activity gating, streaks
├── content/
│   ├── index.tsx            # mounts overlay + companion, EVAL_PAGE flow,
│   │                        #        YouTube title wait, AI-chat prompt gates,
│   │                        #        universal input inspector
│   ├── overlay.tsx/.css     # Focus Shield UI + AI Gatekeeper Debate
│   ├── companion.tsx/.css   # Shadow-DOM study companion widget
│   └── pageContext.ts       # title/query/snippet/YouTube-meta extraction
├── popup/                   # quick start/stop, live timer, presets
└── dashboard/               # full settings UI (vault, topics, backup, goals)
```

### Request flow
1. `webNavigation.onCommitted` / `onHistoryStateUpdated` → `trackNavigation`
   (tracker) + `EVAL_PAGE` → content script → `CLASSIFY`.
2. `classify()` (shared/classifier): Tier-1 heuristics (instant allow/block) →
   verdict cache → LLM judge via `generateSmart` (3.5s budget) → offline
   topic matcher (`offline-keyword` ALLOW / `offline-strict` BLOCK).
3. Verdict → `SHOW_BLOCK`/allow → overlay or companion; slices persisted by
   the 30s tracker tick + on navigation close.

### Key invariants
- **Never default-allow during a session** when AI is down: unmatched pages on
  non-allowlisted domains → `BLOCKED`/`offline-strict`.
- **Vault is authoritative**: `settings.apiEntries[]` (provider/key-or-URL/
  model/status) drives all AI calls; legacy single-provider fields synthesise
  entries so old installs keep working. Failover is sequential top-to-bottom
  with 60s cooldowns on 429/404/5xx/network/timeout.
- **No free passes**: the old 120-char bypass is gone. Debate (study
  justification) and one-time 2-min emergency window are AI-judged; buttons
  disabled when no AI is reachable.

---

## 2. Completed features (through v0.0.9-alpha)

- **AI key vault** — multi-provider entries (Gemini/OpenAI/Claude/Ollama/
  custom), per-entry model picker + status badge + Test/Remove, sequential
  failover, Gemini model catalog with auto-404-fallback to flash-lite models.
- **Offline blocker** — Arabic-diacritic-stripped topic matcher over
  title/URL/query/snippet; custom allowed-keyword chips; Arabic definite-
  article variants (`التحصيلي` ↔ `تحصيلي`) and alef/ya/taa folding.
- **Arabic keyword fix (v0.0.9)** — `arBounded()` rewrites `\b` to lookarounds
  covering Arabic ranges; JS `\b` never matched Arabic script before.
- **Speed** — classify on `onCommitted`; "Verifying study topic…" veil on
  ambiguous pages; Tier-1 + verdict cache before any network call.
- **Retroactive tab sweep** — session start queries all tabs, injects the
  content script via `chrome.scripting` where missing, fires `EVAL_PAGE`.
- **YouTube** — watch URLs skip URL-only early classify; waits for
  `ytd-watch-metadata` title/description; never heuristic-hard-blocked.
- **AI chat hosts** — new-chat screens (claude.ai, chatgpt.com, gemini,
  perplexity, copilot) never page-classified; prompts gated on submit only.
- **Universal input inspector** — Enter/submit/Send-click on any
  textarea/input/contenteditable during a session → text classified vs topics.
- **AI Gatekeeper Debate** — replaces char-counter bypass; study case →
  URL whitelist, emergency case → one-time 2-min window (`EMERGENCY_OVERRIDE`
  audit); offline → disabled.
- **Study Companion** — Shadow-DOM FAB on every allowed page during sessions;
  dream-university photo carousel (Wikimedia Commons → blob → Dexie data URLs,
  offline-capable), goal board, countdowns, motto, hints, Explain/Quiz/
  Progress smart actions; live preview in dashboard Settings.
- **Pomodoro** — adaptive 25:00 → 5-display/3-real break → 20:00/2:00 blocks;
  standard 25/5 toggle; warped remaining-time display.
- **Goal board** — test templates (KFUPM Early/Regular/SAT), per-test
  score+date, deadline, "Lookup dates with AI", days-remaining pills.
- **Analytics** — slices (domain/title/verdict/reason/category), searches,
  streaks, honest engagement gating (focused window + activity <45s +
  ALLOWED verdict); blocked & short visits now logged (v0.0.9).
- **Backup** — JSON export/import of settings, presets, topics, learnings,
  dream profile + images, slices/searches; "Include API keys" opt-in
  (unchecked by default; secrets stripped otherwise).
- **i18n** — full EN/AR UI, instant language switch, RTL.
- **Theming** — Tactile Academic + Counselor Signal presets, M3-style tokens,
  solid-token sliders.
- **Releases** — `release.yml` extracts the CHANGELOG section into GitHub
  Release notes; tags `v0.0.x-alpha`.

---

## 3. Known bugs / quirks

- **Post-reload console noise**: after reloading the unpacked extension,
  already-open tabs hold invalidated content scripts → "Extension context
  invalidated" + "Unsafe attempt to load chrome-extension://…" warnings on
  strict-CSP sites (YouTube). Transient; refresh the tab. The tab sweep
  re-injects on next session start.
- **`scripting` permission warning** on extension update — required for the
  tab sweep.
- **Backup size**: ~6MB typical, dominated by base64 campus images in
  `dreamImages`. No per-section export toggles yet.
- **Companion images**: if Commons fetch fails, negative-cached 15min; only
  user-uploaded `companionDreamImages` show until retry succeeds.
- **`overlay.tsx`/`companion.tsx` are large** — candidates for splitting.
- **No automated test suite** — classifier heuristics were verified via an
  ad-hoc esbuild+node harness (Arabic title → ALLOWED, gaming → defer), but
  nothing is committed as a regression test.

## 4. Next steps

1. **Smoke-test v0.0.9**: reload `dist/`, replay the Arabic SAAT video,
   check analytics rows for short visits, companion hint text, legal links.
2. **Add a real test script** (`scripts/` or vitest) covering
   `classifyHeuristic`/`matchOfflineTopics` EN+AR cases — cheap regression
   net for the regex-boundary class of bugs.
3. **Backup granularity**: per-section export checkboxes; optional image
   exclusion to shrink backups.
4. **Store submission prep**: privacy policy URL, icons, store listing copy.
5. **Possible 1.0 blockers**: permission-warning UX copy, first-run wizard,
   onboarding for vault setup.
