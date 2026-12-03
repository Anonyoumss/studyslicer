# AGENT.MD — StudySlicer context for AI agents

Read this first. It captures everything a new agent needs to work on this repo
without re-discovering it. Companion doc: `DESCRIPTION.MD` (chronological log of
all user feature/bugfix prompts) and `PROJECT_STATE.md` (architecture detail).

## What this is

**StudySlicer** — Chrome Manifest V3 extension (React 19 + TS + Vite 6 +
`@crxjs/vite-plugin`) that blocks distractions during standardized-test prep
(SAT, SAAT/التحصيلي, GAT/قدرات, KFUPM Early, STEP, IELTS, TOEFL). Local-first:
heuristics + optional cloud LLM judge, strict offline blocking, honest Pomodoro
timing, study companion widget, full EN/AR UI.

- Repo: https://github.com/Anonyoumss/studyslicer · branch `master`
- Versioning: strictly `0.0.x` in BOTH `package.json` and `manifest.json`
  (and `APP_VERSION` in `src/dashboard/App.tsx`, `whatsNew` in `i18n.ts`).
- Releases: commit as `Anonyoumss <198443728+Anonyoumss@users.noreply.github.com>`,
  tag `v0.0.x-alpha`, push tag → `release.yml` builds `studyslicer-v0.0.x-alpha.zip`
  and extracts the matching `CHANGELOG.md` section into release notes.
- Docs to update every release: `CHANGELOG.md`, `BUILD_REPORT.md`,
  `PROJECT_STATE.md` (when architecture/features change).

## Commands

```bash
npm install
npm run dev      # crxjs dev build → load dist/ unpacked
npm run build    # production build → dist/
npx tsc --noEmit # typecheck (must be clean)
```

Verify: `npm run build` zero errors + `npx tsc --noEmit` clean before shipping.

## Architecture map (see PROJECT_STATE.md for detail)

- `src/shared/` — code shared by service worker & content scripts:
  `types.ts` (Message union), `settings.ts` (defaults+migrations), `db.ts`
  (Dexie v2: slices/searches/verdictCache/learnings/dreamImages),
  `knowledge.ts` (keyword regexes, domain lists), `heuristics.ts` (Tier-1 +
  offline matcher), `classifier.ts` (heuristic→LLM→offline-strict pipeline),
  `llm.ts` (API key vault + failover), `i18n.ts` (EN/AR).
- `src/background/index.ts` — SW message router, tab sweep, companion
  actions, JSON export/import, debate/emergency verdicts.
- `src/background/tracker.ts` — navigation tracking, study slices, Pomodoro
  engine, streaks, activity gating.
- `src/content/` — `index.tsx` (mount/eval flow), `overlay.tsx` (Focus Shield +
  AI debate), `companion.tsx` (Shadow-DOM widget), `pageContext.ts`.
- `src/popup/`, `src/dashboard/` — quick controls / full settings UI.

## Hard invariants — do not regress

1. **Offline-strict**: during an active session, if AI is down/unconfigured,
   unmatched pages on non-allowlisted domains MUST return `BLOCKED`
   (`offline-strict`). Never default-allow ambiguous pages mid-session.
2. **Vault failover**: `settings.apiEntries[]` is authoritative; try entries
   top-to-bottom, cooldown 60s on 429/404/5xx/network/timeout. Legacy
   single-provider fields synthesise entries for old installs.
3. **No char-count bypass**: passes require AI debate (study justification →
   session URL whitelist, or emergency → one-time 2-min `EMERGENCY_OVERRIDE`).
   Buttons disabled when AI unreachable.
4. **Arabic regex**: NEVER use `\b` around Arabic terms — JS `\b` treats Arabic
   as non-word. Use `arBounded()` in `knowledge.ts` or lookarounds covering
   `\u0600-\u06FF` etc. `normalizeSearchText` folds diacritics + alef/ya/taa.
5. **YouTube watch URLs** always defer to the judge (`deferToJudge`) — never
   heuristic-hard-block; content script waits for real video title first.
6. **Secrets**: API keys live only in `chrome.storage.local`/vault; JSON
   export strips them unless user opts in.
7. i18n: every user-facing string goes through `t()` with both `en` and `ar`.

## User workflow expectations

- User tests the unpacked `dist/` build manually in Chrome and reports bugs
  conversationally; each fix batch ships as a new `v0.0.x-alpha` release.
- They want fixes verified (`npm run build` + `tsc --noEmit`), committed under
  the Anonyoumss identity, tagged, pushed, and `CHANGELOG.md`/`BUILD_REPORT.md`
  updated. They have asked for automated verification where possible — prefer
  adding runnable checks (e.g. esbuild+node harness for shared modules) over
  asking them to re-test manually.
- They dislike re-explaining context — keep `AGENT.MD`, `DESCRIPTION.MD`,
  `PROJECT_STATE.md`, `CHANGELOG.md`, `BUILD_REPORT.md` current.

## Known quirks

- `manifest.json` gets auto-reformatted on build (permissions array) — check
  diffs carefully, only intended changes should remain.
- Post-extension-reload, stale content scripts in open tabs cause "Extension
  context invalidated" / "Unsafe attempt to load chrome-extension://" console
  noise — transient, not a bug.
- `public/privacy.html`/`terms.html` land at dist root; link via
  `chrome.runtime.getURL()`, never relative paths from dashboard.
- Backup JSON is ~6MB mostly due to base64 `dreamImages`.
- No test suite yet — classifier verified via ad-hoc esbuild+node harness.
