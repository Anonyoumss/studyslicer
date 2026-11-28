# Contributing to StudySlicer

Thanks for helping improve StudySlicer! Bug reports, feature requests and pull
requests are all welcome — please use
[GitHub Discussions](https://github.com/Anonyoumss/studyslicer/discussions)
for ideas and questions, and [Issues](https://github.com/Anonyoumss/studyslicer/issues)
for reproducible bugs.

## Development setup

```bash
git clone https://github.com/Anonyoumss/studyslicer.git
cd studyslicer
npm install
npm run dev        # Vite dev server with HMR for popup/dashboard/content
```

Load `dist/` (or the dev build) via `chrome://extensions` → Developer mode →
**Load unpacked**.

## Checks before opening a PR

```bash
npm run build      # runs tsc --noEmit + vite build — must be clean
```

- Keep the MV3 constraints in mind: the background is a service worker (no
  DOM, may sleep — persist state in `chrome.storage`/Dexie, schedule via
  `chrome.alarms`), and content-script UI must live in a Shadow DOM.
- Follow the existing message-passing pattern in `src/shared/types.ts`
  (`Message` union) instead of ad-hoc `sendMessage` shapes.
- New study-topic keywords belong in `src/shared/knowledge.ts`; AI provider
  calls belong in `src/shared/llm.ts`.
- UI must stay Material 3 Expressive: tonal `surface-container-*` surfaces,
  pill shapes, spring motion (no linear eases), Fontsource fonts only.

## Releasing

Maintainers cut releases by pushing a `v*` tag — the GitHub Actions workflow
builds `dist/`, zips it and publishes a Release automatically.
