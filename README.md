<p align="center">
  <img src="public/logo.svg" width="96" alt="StudySlicer logo" />
</p>

<h1 align="center">StudySlicer</h1>

<p align="center">
  <b>AI focus sessions for SAT &amp; GAT prep</b> — context-aware distraction
  blocking, honest engagement timing, and a total study audit trail.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <a href="https://github.com/Anonyoumss/studyslicer/releases"><img src="https://img.shields.io/github/v/release/Anonyoumss/studyslicer" alt="Latest release" /></a>
  <img src="https://img.shields.io/badge/manifest-V3-6750A4" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/platform-Linux%20Chrome%20%2F%20Brave-4285F4" alt="Linux Chrome / Brave" />
</p>

<p align="center">
  <a href="https://anonyoumss.github.io/studyslicer/">🌐 Landing page</a> ·
  <a href="https://github.com/Anonyoumss/studyslicer/discussions">💬 Discussions</a> ·
  <a href="CONTRIBUTING.md">🤝 Contributing</a>
</p>

---

## ✨ Features

| | |
|---|---|
| 🎯 **Topic-driven blocking** | Every page, search, video and AI-chat prompt is judged against your *active session topics* — SAT, GAT (Qudrat), or any custom list. Not a dumb blocklist. |
| 🧠 **Multi-provider AI** | Google Gemini, OpenAI, Anthropic Claude, or local Ollama — with latest-model dropdowns and custom model IDs. Auto mode falls through providers in order. |
| 🛡️ **Focus Shield** | Full-screen Material 3 overlay on blocked pages: AI reason, study streak, "Back to Study", and a 120-char typed accountability unlock for a 5-minute pass. |
| ⏱️ **Honest timer** | Seconds only count when the window is focused, the tab verdict is ALLOWED, and you had real input/scroll/playback within the last 45 s. |
| 📊 **Total audit** | Chronological log of every search & slice, per-category analytics, block rates, streaks — all in IndexedDB via Dexie. |
| 🌙 **Offline resilient** | LLM verdicts teach a local keyword cache; custom topics auto-expand into study phrases while online so blocking survives rate limits and dead zones. |
| 🎨 **M3 Expressive** | Dynamic HCT tonal palettes from any accent color, dark/light themes, spring-physics motion, bundled variable fonts — zero CDN, zero trackers. |

## 🚀 Quick start

```bash
git clone https://github.com/Anonyoumss/studyslicer.git
cd studyslicer
npm install
npm run build      # → dist/
```

Then `chrome://extensions` (or `brave://extensions`) → **Developer mode** →
**Load unpacked** → select `dist/`.

Click the toolbar icon → pick **SAT**, **GAT**, **SAT + GAT**, or **Custom**.
Sessions lock on — ending one requires a hold-to-confirm in the dashboard.

### AI setup (optional — heuristics work with zero config)

- **Gemini:** Dashboard → Settings → paste an API key from
  [aistudio.google.com](https://aistudio.google.com/apikey).
- **OpenAI / Claude:** same panel, respective keys.
- **Ollama (local):**
  ```bash
  OLLAMA_ORIGINS="chrome-extension://*" ollama serve
  ```

## 🏗️ Architecture

```
src/
├── background/    MV3 service worker — navigation hooks, engagement-gated
│                  slicer, message router, liveSummary for instant popups
├── content/       Content script — page/chat context, YouTube metadata
│                  waiter, AI-chatbot prompt interception, Shadow-DOM Focus Shield
├── popup/         380×580 popup — session presets, live timer ring, AI status
├── dashboard/     Activity log, analytics, settings (providers, topics,
│                  always-allowed presets, theme & accent)
├── shared/        Types, Dexie schema, heuristics, 4-provider LLM clients,
│                  classifier pipeline, M3 theme engine
└── docs/          Landing page (GitHub Pages)
```

**Blocking pipeline:** temp-pass → 24 h verdict cache → preset/user allowlist →
Tier-1 heuristics → zero-grace social rule → LLM judge (session topics) →
offline fallback. Every stage is cached and every verdict is logged.

## 🗺️ Roadmap

- [ ] Transcript-level YouTube analysis
- [ ] Pomodoro presets inside sessions
- [x] Multi-provider AI (Gemini / OpenAI / Claude / Ollama)
- [x] Custom study sessions with topic chips
- [x] Chrome Web Store publishing (optional CI job included)

## 🤝 Community

- 💬 **Questions & ideas** → [Discussions](https://github.com/Anonyoumss/studyslicer/discussions)
- 🐛 **Bugs** → [Issues](https://github.com/Anonyoumss/studyslicer/issues)
- 🛠️ **Contributing** → see [CONTRIBUTING.md](CONTRIBUTING.md)

## 📄 License

[MIT](LICENSE) © 2026 StudySlicer contributors.
