# DESCRIPTION.MD — Complete user prompt history (StudySlicer)

Every feature/bugfix request the user has given, organized chronologically.
Purpose: carry full product intent across agent sessions. Paraphrased but
faithful; version numbers refer to the shipped `vX.Y.Z-alpha` releases.

---

## v0.0.5-alpha — Foundation & polish batch

User asked for a large multi-part release (details reconstructed from shipped
work):

- **Language double-click fix**: switching EN↔AR required two clicks; make
  `setUiLanguage` + `dir`/`lang` + state update atomically/synchronously.
- **M3 slider restyle**: solid tokens only (no glass tints), segmented
  controls with `--surface-2` track / `--accent` thumb; theme presets must
  switch every semantic token across light/dark for Tactile Academic and
  Counselor Signal themes.
- **Multi-test goal board**: templates (KFUPM Early / Regular-Tahsili / SAT),
  per-test target score + exam date, custom tests, application deadline,
  "Lookup dates with AI" button, days-remaining countdown pills.
- **Campus image cache**: fetch Wikimedia → blob → Dexie data URLs, multi-query
  fallback, instant offline rendering.
- **Adaptive Pomodoro**: 25:00 verified study → break displayed 05:00 ticking
  at 5/3 (3 real minutes) → repeating 20:00 study / 02:00 micro-break; standard
  25/5 toggle in Settings.
- **Changelog infrastructure**: `CHANGELOG.md` (0.0.5→1.0.0), release workflow
  extracting notes, What's New card, collapsible changelog on landing page.
- Repo hygiene: delete `logo.jpg`, add `docs/logo.svg` so landing logo renders.

## v0.0.6-alpha — Critical live-test blockers

User found three critical bugs blocking testing and offline use:

1. **Gemini 404 fix**: `gemini-3.1-flash` isn't a valid text model (image-only
   variant caused `404 NOT_FOUND`). Correct catalog: default
   `gemini-3.1-flash-lite`, plus `gemini-3.5-flash-lite`, `gemini-3.6-flash`,
   `gemini-3.8-flash`, `gemini-4-hydrogen`, `gemini-4-neon`. Auto-retry 404 →
   flash-lite models; optionally validate key via `GET /v1beta/models`.
2. **Unified API Key Vault**: replace per-provider key boxes with a list —
   each entry = provider (Gemini/OpenAI/Claude/Ollama/Custom) + key-or-URL +
   model dropdown/custom ID + status badge (Active/Rate-Limited/Invalid·404/
   Untested) + Test/Remove buttons. Sequential top-to-bottom failover on
   429/404/network/timeout with cooldown, no user-facing failure.
3. **Strict offline blocker**: when session active and AI offline/errors, run
   local topic matcher (title/URL/query/meta; lowercase + Arabic diacritic
   strip; EN+AR word-boundary match) against session topics + custom keywords.
   Match → `ALLOWED`/`offline-keyword`; no match on non-allowlisted domain →
   `BLOCKED`/`offline-strict` + Focus Shield. Custom allowed-keyword chips in
   Settings. **Never default to ALLOWED on ambiguous pages mid-session.**
4. **Companion decoupling**: mount the Shadow-DOM Study Companion immediately
   on active sessions regardless of AI success; live interactive preview in
   dashboard Settings (motto, dream photos, stats/streak, working hint).

## v0.0.7-alpha — Speed, real debate, AI-chat fix, visible companion

User feedback: "it actually worked way better but it was kind of slow… the
120 words bypass doesn't count words and doesn't AI review… 'hi hi hi'×120
granted a 5-min pass… study companion I don't see it anywhere… it's supposed
to use its intelligence."

1. **Instant blocking**: classify on `webNavigation.onCommitted` (<100ms for
   known off-topic); "Verifying study topic…" veil on ambiguous pages while
   LLM runs parallel (3.5s timeout); Tier-1 heuristics + verdict cache
   synchronously before network.
2. **AI chat new-chat rule**: base/new-chat screens of claude.ai, chatgpt.com,
   gemini.google.com, perplexity.ai, microsoft copilot must ALLOW immediately;
   evaluate only on prompt submit (Enter/click) or existing thread — study
   prompt stays open, off-topic → Focus Shield.
3. **Replace 120-char bypass with AI Gatekeeper Debate**: remove auto 5-min
   pass entirely. Case A "this helps my study": AI judges justification vs
   page+topics; nonsense → sharp rebuttal; genuine → session URL whitelist.
   Case B "genuine emergency": AI challenges ("use your phone instead") →
   only coherent specific reason grants ONE-TIME 2-min window logged as
   `EMERGENCY_OVERRIDE`, no repeats. Offline → pass buttons disabled.
4. **Visible intelligent companion**: `companionEnabled` defaults true with
   migration; hardened `!important` fixed positioning bottom-right; animated
   mascot badge on every allowed page; expandable card with dream photo,
   target test/score, days remaining, and 1-click smart actions: Explain/
   Summarize, Quick Practice Question (A-D quiz), Today's Progress.

## v0.0.8-alpha — Five live-test bugs

1. **Multi-key health check**: Gemini 503 + healthy OpenAI reported "AI
   offline". `probeProvider`/`refreshLlmStatus` must report `connected` when
   ANY vault entry succeeds, showing serving provider/model + fallback detail;
   never skip healthy keys after 429/503.
2. **JSON backup**: removing/reloading unpacked extension wipes storage.
   Export/import ALL data (settings, presets, topics, learnings, dream profile
   + images, logs); **"Include API keys" checkbox unchecked by default**.
3. **Retroactive tab sweep**: tabs open before session start were never
   judged. On `SET_FOCUS_MODE`: `tabs.query({})` + `scripting.executeScript`
   injection fallback + `EVAL_PAGE` on every tab (`scripting` permission).
4. **YouTube + universal input interception**: don't URL-classify YouTube
   watch pages before the real title loads (`ytd-watch-metadata h1`,
   `#title h1`, `document.title` change); universal delegated listeners on
   `textarea`/`input[type=text]`/`[contenteditable]` — Enter (no Shift),
   submit, Send-click → classify submitted text vs topics → Focus Shield if
   off-topic. Applies to AI sites AND every interactive web app.
5. **Space key in Focus Shield**: host pages (YouTube play/pause) ate Space.
   `stopPropagation` + `stopImmediatePropagation` on keydown/keyup/keypress
   for overlay card + debate textarea.

## v0.0.9-alpha — Post-release bug reports

User: "I am tired of just testing on my own, can't you automate the tests?"
Reported: Arabic-titled SAAT YouTube video still blocked; analytics only
logged a Google games search out of ~20 sites; companion gave no hints/pics;
privacy/terms pages error; 6.3MB backup questioned; Chrome console errors.

1. **Arabic keyword root cause**: JS `\b` never matches Arabic script → all
   Arabic keywords inside `\b(...)\b` scored zero → distraction hard-block
   before the LLM. Fix via `arBounded()` lookaround boundaries; verify
   `تأسيس رياضيات يلو تحصيلي 26` → ALLOWED, gaming → defer to judge.
2. **Offline matcher**: definite-article variants (`التحصيلي`↔`تحصيلي`) +
   alef/ya/taa-marbuta normalization.
3. **YouTube `deferToJudge`**: watch URLs always escalate to LLM/offline
   matcher, never heuristic hard-block.
4. **Analytics**: `closeSlice` attributes unticked tail (≤2 ticks) and persists
   BLOCKED visits — sub-30s visits were previously dropped.
5. **Companion JSON unwrap**: `{"study_hint":…}`/`{"motivation":…}` responses
   extracted to readable text; Commons fetch negative-cache 15min.
6. **Legal links**: `chrome.runtime.getURL('privacy.html'|'terms.html')`.

## Housekeeping requests

- "Commit all current changes, write PROJECT_STATE.md, push to GitHub."
- "Make AGENT.MD so any AI agent knows your context + DESCRIPTION.MD with ALL
  my prompts organized so context carries over." (this file + AGENT.MD)

---

## Standing user preferences (inferred)

- Ships every fix batch as a new `v0.0.x-alpha` — never reuse a version.
- Wants zero-error `npm run build` + clean `tsc --noEmit` before release.
- Wants automated verification (classifier harness etc.) to reduce manual QA.
- Communicates bugs conversationally with real examples (video titles,
  screenshots of console errors, file sizes) — take them literally.
- Cares about: blocking reliability offline AND online, no bypass loopholes,
  visible/proactive companion, complete audit trail, data safety (export).
