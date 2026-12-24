---
name: verify
description: End-to-end verification checklist for userscripts changes (Node .nvmrc runtime, userscript builds, syntax checks, test lint, affected/full unit & DOM tests, release contract checks, and git diff hygiene). Run before reporting any edit ready.
---

# userscripts End-to-End Verification

Always run Node, `npm`, and `npx` commands on the `.nvmrc` runtime (`node 24.16.0`; npm refuses mismatched runtimes with `EBADDEVENGINES`).

## 1. Required Build & Syntax Check for Changed Source

Run the build matching the modified source path (never hand-edit generated `scripts/*.user.js` for feature work):

- `src/binance-orderbook-trade/**`: `npm run build:binance-orderbook-trade && npm run check:binance-orderbook-trade && npm run inspect:binance-orderbook-trade`
- `src/binance-trading-data/**`, `src/binance-coinmarketcap-data/**`, or `src/shared/**`: `npm run build:binance-userscripts && npm run check:binance-userscripts`
- `src/binance-strategy27-events/**`: `npm run build:binance-strategy27-events && npm run inspect:binance-strategy27-events`
- `src/binance-strategy29-bollinger/**`: `npm run build:binance-strategy29-bollinger && npm run check:binance-strategy29-bollinger && npm run inspect:binance-strategy29-bollinger`
- `src/binance-strategy31-volume-reversal/**`: `npm run build:binance-strategy31-volume-reversal && npm run check:binance-strategy31-volume-reversal`
- `src/m3u8-downloader/**`: `npm run build:m3u8-downloader && npm run check:m3u8-downloader`

Confirm bumped metadata versions in generated `scripts/*.user.js` match their editable sources and preserve `@updateURL` / `@downloadURL`.

## 2. Lint & Behavioral Tests

```bash
npm run lint:tests
npm run test:affected
```

Run `npm test` for shared utility or cross-script changes, `npm run lint:ui-copy` when touching `src/binance-orderbook-trade/index.user.js`, and `npm run test:ui` when Playwright browser flows are affected.

## 3. Diff & Live Safety Gate

```bash
git diff --check
```

- Never auto-confirm Binance dialogs beyond the explicitly approved exceptions in `AGENTS.md`.
- Never direct-push `main`; ship only through an authorized GitHub PR per `.agents/skills/userscript-release/SKILL.md`.
