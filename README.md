<div align="center">

<img src="public/logo.svg" alt="StudySlicer" width="96" />

# StudySlicer

**Boost your focus. Slice the distractions.**

A context-aware Chrome extension that judges every page, search, video and AI chat
against your active study topics — then logs the honest time you actually spend studying.
Built for students preparing for standardized tests: **SAT, SAAT (التحصيلي), GAT (القدرات/Qiyas),
KFUPM Early Admission, STEP, IELTS, TOEFL** — in English and Arabic.

[![Version](https://img.shields.io/badge/version-0.0.3--alpha-blue)](https://github.com/Anonyoumss/studyslicer/releases)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Manifest](https://img.shields.io/badge/manifest-V3-orange)](manifest.json)
[![Chrome](https://img.shields.io/badge/platform-Chrome%20%2F%20Brave%20(Linux)-yellow)](https://github.com/Anonyoumss/studyslicer)

[Website](https://anonyoumss.github.io/studyslicer/) · [Releases](https://github.com/Anonyoumss/studyslicer/releases) · [Discussions](https://github.com/Anonyoumss/studyslicer/discussions) · [Issues](https://github.com/Anonyoumss/studyslicer/issues)

</div>

---

## Why StudySlicer

Domain blocklists are dumb. StudySlicer evaluates **content against your session topics**:

- A YouTube video titled *"Qudrat Quantitative shortcuts"* passes; *"late night vlog"* gets the Focus Shield.
- An Arabic lecture on **النحو** counts as study while a **GAT verbal** session is active.
- An off-topic prompt sent to Gemini/ChatGPT/Claude is intercepted **on submit** and blocked.
- Time only accrues while the window is focused **and** you actually interacted within 45 s — or a study video is playing. No open-tab inflation.

Every 25 minutes of verified study opens a **silent 5-minute reward window** — no popups, no sounds.

## Features

| Feature | Detail |
| --- | --- |
| Test presets | SAT · SAAT · GAT · KFUPM Early · STEP · IELTS · TOEFL · Custom topics |
| Bilingual | Arabic & English keyword rules, RTL UI option, Arabic-safe typography |
| AI judge | Gemini (multi-key rotation) · Ollama/Llama (local, private) · OpenAI · Anthropic |
| Offline fallback | LLM-expanded keyword cache in IndexedDB keeps verdicts working offline |
| Focus Shield | Shadow-DOM overlay, 120-char typed-sentence override → 5-min pass |
| Engagement timer | Focus + activity gated; honest seconds only |
| 25/5 Pomodoro | Silent reward windows, badge-only visibility |
| Study companion | Optional corner mascot: streak, progress, dream-goal board, AI hints |
| Reasoned session end | Sessions lock; ending requires a reason + optional quiet hours |
| Audit log | Every search, prompt and slice with verdict, reason, duration |
| Design | Tactile Academic & Editorial design system, IBM Plex / Fraunces / Amiri / Plex Mono |

## Install (Linux — Chrome / Brave)

1. Download `studyslicer-vX.Y.Z.zip` from [Releases](https://github.com/Anonyoumss/studyslicer/releases) and unzip.
2. Open `chrome://extensions` (or `brave://extensions`), enable **Developer mode**, click **Load unpacked**, select the unzipped `dist/` folder.
3. Open the dashboard from the popup → **Settings** → pick an AI provider.
4. Start a session from the popup.

### AI provider setup

| Provider | What you need |
| --- | --- |
| **Ollama (recommended for privacy)** | `OLLAMA_ORIGINS="chrome-extension://*" ollama serve`, then pull a model (`ollama pull llama3.2`) |
| **Google Gemini** | Free key at [Google AI Studio](https://aistudio.google.com/apikey). Add multiple keys for automatic rotation on rate limits. Default model `gemini-3.1-flash`. |
| **OpenAI / Anthropic** | Your API key + model choice. |

No provider configured? Tier-1 heuristics + the learned keyword cache still work.

## Architecture

```
src/
├── background/      service worker: navigation tracking, 30s time slices,
│                    idle/focus gating, 25/5 pomodoro, quiet hours, messages
├── content/         content script: page-context gathering, YouTube metadata
│                    waiter, AI-chat prompt interception, scan badge,
│                    Focus Shield overlay, study companion (Shadow DOM)
├── popup/           380×580 popup: test presets, timer ring, AI pill, stats
├── dashboard/       full-page audit log, analytics, settings
├── shared/
│   ├── classifier.ts   verdict pipeline: reward → temp-pass → cache →
│   │                   heuristics → zero-grace social → LLM → fallback
│   ├── llm.ts          multi-provider clients + model catalogues + key rotation
│   ├── knowledge.ts    bilingual keyword rules, presets, judge prompt
│   ├── heuristics.ts   Tier-1 instant classifier
│   ├── db.ts           Dexie/IndexedDB schema
│   └── theme.ts        Tactile Academic & Editorial CSS tokens
└── styles/          shared design-system CSS
```

Classification pipeline: `temp-pass → 24h verdict cache → Tier-1 heuristics →
session-aware zero-grace rules → LLM judge → offline keyword fallback`.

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
git tag v0.0.3-alpha && git push origin v0.0.3-alpha
```

## Contributing

Issues, feature requests and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Good first areas: more test presets, additional AI-chat hosts, companion animations.

## License

[MIT](LICENSE) © Anonyoumss
