---
name: userscript-release
description: Prepare userscript commits and releases with validation scoped to the requested stage.
---

# userscript-release

Use this skill when the user asks to release, publish, ship, commit, push, or merge a
userscript change. It is a release workflow, not standing permission to mutate a
remote repository, Tampermonkey, a browser page, or a trading account.

## Workflow

1. Read the repository `AGENTS.md`, inspect `git status --short --branch`, and identify
   the changed source files and generated artifacts. Do not include unrelated user
   changes.
2. Read the relevant sections of the manual for the affected workflow:
   - orderbook source, architecture, or build: `docs/binance-orderbook-trade-development.md`;
   - orderbook browser, Tampermonkey, CDP, or live validation: `docs/binance-orderbook-trade-ui-automation.md`;
   - Strategy 27 annotations: `docs/binance-strategy27-events-development.md`;
   - Strategy 29 Bollinger signals: `docs/binance-strategy29-bollinger-development.md`;
   - Brooks or m3u8 export behavior: `docs/brooks-media-sync-workflow.md`;
   - trading-data, CoinMarketCap-data, auto-refresh, or cross-script lifecycle:
     `docs/userscript-validation.md`.
3. Apply the source/build/version mapping below. Behavior changes bump the source
   metadata before the build; documentation-only changes do not require a bump.

| Changed path | Version source | Required build |
| --- | --- | --- |
| `src/binance-orderbook-trade/**` | `src/binance-orderbook-trade/index.user.js` | `npm run build:binance-orderbook-trade` |
| `src/binance-trading-data/**`, `src/binance-coinmarketcap-data/**`, or `src/shared/**` | the metadata header of every affected generated artifact | `npm run build:binance-userscripts` (or the affected single-script build) |
| `src/binance-strategy27-events/**` | `src/binance-strategy27-events/index.user.js` | `npm run build:binance-strategy27-events` |
| `src/binance-strategy29-bollinger/**` | `src/binance-strategy29-bollinger/index.user.js` | `npm run build:binance-strategy29-bollinger` |
| `src/binance-strategy31-volume-reversal/**` | `src/binance-strategy31-volume-reversal/index.user.js` | `npm run build:binance-strategy31-volume-reversal` |
| `src/m3u8-downloader/**` | `src/m3u8-downloader/index.user.js` | `npm run build:m3u8-downloader` |
| An unmigrated `scripts/*.user.js` | that userscript file | no build; bump its header directly |

Never hand-edit a generated artifact for feature work. Keep generated output
readable, non-compressed, non-obfuscated, and preserve its `@updateURL` and
`@downloadURL`.

4. During implementation or commit/push preparation, run checks for the affected
   contracts:
   - orderbook: `npm run test:binance-orderbook-trade`,
     `npm run check:binance-orderbook-trade`;
   - trading-data and CoinMarketCap-data:
     `node --test test/unit/binance-data-panel-*.test.js`,
     `npm run check:binance-userscripts`;
   - Strategy 27: `npm run test:binance-strategy27-events`;
   - Strategy 29: `npm run test:binance-strategy29-bollinger`;
   - m3u8: `node --test test/unit/m3u8-downloader-course-export.test.js`,
     `npm run check:m3u8-downloader`;
   - unmigrated scripts: `node --check <file>`.
   Include affected consumers' unit, DOM, and integration checks for shared code
   or cross-script contract changes. Run `git diff --check` on changed files.
   Before publishing, require one passing full `npm test` suite and all affected
   build/check results for the release inputs. Reuse documented passing local
   results from this task only when relevant source, artifacts, tests, dependencies,
   configuration, and runtime are unchanged. Repeat affected checks after relevant
   edits, failures, or unresolved concerns. This reuse does not replace fresh
   remote PR head, required-check, and mergeability reads before merging.
5. Inspect the generated metadata and confirm that the generated `@version` matches
   the source. Verify that `README.md` still points to the generated install entry.
6. Perform only Git actions explicitly authorized in the current conversation for
   the same action, target, and scope. Commit/push authorization does not authorize
   a later merge or deployment. For an authorized remote release, use the GitHub
   PR workflow:
   - push the feature branch;
   - create a PR with `gh pr create`;
   - wait for required checks or report which checks are unavailable;
   - merge with `gh pr merge` when authorized and required checks pass;
   - never locally merge into `main` and direct-push `main`.
7. If browser validation is requested after the release, follow the L3/L4 procedure
   in `docs/binance-orderbook-trade-ui-automation.md`. Synchronize only the existing
   Tampermonkey script, read it back, verify exact source identity, hard-reload the
   applicable page, and record paths that were not exercised. Do not infer permission
   for order placement, cancellation, transfer, or other financial actions from this
   skill. To write the artifact into Tampermonkey, follow *Tampermonkey synchronization*
   below.
8. Report changed files, commands and results, generated/live versions, untested
   paths, and residual risks. A failed or flaky check remains a release finding;
   retries do not turn it green.

## Tampermonkey synchronization

A request to synchronize Tampermonkey covers every machine below: each released
script must reach every machine on which it is installed, and the report names the
installed version on each machine. Each machine has one sync path that needs at most
one user action. Locate an installed script by its exact `@namespace`, update only
scripts that are installed, and never create a script.

### This MacBook

Claude Code has no Tampermonkey MCP configured, and the MCP path in
`docs/binance-orderbook-trade-ui-automation.md` needs a connection code typed into
Tampermonkey Editors each time its server starts. The same Editors bridge is reachable
through CDP without a code (used since 2.7.234, last confirmed 2026-12-03):

1. Run `~/.local/bin/chrome-cdp-relay start`; it needs one "Allow remote debugging?"
   approval per relay lifetime. Its usage is documented in
   `~/.dotfiles/knowledge/machines/lizhenhai-macbook-pro-14/CHROME_CDP_RELAY.md`.
2. In one CDP connection, open
   `chrome-extension://lieodnapokbjkkdkhdljlllmgkmdokcm/popup.html` (Tampermonkey
   Editors) in a tab the agent creates, and call
   `chrome.runtime.sendMessage({ method: 'userscripts', args: { action, messageId, path, value } })`
   with `list` (entries carry `namespace`, `name` and `path: "<uuid>/source"`), `get`
   on the matching path, `patch` with the artifact as `value`, then `get` again.
3. Save the read-back source and require an exact match with
   `node scripts/userscript-release-contract.mjs <artifact> --compare <read-back file>`.
   Close the tab and stop the relay.

If Editors answers `{"error":"no extension to talk to"}`, Tampermonkey itself is not
running; read its state from a CDP-opened `chrome://extensions` tab before acting.

### Intel Mac

The second Mac (`lizhenhaidemacbook-pro.local`) has only some of the userscripts
installed (on 2026-12-11 only `binance-orderbook-trade`). Do not use the Tampermonkey
MCP path there: `tampermonkey-mcp` requires Node 22 or later while its nvm versions
stop at 21, it needs a connection code typed into Tampermonkey Editors there, and its
fixed 30-second command timeout let a 758 KB orderbook patch time out without applying
(2026-12-11). Use Tampermonkey's own install page for each installed script:

1. Copy the merged artifact over SSH and require its SHA-256 to equal the local
   artifact.
2. On that Mac, serve the copy with `/usr/bin/python3 -m http.server 8765 --bind 127.0.0.1`
   and open `http://127.0.0.1:8765/<name>.user.js` in its Chrome through AppleScript.
3. Read the install page (`ask.html`), which lists the installed and the offered
   version. `Cancel` only reads; `Update` installs.
4. Reopen the page and require the installed version to equal the offered one, with
   the button now reading `Reinstall`. Do not click `Reinstall`.
5. Stop the server and delete the temporary files.

### After synchronization

Open pages keep the old script until they reload. Reload a Binance page only with the
user's agreement: on a flat account the reloaded orderbook script can start an
automatic USDT rebalance after its two-second zero-counter window.

## Release Checklist

- [ ] Source-of-truth files are the only feature-edit targets.
- [ ] Behavior-changing metadata versions are bumped before generation.
- [ ] All affected generated artifacts were rebuilt and remain readable.
- [ ] Raw install URLs are unchanged.
- [ ] Relevant tests, builds, syntax checks, and `git diff --check` passed.
- [ ] A remote release, if requested, has PR review/merge history rather than a
      direct `main` push.
- [ ] Tampermonkey synchronization, if requested and authorized, reached every
      machine that has the released script installed.
- [ ] Tampermonkey/live validation, if requested and authorized, verified exact
      installed source and the affected page path.
- [ ] The final report distinguishes verified, untested, and blocked paths.

## Notes

- `binance-orderbook-trade` has source and DOM tests; `node --check` alone is not
  sufficient.
- A matching version alone does not prove that the installed Tampermonkey source is
  the generated artifact; use the read-back contract in the UI automation manual.
- Do not create a duplicate Tampermonkey script when an existing script can be
  updated.
