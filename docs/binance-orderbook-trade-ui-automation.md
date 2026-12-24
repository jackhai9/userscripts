# Binance Orderbook Userscript UI Automation

This manual is the canonical source for orderbook browser test layers,
Tampermonkey, CDP, performance, L2, L3, and L4 validation. Source layout and
semantic DOM contracts belong to the development manual, and release mutation
steps belong to .agents/skills/userscript-release/SKILL.md.

The procedures here describe evidence collection; they do not by themselves
authorize a remote release, Tampermonkey write, order placement, cancellation,
or other financial action.

## Goal

Build a repeatable UI verification system for `binance-orderbook-trade` that covers
business correctness, host-page integration, user feedback, layout stability, and
interaction performance without making every regression test depend on a live
Binance account.

The generated userscript remains the system under test. Browser tests must inject
`scripts/binance-orderbook-trade.user.js`; they must not reimplement the production
workflow in a test-only controller.

## Test Layers

| Layer | Runtime | Contract |
| --- | --- | --- |
| L0 | Node.js | Pure calculations and state machines |
| L1 | jsdom | Binance DOM contracts, semantic lookup, and mutation waits |
| L2 | Playwright with a deterministic Binance fixture | Real browser clicks, rendering, React-style replacement, dialog lifecycle, layout, and performance |
| L3 | Chrome with Tampermonkey | Metadata, injection timing, installed-source version, and extension runtime |
| L4 | Logged-in Binance Chrome page with raw CDP | Current production DOM, real host performance, and minimal live behavior paths |

L0 and L1 remain fast PR gates. L2 owns the full scenario matrix. L3 and L4 are
smaller integration and release gates because extension state, network timing, and
market state are not deterministic enough for the full matrix.

Scenario naming, Given/When/Then structure, assertions, and permitted test
boundaries follow [Behavioral Test Policy](test-policy.md). L2 still executes the
generated install artifact. Its reviewed fake is tested separately in
`test/unit/binance-fixture-contract.test.js`: wrong symbol filtering or the wrong
Basic/conditional tab must produce the corresponding wrong cancellation scope,
so the fake cannot silently repair an unsafe caller. Native confirmation and
delayed clearing retain the initiating scope snapshot.

Use `helpers/scenario-clock.js` for business deadlines, cooldowns, and negative
proofs such as no new submission after Stop. A pending request stays pending
until `releaseSubmitResponse()` explicitly delivers success or rejection. Keep
performance budgets on real `performance` time; advancing a virtual clock is
not a latency or throughput measurement. The ordinary single-round unknown
submission scenario must not be generalized to continuous mode, whose existing
`submit_unconfirmed` policy deliberately permits a later recovery round.

Playwright's public Clock API has no atomic pause-now operation. The helper fixes
`Date` at the sampled wall time before pausing, then restores elapsed time using
the monotonic clock. During that handshake, `Date` can briefly move backward and
remain fixed while timers and `performance.now()` still advance. Compensation
preserves the final wall/monotonic relationship and pending timer deadlines; it
does not guarantee monotonic wall time during the handshake. Pause only at
controlled lifecycle gates, and use the dedicated scenario-clock regression to
verify delayed transport and repeated pause/resume behavior.

A held native response does not mean its chart-save capture has completed.
Continuous-readiness scenarios without native drawing events explicitly advance
the existing 250ms drawing-discovery window while holding that response. This
keeps response release and Stop checks independent of when host-side polling
first observes the request. Drawing-lifecycle scenarios control that window
separately so they can still assert its before/after boundaries.

Background-tab L2 scenarios override `document.hidden`, dispatch
`visibilitychange`, and pause paint-frame callbacks after the real generated
userscript is loaded. They verify that already clicked open/close ladders,
continuous close, single-order submission, confirmed cancellation, and confirmed
rebalance continue through the fixture's native request and response boundaries.
This harness does not model Chrome timer throttling, page freeze, discard, or
Tampermonkey injection. Those require a separate L3/L4 observation in an actual
background or minimized Chrome tab; record elapsed time and authoritative
exchange/account state before claiming that the live task completed.

`npm run test:coverage` additionally collects V8 execution and maps it to the
complete production source set. The collector's own browser proof uses virtual
code and remains separate from production coverage. See [Source Coverage](test-coverage.md)
for report completeness and shared-source merge checks.

## Scenario Model

Scenarios are data, not copied test procedures. Each scenario declares these axes:

- positions: none, current symbol, other symbol, or both;
- orders: none, current symbol, other symbol, or both;
- order scale: a one-order smoke path, configurable small/medium/large scales
  derived from current live capacity, and a separately verified live boundary;
- initial account tab and open-order sub-tab;
- initial `Hide Other Symbols` state;
- initial TradingView `showOrders` state;
- trade mode, chart mode, locale, and panel expansion;
- dialog outcome: confirm, cancel, Escape, backdrop, page lifecycle abort, or no decision;
- host behavior: synchronous commit, delayed commit, React root replacement, or symbol change;
- upstream outcome: success, delayed success, rejection, or incomplete clearing.

Do not generate the Cartesian product. Maintain a mandatory risk-core matrix for
business invariants, then generate pairwise or three-way covering combinations for
the remaining axes. Production regressions become permanent named scenarios.

The deterministic cancel matrix currently reduces 1,536 Cartesian combinations to
19 scenarios while proving complete pairwise coverage. The generator is stable and
seedless: the same ordered axes always produce the same named vectors. A unit test
fails if a future axis/value change leaves any required pair uncovered.

## Required Invariants

Every cancel-current-symbol scenario must assert all applicable invariants:

1. Other-symbol orders are never cancelled.
2. Cancelling the native dialog does not mutate orders.
3. Confirming clears only the captured current symbol.
4. The original account tab, sub-tab, symbol filter, and TradingView order-line
   visibility are restored exactly unless page navigation invalidates the workflow.
5. Every state-changing host click is followed by semantic DOM reacquisition.
6. The workflow is single-flight; repeated clicks do not open multiple dialogs.
7. Unrelated ladder controls do not flash, move, or change enabled state.
8. The action provides prompt feedback and finishes in a stable final state.
9. No uncaught userscript error, leaked observer, or residual test-owned order remains.
10. The loaded userscript version and source hash match the generated artifact.

## Live UI Evidence

Before changing Binance page automation, inspect the current live DOM,
accessibility tree or screenshot, and the relevant Binance frontend bundle/source.
This applies to selectors, click targets, dropdown open/close behavior, tab
selection, dialogs, disabled state, input state, visibility, and event dispatch.
Page labels, old selectors, historical notes, and prior memory are hypotheses
until the current page and source confirm the structure and trigger path.

When a page-context operation can be tested directly, first run the smallest
JavaScript prototype in Chrome DevTools Console/Snippets or an equivalent live
page debugger. It must prove selector matches, event dispatch, state transition,
and failure behavior. Port the verified selector, event path, and state checks
to the userscript; do not make the userscript change first and rely on live
trial-and-error.

Every UI automation change records the live DOM/state evidence, source/chunk and
selector/event evidence, verified transition, and paths not manually tested. If
the live page or source was not inspected, report that explicitly and do not
present the behavior as proven.

The orderbook precision control is a fragile closed-dropdown path. The current
semantic contract is documented in the development manual; browser validation
must exercise the closed control, dispatch the verified native trigger click,
wait for the control-owned visible option list, select the exact native option,
and verify the displayed precision changed. Do not use a generic page-wide option
selector or treat an already-open dropdown as proof that the script's Apply or
decade-adjustment path works.

When clicking or navigation becomes unreliable, switch to state-based evidence:
read the accessibility tree, DOM/status text, open-order row count, toast, and
task phase rather than repeating blind clicks. A successful live check is a
semantic state transition, not merely a click call returning.

Raw CDP access to the user's running Chrome (live page reads, Tampermonkey
source sync, live order checks) goes through the machine's `chrome-cdp-relay`:
run `chrome-cdp-relay start` and connect to the URL in the endpoint file it
prints. Connecting to `DevToolsActivePort` directly makes the user approve
every connection. The relay refuses browser-level `Target.setAutoAttach`, so
attach explicitly with `flatten: true`. Its commands, security model and
supported CDP shape are documented in the dotfiles knowledge base
(`knowledge/machines/lizhenhai-macbook-pro-14/CHROME_CDP_RELAY.md`).

Opening a raw GitHub install URL or landing on Tampermonkey's intermediate
installation page does not prove that the new source is active. Confirm the
installed version and exact source through Tampermonkey read-back, the panel's
behavior, or loaded-source evidence after a hard reload.

The MARKET order form was inspected on JCTUSDT on 2026-11-11 by switching the
native `[role=tab][data-tab-key="MARKET"]` tab, reading the form, and switching
back to Post Only; one user-authorized 1-JCT market close-long then captured the
place-order body, response and account-stream frames recorded in the development
manual's *Ladder Taker Orders* section.

Live checks must first pin the target symbol, mode, precision, and test scope.
Use the smallest reversible path that proves the contract, keep user-owned and
test-owned orders distinct, and restore temporary page state. Any financial or
destructive action still requires the current request's explicit authorization
and native confirmation boundary.

## Performance Contract

Deterministic L2 functional tests use hard user-facing budgets while retaining
lower-level performance signals for diagnosis:

- click-to-first-feedback: at most 200 ms;
- no observed long task or long animation frame above 200 ms;
- every task above 50 ms remains recorded as a diagnostic signal, but it is not
  attributed to the userscript without a supporting Long Animation Frame script
  entry or CDP trace;
- no unexpected movement of unrelated action controls;
- no repeated DOM writes after the scenario reaches its final state.

Dedicated performance runs use multiple isolated samples and compare median and
p95 values with the checked-in baseline. A single un-attributed task from a shared
headless browser is not a stable regression gate.

L4 records wall-clock segments instead of using a single brittle total timeout:

1. click to first feedback;
2. preflight and current-symbol filtering;
3. TradingView order-line hide;
4. native dialog discovery and user decision;
5. current-symbol clearing observation;
6. chart, tab, and filter restoration;
7. final button readiness.

Live results are compared with checked-in median and p95 baselines. Network-dependent
wall-clock duration is not a deterministic PR assertion. Raw CDP tracing is required
when a regression must be attributed to Binance, TradingView, rendering, or the
userscript.

## Artifacts

Failed L2 tests retain:

- Playwright trace with DOM snapshots, network, console, and screenshots;
- scenario input and random seed;
- userscript version and source hash;
- interaction timing and long-task JSON;
- before/after control geometry;
- final fixture state and event ledger.

The Playwright auto fixture writes these JSON attachments only on failure. Visual
regression uses semantic layout/style snapshots for the canonical open-expanded,
close-expanded, and collapsed panels; this avoids platform font rasterization noise
while still detecting group movement, size changes, disabled styling, and state text.

Live tests additionally retain a test-owned order ledger keyed by symbol, side,
price, quantity, and creation time. Concurrent user orders are not inferred to be
test orders from count changes alone.

## Delivery Stages

### Stage 1: Deterministic Browser Foundation

- Add Playwright Test and repository scripts.
- Inject the generated userscript during head parsing, before the fixture body is
  available. Stage 3 separately verifies Tampermonkey's exact `document-start`
  lifecycle.
- Add a deterministic Binance Futures fixture with React-style subtree replacement.
- Add scenario data, interaction probes, and the core cancel-current-symbol matrix.
- Run the complete Binance orderbook unit/DOM toolchain and L2 in the PR gate.
  This includes the Stage 3/4 capture utilities without coupling the gate to
  unrelated userscript suites. Changes limited to Stage 3/4 scripts or their unit
  tests must still trigger this workflow.

### Stage 2: Expanded Host and Fault Matrix

- Cover backdrop, Escape, navigation, symbol change, delayed DOM commits, malformed
  contracts, and error outcomes.
- Add open/close switching, orderbook precision, ladder start/stop, and leverage flows.
- Add pairwise/three-way scenario generation and stable visual snapshots.

### Stage 3: Tampermonkey Integration

- Sync the generated artifact through the path for the machine in *Tampermonkey
  synchronization* of `.agents/skills/userscript-release/SKILL.md`; the MCP path below is
  one of them.
- Read back installed source and version.
- Verify injection timing and the minimum critical paths in the connected Chrome
  profile that owns the Tampermonkey installation.

The local artifact identity is produced with:

```bash
npm run inspect:binance-orderbook-trade
```

The JSON contract records the exact version, namespace, `@run-at`, install URLs,
matches, SHA-256, byte count, and character count. The MCP workflow must locate the
existing script by the exact `binance.orderbook.trade` namespace, patch that path,
read the same path back, and require an exact source match. A matching version alone
is insufficient because two different bundles can carry the same metadata version.

When a read-back source is available as a file, the same contract can compare it
without extension UI inspection:

```bash
node scripts/userscript-release-contract.mjs \
  scripts/binance-orderbook-trade.user.js \
  --compare /path/to/tampermonkey-readback.user.js
```

The current MCP text response appends a transport-only footer in this form:
`---` followed by `Last modified: <ISO timestamp>`. It is not part of the installed
userscript. Save the complete MCP response and use `--compare-mcp-readback` when the
response includes that footer. The parser removes only this exact, validated footer;
an unrecognized response shape fails instead of silently trimming source text.
The same option and the Stage 3 verifier also accept a read-back saved as JSON with
the source in a string `value` field; save a Tampermonkey Editors `get` answer from
the CDP path in that shape.

The pre-write MCP read records `Last modified` as synchronization evidence only.
Do not pass that value to `tampermonkey_patch`: the current Tampermonkey Editors
bridge preserves the supplied value as the dashboard timestamp instead of advancing
it. Patch the existing script without `lastModified`, then immediately read it back
and require an exact source match plus a `Last modified` value inside the current
synchronization window. If the source or timestamp changes unexpectedly across this
read-patch-read sequence, stop the release check; do not apply another patch or create
a second script with `put`.

L2 owns isolated and deterministic host-state coverage. L3 intentionally uses the
connected Chrome profile because that is where the MCP-managed Tampermonkey script
is installed. Its browser checks must therefore be non-financial, restore any UI
state they change, and avoid assertions that depend on account positions or orders.
The minimum L3 browser evidence is:

1. the exact Tampermonkey script id is present in a `Debugger.scriptParsed` URL;
2. that parse event precedes `Page.domContentEventFired` after a hard reload;
3. `Debugger.getScriptSource` contains the exact generated artifact once inside
   the recognized Tampermonkey runtime wrapper;
4. the injected panel is visible; and
5. one reversible panel interaction changes state and restores the original state.

The reversible interaction is the quantity multiplier increment-and-restore path:
read the current multiplier, click the panel increment control once, require an
exact `+1` value change, click decrement once, and require the original value.
The evidence gate also requires zero observed order-placement or leverage-change
requests throughout this interaction. This replaces the removed Maker-section
collapse toggle and keeps L3 independent of positions, orders, and account balance.

Persist the artifact, complete MCP read-back, CDP loaded source, and the strict
evidence JSON from one navigation, then verify their shared identity with:

```bash
npm run verify:binance-orderbook-stage3 -- \
  scripts/binance-orderbook-trade.user.js \
  /path/to/tampermonkey-readback.txt \
  /path/to/cdp-loaded-source.user.js \
  /path/to/stage3-evidence.json
```

Enable only the CDP domains needed for this evidence. Disable them immediately after
collection when the browser bridge supports the corresponding command. Record
`unsupported-by-bridge` when the bridge rejects a domain's disable command instead
of claiming it was disabled. Discard the event cursor and destroy any page probe in
all cases; an unsupported disable command is not permission to retain event buffers
or persistent probes.

### Stage 4: Live Binance Acceptance and Baselines

- Hard reload the logged-in page and verify the loaded source through raw CDP.
- Run no-order, dialog-cancel, and explicitly authorized dialog-confirm paths.
- Start live financial smoke coverage with one far-from-market order and one cleanup
  cycle. Expand to multiple order scales only when the diagnostic goal explicitly
  requires scale evidence and the live account has sufficient capacity.
- Run configurable small/medium/large order-scale performance samples. Derive the
  effective counts from the internal test profile, exact rounded order notional,
  available balance, current leverage, current-symbol order count, outstanding
  test-owned count, and the live exchange limit minus one. These scale counts are
  test-run inputs, not userscript UI settings or permanent product defaults.
- Verify no fills, no residual test-owned orders, and restored page state after each run.

Store every live run as a strict capture rather than copying timing numbers from chat:

```bash
npm run summarize:binance-orderbook-live -- /path/to/capture.json
```

Install `e2e/binance-orderbook/helpers/live-performance-probe.js` through raw CDP
before driving a live path. The probe only observes; it never clicks, submits, or
cancels an order. Arm it before the userscript action, finish it only after the final
stable state, validate the returned snapshot, then destroy it. It has no user-decision
deadline, dynamically reacquires the panel and portal dialog after React replacement,
reads feedback from the dedicated `#jh-binance-ladder-status` semantic node, and
exposes overflow counts for every bounded stream. A capture is invalid when the
browser does not support Long Task or Long Animation Frame evidence, any stream
overflows, or any uncaught error is observed.

Before clicking, use `createLivePerformanceCompletionPreparationExpression()` with
raw CDP or `prepareLivePerformanceProbeCompletion()` in Playwright and wait for its
immediate `{ prepared: true }` result. After the business action, collect the stored
promise with `createLivePerformanceCompletionResultExpression()` or
`finishLivePerformanceProbeWhenReady()`. This explicit prepare/action/collect order
prevents observer-installation latency from entering the sample. The completion
observer runs inside the target page, verifies the exact
no-order/cancel/confirm terminal contract, marks semantic completion immediately, and
keeps only the performance observers alive through the next page task. This preserves
the true completion timestamp while still collecting the tail of the click task,
without adding browser-control or animation-frame scheduling jitter. Do not poll the
page from the automation process and call
`finish()` afterward: browser-control round trips would be counted as application
latency and would corrupt `clickToFinalReady` or `decisionToFinalReady`. Probe finish
also drains `PerformanceObserver.takeRecords()` before disconnecting, so a final long
task or long animation frame cannot disappear merely because its callback has not run.
The completion observer rechecks in a microtask after relevant DOM mutations so it
sees the probe's semantic sample from the same mutation batch; it must not wait for an
unrelated later mutation to discover that the action already finished.
Each isolated sample must begin from the normal enabled `撤单` state with no native
dialog visible. `arm()` rejects a sample while the prior `无可撤单` feedback window is
still active, rather than recording that carry-over as the next run's first feedback.

Pass the validated probe snapshots to
`e2e/binance-orderbook/helpers/live-capture-builder.js`. The builder derives every
wall-clock segment from the recorded semantic events and verifies that the dialog
action matches the declared scenario kind. Do not manually transcribe timing values
from console output, screenshots, or chat into a capture.

Persist the environment, scenario parameters, raw probe snapshots, capacity evidence,
test-order ledgers, and restoration assertions as one strict raw bundle. Assemble the
validated capture with:

```bash
npm run assemble:binance-orderbook-live -- \
  /path/to/raw-bundle.json \
  /path/to/capture.json
```

The assembler rejects unknown bundle fields and refuses to overwrite its input file
or an existing capture. This command is the standard boundary between CDP collection
and capture summary; do not replace it with an ad hoc Node snippet.

The checked-in L4 references cover the isolated zero-order path and the one-order
native cancel-dialog paths. Older captures remain immutable evidence; active
baselines come from the latest page-owned completion samples:

- `e2e/binance-orderbook/live-baselines/no-orders-2026-08-27-page-ready.capture.json`
- `e2e/binance-orderbook/live-baselines/no-orders.baseline.json`
- `e2e/binance-orderbook/live-baselines/dialog-smoke-2026-08-27.capture.json`
- `e2e/binance-orderbook/live-baselines/dialog-smoke.baseline.json`

The dialog reference used HYPEUSDT userscript `2.7.126` with one far-from-market,
Post Only test order per confirm sample. It contains three isolated cancel samples
and three isolated confirm samples. Every sample restored the page state, recorded
zero fills, left zero test-owned residual orders, and observed zero uncaught errors.
The reference medians are 66.3 ms from action click to native dialog for cancel,
85.0 ms for confirm, 43.6 ms from cancel decision to final readiness, and 1285.7 ms
from confirm decision to final readiness. These values describe one captured Chrome
and Binance environment; comparison policy, rather than a copied timing constant,
defines the regression threshold.

Each scenario kind owns one exact wall-clock segment contract. A scenario cannot add,
omit, or reorder segments independently of its kind and must contain at least three
isolated samples. Every sample must prove restored UI state, no fills, zero residual
test-owned orders, zero uncaught errors, and bounded long-task observations. Missing
segments are invalid data, not zero-duration work.

Live capture parameters use explicit scenario kinds:

- `no-orders`: requires no capacity evidence and an empty test-order ledger;
- `dialog-cancel`: declares a positive `testOrderCount`, proves capacity for those
  test-owned orders, cancels the native dialog, and cleans up those orders afterward;
- `dialog-confirm`: declares a positive `testOrderCount`, proves capacity, confirms
  native cancellation, and observes zero residual test-owned orders; and
- `order-scale`: retains the named small/medium/large scale contract.

Do not label a dialog run as `no-orders`. One-order dialog smoke uses standalone
capacity evidence and does not require enough balance or order slots to construct
three distinct scale levels. The three-level minimum applies only to `order-scale`.

Order-scale scenarios also persist the internal profile name, semantic scale label,
preferred and effective target counts, and sample count. Every sample persists its
live capacity evidence. Capacity shortfalls must skip or abort the scale explicitly;
they must never silently relabel a smaller run as medium or large. Current leverage is
read-only evidence for this calculation and the live runner must not change it.

Capacity evidence persists `testBudget`, not the exact account balance. The caller
allocates a positive test budget no greater than the verified live balance, and the
capacity helper proves the requested order count against that budget. This preserves
the capacity contract without publishing account financial data in repository
artifacts.

`testOrderLedger` is the evidence behind the fill and cleanup claims. Its `created`,
`fills`, and `residual` collections use the same exact order identity: symbol, side,
position side, price, quantity, and creation timestamp. A fill or residual record that
does not match a created test order invalidates the capture. An empty ledger is valid
only for a no-order scenario; dialog scenarios must identify every created test order.
Account-wide count changes never create test ownership.

Compare a new capture with a checked-in summary without making network timing a PR
gate by default:

```bash
npm run summarize:binance-orderbook-live -- \
  /path/to/capture.json \
  --compare /path/to/baseline.json
```

`--enforce` is reserved for a controlled machine and stable scenario. It fails only
when a metric exceeds both the baseline ratio and absolute tolerance recorded in the
baseline comparison policy. Account orders remain user-owned unless a test ledger
proves symbol, side, price, quantity, and creation-time ownership.

The baseline JSON root is the generated summary shape plus one required field:

```json
{
  "schemaVersion": 1,
  "capturedAt": "2026-08-26T08:00:00.000Z",
  "environment": {},
  "scenarios": [],
  "comparisonPolicy": {
    "absoluteToleranceMs": 50,
    "medianRatio": 1.5,
    "p95Ratio": 1.5
  }
}
```

The environment and scenarios shown as empty placeholders above must be copied from
the validated summary output. A malformed or incomplete baseline fails validation;
it cannot silently turn a regression into a passing comparison.

## Change Workflow

1. Convert a defect into a failing scenario or invariant assertion.
2. Fix the source and rebuild the generated userscript.
3. Run `npm run test:binance-orderbook-trade` and the affected L2 matrix.
4. Review retained trace and performance artifacts for failures.
5. If the current request includes a release, follow
   `.agents/skills/userscript-release/SKILL.md`; otherwise stop after validation.
6. Complete L3 and the affected L4 path only when that validation is requested
   and authorized.
7. Store any production regression as a permanent named scenario.

Retries must not turn a failing scenario green. A retry may diagnose flakiness, but a
flaky result remains a release finding until its source is understood.
