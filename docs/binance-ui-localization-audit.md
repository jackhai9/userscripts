# Binance UI Localization Audit

Re-audited on 2026-12-05 against source, the real status localizer, and the six
generated Binance userscripts; the first audit was on 2026-10-08. This is not a
live-page proof that every provider error is translated.

| Script | Finding and current scope |
| --- | --- |
| Orderbook | Status messages are authored in Chinese and translated by `localizeKnownUiStatus` (exact table, regex rules, and `LOCALIZED_STATUS_PATTERNS` with `STATUS_TERMS_EN` for interpolated labels). 137 message sites fell through as Chinese on English routes, including the ladder quantity messages (insufficient balance, openable quantity 0), the Maker price-move check, the single-order failure fallback and its tooltip, symbol/mode-change stops, cancellation and chart-orders failures, and USDT rebalance validation. All now translate; `status-localization-coverage.test.js` enforces this. |
| Strategy 27 | Paired through `createStrategy27Translator(locale)(zhCN, en)`; no gap found. Diagnostic identifiers and provider errors intentionally remain unchanged. |
| Strategy 29 | Paired summary/status/signal labels; no gap found. Provider diagnostics intentionally remain unchanged. |
| Strategy 31 | Paired status copy; no gap found. |
| Trading data | Fully bilingual since 1.2.0 (locale conditionals and `ui-copy.js`); no gap found. Console logs remain Chinese. |
| CoinMarketCap data | Fully bilingual since 0.2.0 (`{ zh, en }` readings and `ui-copy.js`); no gap found. The upstream resource language stays Chinese by contract. |

Binance-owned page text recognized only in Chinese has a language-neutral primary
path, so English pages keep working: the reduce-only conflict uses error code
`90802022` before its Chinese toast fallback, openable/closable quantities use
only the `max-buy-amount`/`max-sell-amount` `data-testid`s, and the trade inputs use their `id`
before Chinese `aria-label`/`placeholder` selectors.

Japanese and Korean were evaluated on 2026-12-05. Binance's futures page lists
`ja` but redirected `/ja/futures/BTCUSDT` to the `/ja` home page for the user's
logged-in account on a Japanese network, and it offers no Korean locale, so the
UI contract remains `zh-CN` plus English (other Binance languages render English).

## Why the omission escaped

The paired-copy test only walks entries that already exist in `PANEL_COPY`.
`formatLocalizedText` also intentionally accepts raw diagnostic strings. New
automatic status strings therefore bypassed the dictionary without failing its
completeness test. Some browser tests even asserted English output on the default
Chinese fixture route.

The 2026-12-05 gaps had a second route: thrown errors and fallback messages are
authored in Chinese and only translated when `localizeKnownUiStatus` recognizes
them. An unrecognized message passes through unchanged, and `lint:ui-copy` only
sees literals written directly at the status setters, so messages created far
from the setter (for example in `core/ladder-plan.js`) rendered as Chinese on
English routes without failing any check.

## Prevention and limits

- Author script-owned UI as `localizedText(zhCN, en)` or a paired copy entry.
  Keep the object until rendering; do not save a language-specific rendered
  string as the persistent status.
- `test/unit/binance-orderbook-trade/status-localization-coverage.test.js` collects every
  Chinese message that can reach an orderbook status (errors, message factories,
  status setters, result and fallback messages) and requires the real
  `localizeKnownUiStatus` to render it in English. Add a table entry or pattern
  with any new message.
- CI runs `lint:ui-copy`. The rule checks text and title at the two orderbook
  status setters, including direct templates, concatenations, conditional
  branches, and raw words inside `combineLocalizedText`. It permits numeric
  counters, punctuation, paired formatter results, and diagnostic variables.
- The rule does not follow aliases, variables, or arbitrary function returns,
  and does not cover other scripts' DOM, ARIA, or prompt sinks. Review remains
  necessary; do not describe this gate as a repository-wide no-untranslated-text
  guarantee.
- New UI scenarios must assert actual Chinese and English output, not just a
  nonempty value. Stateful messages also need a SPA language-switch scenario
  that proves counts, pending operations, retained diagnostics, and completed
  results survive without repeating an action.
- Keep external provider messages, native exceptions, error codes, and protocol
  identifiers copyable. Translate script-owned explanatory text around them;
  do not rewrite arbitrary diagnostics or change financial error handling.

Regression evidence lives in `status-localization-coverage.test.js`, `automatic-account-rebalance.pw.js`,
`binance-strategy31-volume-reversal-locale.test.js`, and
`ui-localization-policy.test.js`.
