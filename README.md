<div align="center">

<img src="public/logo.svg" alt="StudySlicer" width="96" />

# StudySlicer

**Boost your focus. Slice the distractions.**

A context-aware Chrome extension that blocks off-topic searches, videos, and AI chats
in real time while logging verified study hours — then makes you write a real reason
to stop.

Built for students preparing for standardized tests: **SAT, SAAT (التحصيلي), GAT (القدرات),
KFUPM Early, STEP, IELTS, TOEFL** — in English and Arabic.

[![Version](https://img.shields.io/badge/version-0.0.4--alpha-blue)](https://github.com/Anonyoumss/studyslicer/releases)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Manifest](https://img.shields.io/badge/manifest-V3-orange)](manifest.json)
[![Chrome](https://img.shields.io/badge/platform-Chrome%20%2F%20Brave%20(Linux)-yellow)](https://github.com/Anonyoumss/studyslicer)

[Website](https://anonyoumss.github.io/studyslicer/) · [Download Extension (ZIP)](https://github.com/Anonyoumss/studyslicer/releases/latest) · [Issues](https://github.com/Anonyoumss/studyslicer/issues)

</div>

---

## See it

| Popup | Focus Shield | Study Companion |
| --- | --- | --- |
| <img src="docs/assets/popup.svg" alt="StudySlicer popup preview" width="220" /> | <img src="docs/assets/shield.svg" alt="Focus Shield preview" width="320" /> | <img src="docs/assets/companion.svg" alt="Study companion preview" width="220" /> |

---

## Why StudySlicer

Domain blocklists are dumb. StudySlicer evaluates **content against your session topics**:

- A YouTube video titled *"Qudrat Quantitative shortcuts"* passes; *"late night vlog"* gets the Focus Shield.
- An Arabic lecture on **النحو** counts as study while a **GAT verbal** session is active.
- An off-topic prompt sent to Gemini/ChatGPT/Claude is intercepted **on submit** and blocked.
- Time only accrues while the window is focused **and** you actually interacted within 45 s — or a study video is playing. No open-tab inflation.
- When no session is active, StudySlicer does **zero judging**: no classification, no AI calls, no verdicts.

Every 25 minutes of verified study opens a **silent 5-minute reward window** — no popups, no sounds.

## Features

| Feature | Detail |
| --- | --- |
| Distraction blocking | Real-time verdicts on searches, pages, videos, and AI chat prompts |
| Test presets | Up to 4 popup buttons chosen in Settings: SAT · SAAT · GAT · KFUPM Early · STEP · IELTS · TOEFL · Custom |
| Bilingual | Full EN/AR UI with RTL, Arabic keyword rules, LTR-isolated numbers |
| AI judge | Gemini (multi-key rotation) · Ollama/Llama (local) · OpenAI · Claude — sliding provider selector |
| Always-allowed presets | Khan Academy, Desmos (SAT), ETEC/Qiyas portal, Pomodoro timers, Dictionary & translators |
| Dream goal board | Target university + exam + score; auto-curated Wikimedia Commons images, AI motivational lines |
| Focus Shield | Shadow-DOM overlay, 120-char typed-sentence pass → 5 min |
| Honest sessions | No auto-unlock, no quiet hours; ending early requires an 80+ char written reason |
| Engagement timer | Focus + activity gated; honest seconds only |
| 25/5 Pomodoro | Silent reward windows, badge-only visibility |
| Study companion | Optional corner mascot: streak, progress, dream board, AI hints |
| Audit log | Every search, prompt and slice with verdict, reason, duration |
| Themes | Tactile Academic / Counselor Signal surfaces × Navy/Ochre/Teal/Amber/custom accent × Light/Dark/Auto |
| Privacy | MIT, local-first: IndexedDB + chrome.storage.local, no telemetry, no servers |

## Install (Linux — Chrome / Brave)

1. Download the extension ZIP from **[Releases → Download Extension (ZIP)](https://github.com/Anonyoumss/studyslicer/releases/latest)** and unzip.
2. Open `chrome://extensions` (or `brave://extensions`), enable **Developer mode**, click **Load unpacked**, select the unzipped `dist/` folder.
3. Open the dashboard from the popup → **Settings** → pick an AI provider.
4. Start a session from the popup.

### AI provider setup

| Provider | What you need |
| --- | --- |
| **Ollama (recommended for privacy)** | `OLLAMA_ORIGINS="chrome-extension://*" ollama serve`, then pull a model (`ollama pull llama3.2`) |
| **Google Gemini** | Free key at [Google AI Studio](https://aistudio.google.com/apikey). Add multiple keys as chips for automatic rotation on rate limits. Default model `gemini-3.1-flash`. |
| **OpenAI / Anthropic** | Your API key + model choice. |

No provider configured? Tier-1 heuristics + the learned keyword cache still work.

## Architecture

<a id="architecture"></a>

<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 420" width="100%" role="img" aria-label="StudySlicer architecture diagram">
  <defs>
    <marker id="arr" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
      <path d="M0,0 L8,4 L0,8 z" fill="#B8823F"/>
    </marker>
  </defs>
  <style>
    .box { fill: #FFFFFF; stroke: #DEDACD; rx: 14; }
    .dark { fill: #14151A; }
    .t { font: 600 13px "IBM Plex Sans", sans-serif; fill: #14171F; }
    .s { font: 11px "IBM Plex Sans", sans-serif; fill: #6B6A62; }
    .ln { stroke: #B8823F; stroke-width: 1.6; fill: none; }
    a text { cursor: pointer; }
    a:hover .box { stroke: #B8823F; }
    a:hover text { fill: #1C2B4A; }
  </style>

  <!-- Row 1: surfaces -->
  <a href="#installation"><rect class="box" x="30" y="40" width="200" height="70" rx="14"/>
    <text class="t" x="50" y="68">Popup</text><text class="s" x="50" y="88">380×580 · presets, timer, verdicts</text></a>
  <a href="#architecture"><rect class="box" x="380" y="40" width="200" height="70" rx="14"/>
    <text class="t" x="400" y="68">Content script</text><text class="s" x="400" y="88">context gather · Shield · companion</text></a>
  <a href="#architecture"><rect class="box" x="730" y="40" width="200" height="70" rx="14"/>
    <text class="t" x="750" y="68">Dashboard</text><text class="s" x="750" y="88">log · analytics · settings</text></a>

  <!-- Row 2: background -->
  <rect class="box dark" x="270" y="190" width="420" height="90" rx="16"/>
  <text class="t" x="300" y="222" fill="#F6F5F1">Background service worker</text>
  <text class="s" x="300" y="242" fill="#9A988D">navigation tracking · 30s slices · idle gating · pomodoro · messages</text>

  <!-- Row 3: shared pipeline -->
  <a href="#architecture"><rect class="box" x="120" y="330" width="180" height="64" rx="12"/>
    <text class="t" x="140" y="356">Classifier</text><text class="s" x="140" y="374">cache → heuristics → LLM → fallback</text></a>
  <a href="#ai-providers"><rect class="box" x="390" y="330" width="180" height="64" rx="12"/>
    <text class="t" x="410" y="356">AI providers</text><text class="s" x="410" y="374">Gemini · Ollama · OpenAI · Claude</text></a>
  <a href="#privacy"><rect class="box" x="660" y="330" width="180" height="64" rx="12"/>
    <text class="t" x="680" y="356">Local storage</text><text class="s" x="680" y="374">IndexedDB · chrome.storage.local</text></a>

  <!-- arrows -->
  <path class="ln" d="M130 110 L330 190" marker-end="url(#arr)"/>
  <path class="ln" d="M480 110 L480 190" marker-end="url(#arr)"/>
  <path class="ln" d="M830 110 L630 190" marker-end="url(#arr)"/>
  <path class="ln" d="M480 280 L210 330" marker-end="url(#arr)"/>
  <path class="ln" d="M480 280 L480 330" marker-end="url(#arr)"/>
  <path class="ln" d="M480 280 L750 330" marker-end="url(#arr)"/>
</svg>

<details>
<summary><strong>File map</strong></summary>

```
src/
├── background/      service worker: navigation tracking, 30s time slices,
│                    idle/focus gating, 25/5 pomodoro, messages
├── content/         content script: page-context gathering, YouTube metadata
│                    waiter, AI-chat prompt interception, scan badge,
│                    Focus Shield overlay, study companion (Shadow DOM)
├── popup/           popup: up to 4 test presets, timer ring, AI pill, stats
├── dashboard/       full-page audit log, analytics, settings (ErrorBoundary)
├── shared/
│   ├── classifier.ts   verdict pipeline: cache → heuristics → LLM → fallback
│   ├── llm.ts          multi-provider clients + model catalogues + key rotation
│   ├── knowledge.ts    bilingual keyword rules, presets, judge prompt
│   ├── heuristics.ts   Tier-1 instant classifier
│   ├── i18n.ts         EN/AR UI string dictionary
│   ├── db.ts           Dexie/IndexedDB schema
│   └── theme.ts        Tactile Academic / Counselor Signal CSS tokens
└── styles/          shared design-system CSS
```

</details>

Classification pipeline: `temp-pass → 24h verdict cache → Tier-1 heuristics →
session-aware zero-grace rules → LLM judge → offline keyword fallback`.
When no session is active the pipeline is skipped entirely.

## Development

```bash
npm install
npm run dev      # CRXJS dev server with HMR
npm run build    # tsc + vite → dist/
npm run zip      # studyslicer.zip from dist/
```

Load `dist/` via **Load unpacked** while developing.

## Releasing

Push a tag — GitHub Actions builds `dist/`, zips it, and publishes a GitHub Release:

```bash
git tag v0.0.4-alpha && git push origin v0.0.4-alpha
```

Then grab the asset from the release page — labeled **Download Extension (ZIP)**.

## Legal

- [Privacy Policy](docs/privacy.html) — local-first, no telemetry, no servers.
- [Terms of Service](docs/terms.html) — MIT license terms.
- The same pages ship inside the extension (`Dashboard → Settings` footer).

## Contributing

Issues, feature requests and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Good first areas: more test presets, additional AI-chat hosts, companion animations.

## License

[MIT](LICENSE) © Anonyoumss
