# Binance Orderbook Trade Development Manual

This manual owns the orderbook source layout, deterministic business contracts,
semantic DOM contracts, and project-level development checks. Browser/CDP and
live-capture procedures are owned by
docs/binance-orderbook-trade-ui-automation.md; release mutations are owned by
.agents/skills/userscript-release/SKILL.md.

## Source Of Truth

`src/binance-orderbook-trade/` is the development source for the Binance orderbook userscript.

`scripts/binance-orderbook-trade.user.js` is the generated install/update artifact. Keep it as a single readable userscript file. Do not hand-edit it for feature work.

Users install only:

```text
scripts/binance-orderbook-trade.user.js
```

## Runtime

### Running action indicators

Active ladder and continuous-task Stop buttons show a moving gold underline.
The single-order direction selector marks the captured submitted direction until
its task settles, independently of later preference changes; a different symbol
or trade mode never inherits that marker. Presentation state does not participate
in submission, cancellation, or disabling decisions.

The indicator uses an absolutely positioned CSS pseudo-element and a transform
animation, so button geometry and hit targets stay unchanged. It adds no timer,
animation-frame loop, or progress-driven DOM mutation. `prefers-reduced-motion`
replaces movement with a static underline; `aria-busy` exposes the same active
state. Successful completion, failure, or completed stopping removes the marker.

### Panel placement

Since 2.7.319 the trade panel is a child of Binance's trade header, directly
before the row holding `#position-direction` (`findTradePanelInsertionPoint`),
in normal flow: it scrolls with the order form and the page, follows the form's
width and visibility, and needs no layout reads. It replaced a `position: fixed`
panel on `<body>` placed over a script spacer at that spot, which stayed put when
the form or page scrolled and covered native content (NVDAUSDT, 2026-12-18).
Before the move, no `<form>`, `<label>` or `<fieldset>` was found above the spot,
and no React event handler between it and `#__APP` (whose listeners are React's
root delegation). Form-scoped readers and the trade-UI mutation filter
(`isPanelMutation`) exclude the panel.

A page without the insertion contract (header not mounted yet, one-way mode,
signed out) keeps the same panel element parked, hidden, on `<body>`. While a
visible trading page is waiting, a temporary structural observer detects native
header mounts without measuring layout or reacting to script-owned and
market-data mutations. It disconnects after placement, on page hiding, when
leaving the trading route, and on pagehide. Each waiting episode also expires
after 15 seconds: pages that never satisfy the contract fall back to the
5-second route watchdog instead of keeping a document-wide observer, and failed
renders cannot re-arm an expired episode until one of the events above starts a
new one. Returning to the foreground schedules an invalidated panel immediately;
first placement does not depend on the route watchdog.

Once placed, the childList of each ancestor of the panel (no subtree) is
watched; a callback only compares node identities. When React replaces the
header, the form, or the row the panel sits before, the same panel element, with
its listeners and the multiplier being typed, goes back in on the next frame
rather than a second panel being built. A focused multiplier input loses focus
when that happens. These observers do not change trading tasks or chart
initialization.

### Compact order form

The trade header holding the panel is marked `data-jh-trade-header` on placement and is an inline-size CSS
container (`dom/compact-order-form.js`). Its width comes from the form column, not from its content, so the
containment changes nothing (checked on both layouts on 2026-12-20). Below 275px of header content, CSS alone
compacts the form: the order-type tab gap drops from Binance's 16px to 6px, the panel's side padding from 10px to
6px (the ladder divider follows), the ladder title gap from 6px to 4px, and the taker options from 34px buttons
with 4px gaps to at least 28px with 2px gaps. On 2026-12-20 the header content was 280px on this Mac's FlexLayout
page, which stays uncompacted, and 247px on the Intel Mac's grid page. There, the four tabs needed 250px of a 223px
row, so Binance scrolled Limit out of view while Post Only was selected, the taker options overflowed 24.6px over
the end of the ladder title, and the formula row cut both of its texts 1px short. 2.7.326 fixed all three (live
preview on Intel the same day). Not addressed: on that 875pt-high window the order form still scrolls inside its
626px box, which it does without the panel too.

### Signed-out render recovery

After a slow load Binance can render a futures page signed out although the session is
valid. On 2026-12-20 NVDAUSDT took 65 s to load, Binance's own `authcenter/auth` answered
200 only after 37 s, and the page kept showing sign-in links and no `#position-direction`
until a manual reload; the session cookies were present (also NVDAUSDT and XPINUSDT on
2026-12-19). Since 2.7.327 a visible trading page reloads itself once when, for 20 s
(`SIGNED_OUT_RENDER_GRACE_MS`, checked on each 5 s route sync), it has no
`#position-direction`, shows a visible `a`/`button` whose whole text is a
`BINANCE_PAGE_TEXT.signIn` label (zh-CN `登录` observed; en `Log In` assumed), holds a
`cr00` cookie, and runs no ladder, single order, cancellation or rebalance task.

- The reload time goes to `sessionStorage['jh-signed-out-reload-at']` (read back before
  reloading) and is removed only when the page renders signed in again. A page still
  signed out after its reload stays as it is and logs that once, so a real logout that
  left `cr00` behind costs one reload, not a loop. The next load logs the earlier reload.
- The timer restarts on page hiding and off the trading route. A hidden tab never reloads.
- One-way mode has no `#position-direction` either, but no sign-in link, so it never
  triggers. If Binance renames the sign-in link, recovery silently stops triggering: the
  panel, which would carry a dependency alert, is parked on a signed-out page.
- If the network is still slow, the reloaded page can render signed out again and is
  then left to the user.

### FlexLayout order form height

On the FlexLayout page the order form sits outside FlexLayout in a sidebar box
(`h-[calc(var(--base-height-of-sidebar-in-flexLayout)*0.6+94px)] max-h-[730px]`)
whose form scrolls inside it; with the panel the form is about 958px, so 228px
were reachable only by that inner scroll (NVDAUSDT, 2026-12-18). The parent of
the single `[style*="grid-area: orderform"]` element, when the page has
`.flexlayout__layout` and that parent is not a grid container, gets
`data-jh-order-form-fit`, which sets `height: auto` and `max-height: none`. The
form's `h-full` chain then follows its content. The account box below is
flex-sized (`flex-1`) and gave up the 228px with nothing clipped, while
FlexLayout, the sidebar and the page kept their sizes (measured the same day).
The grid page has no FlexLayout and its `orderform` element is an item of the
page grid, so nothing there is changed. The box is resolved on panel placement
and route syncs, kept while connected; a FlexLayout page that renders the trade
header without that box for 60 seconds raises the `order-form-height`
dependency alert once (hiding the page restarts the wait).

Installed 2.7.319 was checked on NVDAUSDT (this Mac, FlexLayout) the same day
after a reload, with no order placed. The panel was one 280px element directly
above the mode row; the fitted box was 1011px with the form's scroller at
1011/1011 (no inner scroll); FlexLayout (1448x1997) and the page (2157px) kept
their sizes; a 200px page scroll moved the panel and the form by 200px. Open and
close mode on Market, Limit and Conditional kept the same single panel in place
while the box followed its content (909 to 1077px, never an inner scroll), and
no dependency alert appeared. Typing 3 into the focused multiplier and pressing
Enter sent no order request and opened no dialog; the reset button then set it
back to 1. Not observed: a header or form remount on the live page, the Intel
Mac grid layout.

### Header toolbar

`src/shared/binance-header-toolbar.js` owns one userscript button group in the
Binance page header, shared by every userscript. The header is a flex row: the
native menu list (`header > .header-menu-list`, ending with "More"), a flexible
spacer (`.header-children`, `flex: 1 1 0%`), then the account icons. The group
is placed directly before the spacer by DOM relation, never by coordinates, so
native menu items and any element Binance adds before the spacer stay first and
push the group right. A left margin, a divider and a tinted chip keep it visually
separate from the native menu; colors come from Binance theme tokens.

Each script syncs its own items with an `id` and a numeric `order`; items from
every script share one group in declared order, and the group leaves the header
with its last item. The group shrinks about a thousand times faster than the
native menu. When its items no longer fit, they move into a "⋯" dropdown at the
`headerToolbarMenu` layer; when not even "⋯" fits, the group is hidden rather than
overlapping the native icons. Every sync first retries the expanded row, so
widening the window restores it, and an open dropdown stays until the user closes it.

The header contract requires exactly one menu list and one spacer after it, with
no native content in the spacer (native content there would follow the group).
A broken contract removes the item and throws for the caller to report; a page
without a header yet returns `header-not-ready`. On 2026-12-11 the spacer was
empty on the futures page; its width was 341 px at a 1384 px viewport and about
240 px at 1280 px, and it reaches zero near 1050 px.

### Legend link

`dom/legend-link.js` keeps one `Legend ↗` link in the header toolbar (item
`legend-link`, order 100). It is a plain `target="_blank"` link to
`https://legend.coinglass.com/<zh|en>/chart?exchange=Binance&symbol=<route symbol>`;
CoinGlass Legend applies those undocumented front-end parameters to the active
chart of the signed-in account's active workspace, so no per-user workspace ID
is needed. Chrome opens it as a new tab in the Binance tab's own window.

The link syncs on route syncs (SPA changes and the 5-second watchdog), not on
panel renders, because fitting the toolbar reads layout; an unchanged mount only
updates the link. It is independent of the trade panel's visibility. A header
contract error, or a visible trading page whose header stays unrendered for 60
seconds, raises the `legend-link` dependency alert once; hiding the page restarts
that wait.

### Chart saves and write filter

`chart-storage/install.js` runs at document-start, before Binance code, on
top-level trading routes. When the native chart starts, the script filters order-line
updates and removals in Binance's drawing-save listener. Other listeners still
receive those events. At the storage boundary, it wraps the standard `IDBObjectStore.prototype.put` so
writes of `#TV_SYMBOL-*` and `myTradingView*` records into localForage's
`keyvaluepairs` store of `chart_*` databases are compared with the stored value
inside the same transaction and skipped when identical. Binance rewrites every
loaded symbol's drawings on each chart save, so unchanged rewrites dominated the
IndexedDB writes that stalled long sessions. The filter depends only on that
persisted layout, never on Binance's bundle, module IDs or minified names, and
it never touches Binance's module queue. It stays installed for the document
lifetime, including after SPA navigation away from a trading route. See
[the storage contract](binance-chart-storage-development.md).

The order-line filter does depend on Binance's listener registration and
TradingView's chart model. When either stops matching, Binance's native save
stays in effect and the panel shows a persistent red alert naming the changed
dependency; see
[dependency break alerts](binance-chart-storage-development.md#dependency-break-alerts).

### Translation usage telemetry block

Binance's i18next post-processor (`i18n-clean-processor`) records every translation
key the page uses into the `pika-i18n-usage` IndexedDB database, only to report key
usage back to Binance. Unreported records from every tab and session accumulate
(about 1,400 records in 15 minutes across four tabs, observed on 2026-11-10), and
each page load marks them reported with one readwrite transaction per record. After
a long trading session that queued 10,000 to 81,000 transactions on that database,
delaying every other request on it; a 164-record read waited 14 seconds.

`i18n-usage/install.js` runs at document-start on top-level trading routes and wraps
the standard `IDBFactory.prototype.open`: opening exactly `pika-i18n-usage` throws a
`NotAllowedError` with no message, so Binance's error reporting does not name the
userscript, and every other open is native. Binance opens it inside a Promise
executor, caches the rejected connection, and catches its insert errors, so the page
logs `Error setting i18n-usage` (about one per few seconds while the UI renders new
keys) and one unhandled rejection from its delayed reporter per i18n instance. Translations
are returned unchanged by the post-processor and load from separate databases
(`i18n-data-*`, `pika-i18n-<locale>`); Chinese, English and the chart were verified
on a live anonymous page. The dependency alert reports a usage-like database opened
under another name (`usage-db-name`), and no blocked open within 120 seconds of
installation (`usage-db-missing`): a renamed database, another storage mechanism,
or removed telemetry. The detail says whether Binance's `__getActiveI18nKeys` debug
hook still exists. Other routes of the same origin are not covered and may still
flush records already on disk.
`self.__BINANCE_I18N_USAGE__.snapshot()` returns `{ blocked }`. Existing usage
records on disk are left in place.

### Order sound scope

Binance plays one trade sound, with no symbol, in every open futures tab whenever
any order of the account fills, partially fills or expires: each tab opens its own
account stream and receives every symbol's `ORDER_TRADE_UPDATE`. `order-sound/`
restricts that sound to the tab showing the filled symbol through two standard
boundaries, installed at document-start on top-level trading routes:

- every page WebSocket gets one extra read-only `message` listener, added before
  Binance's own, that parses only frames containing `"ORDER_TRADE_UPDATE"` and
  records whether a sounding fill belongs to the route symbol;
- `HTMLMediaElement.prototype.play` is wrapped for audio elements whose source
  path ends in `/trade-sound.mp3`.

A trade-sound `play()` is allowed when an own fill arrived within the last 10 s
and not yet sounded; that fill is then consumed. Otherwise it resolves without
playing when another symbol filled within the last 120 s, which covers Binance's
500 ms debounce and 2 s queue spacing even in throttled hidden tabs. Without
recent fill evidence the native call proceeds. Liquidations, `CALCULATED`
executions, system client IDs (`autoclose-`, `adl_autoclose`,
`settlement_autoclose-`), unknown shapes and non-trading routes count as own
fills, so every tab keeps sounding for them.

Binance's audio helper calls `play()` twice per sound; the second call reaches an
element that is already playing or already silenced. Binance's queue keeps at most
two sounds, so attribution is per sound, not per fill: when own and foreign fills
alternate inside one queue window, the own fill may sound on the foreign sound's
slot. Order toasts are not scoped.

The scope depends on the documented account event, the order fields `s`, `X`,
`x`, `o`, `ot` and `c`, and the trade-sound asset path, never on Binance's bundle.
If Binance renamed the asset or changed the stream, the native sound would return
in every tab, so both are reported through the panel's dependency alert:
`sound-stream` when the trade sound plays three times while no page WebSocket has
carried `ORDER_TRADE_UPDATE`, and `sound-asset` when another audio file plays
within three seconds after three separate fills while the known path never played.
Repeated `play()` calls after the same fill count once; Binance's audio helper calls
`play()` twice per sound.
The `sound-asset` path has not been observed live: it needs real fills, and live
test orders are placed far from the market so that they never fill. The
repeated-play counting is covered offline.
`self.__BINANCE_ORDER_SOUND__.breaks()` lists the reports. `self.__BINANCE_ORDER_SOUND__.snapshot()` returns counts only:
`ownFills`, `foreignFills`, `allowed`, `suppressed` and `unattributed`.

Earlier versions scoped sounds and toasts by replacing three Binance modules; that
stopped matching after Binance's 2026-10 rebuild and was removed with the chart
module pins (see [the storage contract](binance-chart-storage-development.md)).

### Chart save completion and serialization

`core/chart-save-coalescer.js` batches the observed default
`saveChart(callback)` calls during native order-drawing bursts. A completed
batch serializes the current chart once and delivers a separate JSON snapshot
to every accepted callback, including repeated calls using the same function.
Never replace the callback queue with only its last element: unrelated callers
may depend on their own completion to continue.

Explicit options, extra arguments and non-native receivers retain the original
method's synchronous return and error behavior. Queued batches are detached
before delivery; callbacks may reenter without overwriting the current batch.
One callback failure does not suppress later callbacks and is reported at the
asynchronous callback-error boundary. Stop, action failure, timeout and an
external wrapper replacing the method still deliver accepted calls while
preserving method ownership. A retained reference to a retired wrapper forwards
new calls to its original method instead of creating an orphan queue.

These are serialization and callback guarantees, not database commit guarantees.
If each callback writes IndexedDB, it still performs its own write. Tests must
model `saveChart(callback, options)` rather than passing a snapshot as the first
argument. Browser fixtures report serialization, callback delivery and native
save requests separately, using request IDs to verify exactly-once delivery.

The continuous controller recognizes order lines by
`activeChart().getShapeById(id).lineDataSource().toolname`. Live on 2026-12-18 every
drawing on EDEN and BTC exposed a string `toolname`, and an id that is already gone
throws `There is no such shape`; that throw is skipped. A shape without
`lineDataSource()` or `toolname` means TradingView changed the shape API, so
continuous orders save the whole chart again; it raises the `chart-save` dependency
alert once with reason `coalescer-tool-name`.

### Silent-failure dependency alerts (2.7.321)

Reads of Binance and TradingView internals that used to fail silently now raise the
panel's dependency alert once, while the read itself still fails closed:

- `account-orders` / `native-list`: a failed Open Orders read (7-second complete-list
  load, close-order sum mismatch, replacement list update, cancellation check) is
  reported only when `describeMissingOpenOrderListOwner` finds no scroll host owned by
  a list with `conRef` and `renderItem`. A loading or filtered list still passes.
- `account-orders` / `native-order-row`: a mounted row with no component above it that
  carries `orderId` and `symbol` (`NativeOrderRowShapeError`). An unmounted row throws
  the ordinary error and is not reported.
- `orderbook-precision` / `precision-menu`: a structural `OrderbookPrecisionDomError`.
  `listbox identity changed between renders` is transient and not reported.
- `trade-quantity` / `testid`: openable and closeable quantities come only from
  `max-buy-amount`/`max-sell-amount` (live on 2026-12-18 in open and close mode for
  Limit, Market, Conditional and Post Only on the FlexLayout page). The former
  geometric `可开`/`可平` text scan near the buttons is gone; a missing id leaves that
  side pending. Both ids absent for 60 s while the quantity input and a trade button
  render raises the alert.
- `depth-profile` / `chart-geometry` and `chart-host`: a chart whose TradingView model
  is up but whose pane, price scale or price axis cannot be read for 60 s, or an
  invalid chart root/frame count.
- `request-headers` / `bapi-fetch`: no Binance `/bapi/` request carrying `csrftoken`
  for 60 s while trade buttons render (signed in). Leverage reset, position checks and
  automatic rebalance depend on those headers.
- `request-headers` / `csrf-derivation`: a native `/bapi/…/private/…` request whose
  `csrftoken` is not md5 of the current `cr00` cookie (or whose page has no single
  `cr00`) and that the server still answers with 2xx. See *Session csrftoken (2.7.324)*.

Each 60-second wait restarts when the page is hidden or leaves the trading route.

### Session csrftoken (2.7.324)

The script's own Binance calls (position read, account rebalance, leverage reset,
conditional-order read) copy Binance's client headers (`bnc-uuid`, `device-info`,
`fvideo-id`, `clienttype`, `x-passthrough-token`, `lang`) from Binance's own `/bapi/`
fetches, but derive `csrftoken` themselves at each call
(`src/binance-orderbook-trade/core/binance-csrf-token.js`).

Observed on 2026-12-19:

- `csrftoken` is the hex MD5 of the `cr00` cookie. Of 34 cookies only `cr00` matched.
  `cr00` is not httpOnly, lives 120 h and is reissued when the session refreshes. The
  other session cookies (`p20t`, `d1og`, `f30l`, `r2o1`, `r20t`) are httpOnly and travel
  with `credentials: 'include'`.
- The same read-only position POST answered 200 with md5(current `cr00`) and 401 with
  a stale or missing token. Missing or junk `fvideo-id`/`device-info` still answered 200.
- A long-open trading tab sent no native private request for over a minute. Until
  2.7.323 the script reused the token copied from the last native request, so after a
  reissue its calls failed with 401 (a ladder stopped at 「持仓接口异常：HTTP 401」)
  until the page reloaded.
- A wallet-balance read (asset service) with a stale token answered 401, and right after
  it the session cookies `cr00`, `d1og`, `f30l` and `r2o1` were gone for at least two
  minutes, then came back reissued with a fresh 120 h expiry. `document.cookie` on every
  open futures tab then held exactly one `cr00`. Never probe Binance with an invalid
  token; prove the failure path in fixtures.

Rules:

- Two `cr00` cookies fail by name instead of picking one. No `cr00` fails the script's
  call with 「币安未登录：缺少 cr00 cookie」 before any request.
- Each native private request's token is compared with md5(`cr00`). Around a reissue
  Binance can sign a request with the previous cookie and get 401, so only a mismatch
  the server accepts raises `request-headers` / `csrf-derivation`, once. The alert
  detail names the path and never carries a token or cookie value.
- The account fixture (`e2e/binance-orderbook/fixtures/account-rebalance-api.js`)
  answers 401 unless `csrftoken` is the Node-computed MD5 of the request's `cr00`
  cookie, so callers pass Playwright `allHeaders()`.

### Order book own-order dots (2.7.323)

Binance marks an order book level holding one of the user's Basic orders with a 3px
`--color-PrimaryYellow` `.progress-dot`. Binance's `.reserve-dot-gutter` row class sets
the left padding to 12px and places the dot at `top: 9px; left: 4px` (`right: 4px` with
`.reserve-dot-gutter-right`; rules read 2026-12-19, which rows carry the class was not
observed). Conditional orders get no dot.
`dom/orderbook-order-dots.js` changes both and never changes a row's class or padding,
so prices keep their alignment:

- The native dot is enlarged to 5.6px around its own center with a 1px `--color-BasicBg`
  edge. Binance still decides which rows carry it.
- A level holding a current-symbol conditional trigger price gets a 5.6px
  `--color-PrimaryText` dot (black on the light theme, white on the dark one) 5px after
  its price text: the attribute `data-jh-conditional-trigger` goes on the `<span>` inside
  the price cell, whose `::after` is absolutely positioned. The user chose this place on
  2026-12-19 over the row's right edge and over a ring around the yellow dot in the left
  gutter; both marks can share a row. The price text ends about 70px before the quantity
  text. Binance's theme has no blue or purple token and `--color-TextLink` is a dark
  yellow, so the text color is the one clearly distinct from the native dot. A holding
  price cell without its span raises `orderbook-dots` / `price-cell` once.
- Both dots draw at 0.8 opacity. 2.7.323 drew them 7px at full strength; the user found
  that too prominent and asked for both 20% smaller and fainter (2.7.325, 2026-12-19).
- Trigger prices come from `POST /bapi/futures/v1/private/future/order/open-algo-order`
  with `{algoType: 'CONDITIONAL'}`; `algoStatus: 'NEW'` items of the current symbol
  supply `triggerPrice`. A trailing stop without a trigger is skipped. A changed item
  shape raises `orderbook-dots` / `conditional-orders` once and shows no dots.
- A level holds a trigger by Binance's grouping at the displayed precision: an ask row
  `P` holds `(P − step, P]`, a bid row `[P, P + step)`. Without a readable precision
  no conditional dot is drawn.
- The list is read after the request headers become ready, when the Open Orders count
  changes (debounced 500 ms) and on a symbol change. A successful read is not polled, so
  a trigger edited in place keeps its old level until the count next changes. A row
  observer re-marks levels on each order book render only while the symbol has a trigger.
- A read that gets no answer (timeout, network error, HTTP error) shows no conditional
  dots and is repeated after 10, 20 and 40 s, then every 60 s until one succeeds, only
  while the page is visible (2.7.327). The first account reads of a page load regularly
  hit the then 5 s timeout while Binance's own load held the network (both Macs, 2026-12-18
  to 2026-12-20); NVDAUSDT then showed no conditional dots after a reload until the
  Open Orders count changed. The read waits up to 15 s since 2.7.328 (see
  [Account read timeouts](#account-read-timeouts)).

Strategy27/29/31 transient annotations use the shared SVG overlay and never
enter the native drawing/save pipeline. Native order lines and manual drawings
continue to use the host chart APIs. Live verification must measure new calls
within a defined observation window; accumulated counters alone cannot establish
causality for an earlier browser database stall.

Use the repository Node version:

```bash
nvm use
npm install
```

The expected version is recorded in `.nvmrc`.

If `npm install` appears silent, check whether npm is still downloading tarballs before interrupting it:

```bash
ps -axo pid,ppid,stat,etime,command | rg 'npm install|node .*npm'
ls -lt ~/.npm/_logs | sed -n '1,5p'
```

This repo has worked without a local `127.0.0.1:7890` listener as long as npm can reach `https://registry.npmjs.org/`.

## Commands

For `binance-orderbook-trade` implementation and commit/push preparation, run the
affected checks. The script-level commands are:

```bash
npm run test:binance-orderbook-trade
npm run build:binance-orderbook-trade
npm run check:binance-orderbook-trade
git diff --check
```

The build command rewrites `scripts/binance-orderbook-trade.user.js` from `src/binance-orderbook-trade/index.user.js`.

Include affected shared-contract and integration checks when the change crosses
script boundaries. Full-suite release validation and reuse of passing local
results are defined in `.agents/skills/userscript-release/SKILL.md`.

Test work also follows [Behavioral Test Policy](test-policy.md). Prefer executable
entry-to-outcome scenarios over source-text assertions for runtime behavior;
retain metadata, generated-artifact, and module-boundary contracts. Test changes
must pass `npm run lint:tests` in addition to the affected behavior checks.

## Layout

```text
src/binance-orderbook-trade/
  index.user.js
  core/
    cancel-orders.js
    continuous-ladder.js
    decimal.js
    depth-profile-book.js
    binance-native-depth-source.js
    depth-profile-session.js
    ladder-plan.js
    orderbook.js
    quantity.js
  dom/
    account-orders.js
    depth-profile.js
    trade-form.js
test/
  unit/
    binance-orderbook-trade/
  dom/
    binance-orderbook-trade/
  fixtures/binance-orderbook-trade/
  helpers/
scripts/
  build-userscript.mjs
  binance-orderbook-trade.user.js
```

## Module Boundaries

`core/` must stay browser-DOM-free. Put deterministic logic here:

- decimal normalization and exact arithmetic
- quantity allocation and step-size rounding
- cancel-order text evidence
- orderbook display-step inference
- public depth snapshot/diff synchronization and bounded reconnect lifecycle
- ladder action specs

`dom/` contains DOM traversal and selector logic that can run under jsdom fixtures:

- bottom account-orders tab detection
- active current-orders pane detection
- vertical depth-profile host discovery and canvas rendering
- trade form tab and action button filtering

`index.user.js` owns side effects:

- Binance page reads and writes
- event listeners
- real clicks
- fetch interception
- storage
- panel rendering
- async execution flow

## Strategy 29 Boundary

Bollinger detection and chart annotations belong to the independent Strategy29
script; see `docs/binance-strategy29-bollinger-development.md`. The orderbook
publishes only its live boolean drawing-busy predicate and retains shared
pre-action marker-save drains. It does not run a strategy detector or chart poll.


## Vertical Depth Profile

The optional depth profile is a userscript-owned canvas beside the TradingView price axis. It does not clone Binance's native Depth React component. A feature-gated adapter reads the active TradingView main pane height and maps each depth price through the pane's current price scale, including logarithmic and inverted modes. The divider uses Binance's latest visible trade price rather than the order-book midpoint so it follows TradingView's live-price line. If that contract is unavailable or invalid, the profile fails closed instead of falling back to an approximate scale. Binance Basic and native Depth modes do not expose the verified coordinate contract, so the profile is hidden in those modes.

The geometry adapter checks the native `hasModel()` contract before reading pane heights or panes. The main pane's height comes from that pane's own `getHeight()`, not `getAllPanesHeight()`: while TradingView maximizes a pane (double-click), `getAllPanesHeight()` keeps reporting the stored pre-maximize layout, so its height no longer matches the price axis and the profile would disappear. A missing readiness API or not-yet-created model returns `null` through the existing not-ready geometry lifecycle, avoiding first-refresh `Value is null` errors without catching pane errors or adding delays.

Every synchronous depth render creates a fresh geometry snapshot. Its 13-step inverse coordinate search memoizes native coordinate-to-price samples by the exact numeric coordinate, shared across that render's levels and initial validation samples. Search branches, precision, pixel-row ownership and cumulative quantities are unchanged. No sample survives into the next geometry, so zoom, logarithmic/inverted mode, and native scale changes are resampled. This removes repeated native calls at shared search-tree nodes without adding timers or caching depth prices/results. Invalid initial samples still reject the geometry; invalid intermediate search samples still throw.

Host synchronization passes its already-validated geometry directly into the
synchronous paint. A separately scheduled render still obtains a fresh geometry;
no snapshot is retained across frames or scale changes.

The userscript installs `core/binance-native-depth-source.js` at `document-start` and passively observes the native `/fapi/v1/rpiDepth?limit=1000` response and `{symbol}@rpiDepth@500ms` messages. It preserves Binance's original `fetch` result and WebSocket instances and never opens a second depth connection. `core/depth-profile-book.js` applies the observed `lastUpdateId`, `U`, `u`, and `pu` sequence contract and treats quantities as absolute values; zero removes a price level. The first buffered event may connect to a snapshot either by covering `lastUpdateId` within `U..u` or by naming that exact snapshot ID in `pu`; every later non-stale event must name the preceding event's `u` in `pu`. The profile keeps every active price accumulated from the native stream and defers pixel-row aggregation to rendering, so distant levels are not discarded by the snapshot limit. Rendering remains sparse: a row is painted only when at least one real price level maps to that chart pixel. `core/depth-profile-session.js` only subscribes the active symbol to that page-owned source. Each observed snapshot request resets the book, and only the latest request's response or failure may apply (a newer request with an unsupported contract also supersedes earlier ones and discards the book; its failure stays visible, through stream updates and socket reconnects, until the next snapshot request starts); overlapping requests can settle out of order, and a superseded older snapshot would otherwise turn the next continuous event into a false gap. A sequence gap waits for Binance's native resynchronization instead of issuing a userscript-owned retry request, while a changed native RPI contract fails the profile explicitly without blocking Binance's own request.

The session must stop and invalidate old work on symbol change, non-trading routes, hidden documents, and `pagehide`. The overlay canvas uses `pointer-events: none`; only its compact collapse control may receive pointer input. Do not connect this visualization book to ladder pricing or any trading decision.

Live observation on 2.7.282 (EVAAUSDT tab, 2026-12-04, read-only through CDP Network and a 100 ms status sampler). Changing the native orderbook precision, including two changes about 0.6 s apart, sent no `rpiDepth` request and the profile stayed ready. Each in-page contract switch through the page's own links sent `rpiDepth?symbol=<SYMBOL>&limit=1000`, and Binance sent a second snapshot for the same symbol about two seconds later. The first EVAAUSDT snapshot twice produced `Depth snapshot gap` (snapshot `lastUpdateId` below the first update's `U`); the profile showed `重新同步深度`, and Binance's own second snapshot made it ready within about two seconds. Switching between EVAAUSDT and BTCUSDT every 250–350 ms overlapped requests for both symbols, including two EVAAUSDT requests in flight together, but responses arrived in request order. An older snapshot response arriving after a newer one, the case the snapshot request token rejects, was not observed in four rounds and is covered offline, as is the buffered-replay gap path. The profile returned to ready after every switch.

The native source still validates and applies every depth increment while no
display is subscribed. It releases its sorted profile when the last subscriber
leaves and materializes the latest book once when a subscriber returns. Duplicate
update IDs pass the same payload validation but do not rebuild or repaint an
already-ready profile. A valid repeat still restores readiness after a transport
interruption. Failed or resynchronizing books cannot become ready merely because a
new display subscribes. A sequence gap found while replaying the updates buffered
before a snapshot discards the book like a gap in a live update, so a later repeat
cannot mark a book with missing updates ready; only the next native snapshot can. Each materialization owns one fresh level array per side,
so later updates never mutate an earlier delivered profile. The UI may retain its
last delivered snapshot while hidden; the source does not build additional
display copies until a consumer subscribes again.

For an active display, each symbol schedules at most one native animation frame
to sort and publish the latest book. Every incoming message still validates and
updates the book immediately; frames coalesce display snapshots, not market data.
Protocol and sequence failures cancel pending publication immediately. Last
unsubscribe, snapshot reset, socket close, sequence reset, and restore also cancel
pending frames. A returning subscriber can synchronously materialize the latest
ready book even while animation frames are paused. Geometry is validated when the
display snapshot is built; a temporary empty side that recovers within one frame
does not render an intermediate empty profile. This book remains display-only.

The existing `nativeDepthState` diagnostic separates `bookBidCount` and
`bookAskCount` from the materialized profile's `bidCount` and `askCount`.
`profileBuildCount`, `profileUpdateId`, and `subscriberCount` expose fixed-size
work counters without triggering a sort, a fetch, or retaining update history.

Compact depth labels are painted inside the existing 132px canvas. Each pixel row
keeps its largest cumulative quantity for the bar and separately sums all real
level quantities for its label, retaining the full minimum-to-maximum price band.
Labels identify band quantities in the native book's units, not cumulative totals
or changes over time. Candidates must add at least 8 CSS pixels of depth at the
current visible scale; larger quantities win, with at most two labels per side.
Both sides share collision checks against other labels, the latest-trade divider,
the collapse control, and visible status text.

Each label uses 11px text, a 16px height, and its measured width up to 88px. Price
and compact quantity are shown when they fit; a long price band uses quantity
alone instead of truncating it or pretending it belongs to a single price.
Quantities use up to three significant digits and omit repeated asset names.
Labels stay within the canvas, follow inverted scales, and are omitted when no
space remains. They repaint and clear with the depth bars without adding DOM
nodes, listeners, timers, or cross-frame state.

## Symbol Identity

`src/shared/binance-symbol.js` owns the Binance identifier character contract:
Unicode letters, numbers, and underscores. Wire symbols remain uppercase and
must match completely; whitespace, separators, or a trailing newline are invalid.
The route retains its three-code-point minimum and percent decoding. The depth
book, session, snapshot, and lowercase native stream use that same character set.
Chinese names, one-character assets such as `4USDT` and `WUSDT`, and numeric
prefixes such as `1INCHUSDT` and `1000PEPEUSDT` keep their full identities.

Open-order scope reads preserve symbol-cell boundaries before scanning text.
Every identified visible row must contain a complete contract, optionally followed
by the known `永续` or `Perp` label; an unidentified row aborts the read instead of
being removed from the evidence. Bare contracts are accepted only as complete
lines. Timestamp parsing is local to an adjacent `HH:mm[:ss]`, never a reason to
equate different numeric-prefixed contracts. Row matching compares the complete
contract, so `龙虾BTCUSDT` cannot match `BTCUSDT` or `龙虾USDT`.

## UI Localization

### Cancellation dialog dependency alerts

The native current-symbol cancellation flow requires a recognized question and
exactly two visible actions with one primary button. On 2026-11-28 two open futures tabs loaded different Binance builds. The
[current header](https://bin.bnbstatic.com/static/chunks/63805.afeaaa36.js)
opens a [counted confirmation](https://bin.bnbstatic.com/static/chunks/17106.e61df931.js).
For filtered Basic orders its question includes the order count and display
symbol. The script requires that symbol to equal the contract captured before
the native click. Conditional, unfiltered and other-symbol counted questions
cannot identify this cancellation. A shared title alone cannot identify it either.
See the [Chinese](https://bin.bnbstatic.com/api/i18n/-/web/cms/zh-CN/futures-ui)
and [English](https://bin.bnbstatic.com/api/i18n/-/web/cms/en/futures-ui)
`futures-trade-openOrder-cancelAllSymbolBasicOrdersMsg` resources.
The [other active build](https://bin.bnbstatic.com/static/chunks/17106.1a8e8dea.js)
uses the static Basic or generic question from trade-ui.

Binance inserts its `bn-modal-wrap` with `visibility: hidden` and makes it visible
about 90 ms later through CSS alone, without a DOM mutation (leverage modal,
2026-12-03). A user cannot click the hidden dialog, so the click handler's own
inspection still sees the visible dialog. Live automation must wait until the
dialog is visible before clicking: on 2026-12-03 a programmatic confirm sent
2 ms after insertion cancelled the order but produced `dialog-not-observed`
with zero visible candidates.

Panel cancellation and continuous-close cleanup allow five seconds for the first
recognized dialog to become visible. The deadline does not limit manual confirmation
once the dialog is recognized. Unrecognized copy or a missing dialog at the
deadline means tracking failed, not that Binance failed to cancel orders:
the user may already have confirmed the native dialog. Report an unknown result
and ask the user to check open orders. Invalid action structure retains the
existing refusal to handle the dialog. Neither condition retries cancellation,
confirms the dialog, or infers success from an empty order list.

Both failures report to the persistent dependency alert under `cancel-dialog`,
once per reason per page. The tooltip distinguishes `dialog-not-observed` from
`dialog-structure`, explains possible provider changes or late appearance, and
retains structural counts (including nested modal wrappers and titles; these
are not a count of distinct dialogs). If an unrecognized candidate disappears
before the deadline, a later empty shell cannot overwrite a sample with visible buttons.
Only the first four candidate action
counts are retained. No modal content, input values, or account payloads are
captured. Later task status changes do not clear the warning; page reload does.
Normal user dismissal, successful cancellation, lifecycle interruption, and
chart preparation failure do not produce this dialog-specific alert.

### Localized panel copy

The userscript UI supports exactly `zh-CN` and English. Resolve the locale from the first Binance pathname segment: `/zh-CN/...` uses Chinese, while `/en/...`, other locales, and locale-less futures paths use English. A Binance SPA language switch must rebuild only the userscript panel; it must not abort a ladder, cancel, single-order, or account-rebalance task, and it must not reset the active symbol-mode-precision profile.

Keep script-owned UI copy in `contracts/panel-copy.js` as paired `localizedText(zhCN, en)` values. Status and error messages that are still authored as Chinese strings (thrown errors, message factories, result and fallback messages) reach the UI through `localizeKnownUiStatus`: add each new one to `LOCALIZED_STATUS_EXACT`, or to `LOCALIZED_STATUS_PATTERNS` when it interpolates values, with interpolated script labels in `STATUS_TERMS_EN`. `test/unit/binance-orderbook-trade/status-localization-coverage.test.js` fails for any such message that would render as Chinese on an English route. Dynamic status formatters must retain both languages until render time so current order, round, and cancellation counters survive a locale switch. Raw technical exceptions, Binance response messages, error codes, and native `TypeError` text stay unchanged so they remain copyable for diagnosis.

The locale primitives (`localizedText`, `formatLocalizedText`, `resolveUiLocaleFromPathname`, and related helpers) live in `src/shared/ui-locale.js`, which all six Binance scripts import. Only the orderbook bundles `contracts/panel-copy.js`, so its copy map can change without touching the other installers. A change to `src/shared/ui-locale.js` affects all six generated artifacts; bump their source metadata and rebuild them together.

Run `npm run lint:ui-copy` for status changes. CI rejects direct unpaired text or
titles at `setLadderStatus` and `setAutomaticUsdtRebalanceStatus`, including
templates, concatenation, conditional branches, and localized compositions with
raw authored words. Existing dynamic formatter returns and external diagnostics
still require behavioral review: the rule does not infer arbitrary variable or
function dataflow. Add observable `zh-CN` and English assertions, including
retained text/title after a SPA locale switch, for a new status workflow.
See [the localization audit](binance-ui-localization-audit.md) for coverage and
the remaining historical gaps.

Do not merge this contract with `contracts/binance-page-text.js`. `BINANCE_PAGE_TEXT` recognizes Binance-owned DOM in every supported page language; `PANEL_COPY` and localized status values render userscript-owned UI in the current two-language contract.

## Testing Strategy

Prefer unit tests for pure business logic. Add or update tests before moving logic into `core/`.

Use DOM tests when behavior depends on Binance-like markup. Fixtures should be minimal and targeted; avoid copying full production HTML.

Current important test coverage:

- decimal and quantity exactness
- ladder quantity allocation
- current-symbol cancel evidence
- orderbook display-step inference
- ladder action direction mapping
- account order tab scoping
- `aria-controls` pane-id collision protection
- trade action button scoping and own-panel filtering

## Generated Artifact Rules

After build, inspect the generated userscript when changing build behavior:

```bash
sed -n '1,40p' scripts/binance-orderbook-trade.user.js
```

Required properties:

- metadata block at the top
- one `==UserScript==` block
- preserved `@updateURL` and `@downloadURL`
- readable, non-minified output
- generated `@version` matches `src/binance-orderbook-trade/index.user.js`

## Continuous Close Reduce-Only Recovery

A continuous close round handles `90802022` only when one settled native JSON
response reports `success=false`, its parsed code is `90802022`, and no successful
or additional response was captured. Toast text alone never authorizes recovery.
The first rejection establishes an authoritative same-symbol, same-side position
quantity baseline. Recovery waits the existing three-second readiness cooldown
and reads that quantity again. Confirmed flat ends normally. A strict decrease
permits rebuilding without cancelling.

A quantity above every quantity the round has read is closed too, as the next
ordinary round would close it (2.7.328). Reduce-only orders cannot open a
position, so such growth comes from the user's own opening orders filling. It
rebuilds the plan with the larger quantity without cancelling, logs
`只减仓恢复期间持仓增加 <from> → <to>`, and grants one more replacement at that
quantity. A read that only returns to an earlier, higher level is not growth,
so alternating position reads still end in the no-progress stop below. Until
2.7.327 any increase stopped the round: on 2026-12-20 a RESOLVUSDT continuous
close-short stopped at round 104/105 with `目标方向持仓增加` while the price
rose through the user's open-short ladder.

An unchanged quantity permits one confirmed replacement through the existing
current-symbol, same-close-direction Basic-order workflow. Before selecting
orders to cancel, rebuild the complete ladder plan using the confirmed quantity
and the latest valid DOM closeable quantity. Fills may have reduced the position
before the first recovery read, so unchanged reads do not make the rejected
plan's original total a valid cancellation target. The usual quantity rules and
automatic level reduction apply to this fresh plan. Rejection after that
replacement triggers another cooldown and position read, not another immediate
replacement. If the position still has not decreased, recovery ends with the
native error and a no-progress explanation. Further replacements require a strict
decrease in authoritative position quantity or growth above its highest read. Submissions and cancellations do not
count as position progress. The guard lasts for the whole active round.

Planning for cancellation does not reset submission progress. Initialize the
new plan's counters only when its execution starts; preflight, cancellation, or
post-cancellation planning failures retain the previous partial count and the
cumulative confirmed submissions. After cancellation, wait and reread the
position before building the execution plan, including a normal finish when
the position has become flat.

After matched HTTP cancellation responses and terminal account events confirm
enough released quantity, continuous recovery proceeds to its existing cooldown
and authoritative position read. It does not wait for the Basic list to remove
the IDs: Binance consumes account events separately when updating that list,
so even its source data can retain a terminal order. The removed 6.5-second
list check could therefore stop a fully confirmed cancellation.

The active continuous task remembers each confirmed cancelled identity across
rounds. Exclude those identities before selecting replacement quantity or
ranking capacity-recovery candidates. A remembered identity never contributes
released quantity to a later batch. An order ID reappearing with a different
symbol or client order ID ends the task, including during capacity recovery;
it cannot enter the outer retry loop. The identity map ends with the task. A
single click keeps its own map for its one round, shared by the close preflight
and capacity recovery, so a row the preflight cancelled or saw end is never
counted or clicked again by that click's capacity recovery.
Window alignment and all pre-click identity checks still apply when selecting
new cancellation targets. Ordinary replacements keep their existing list
synchronization check; ordinary DOM waits remain event driven.

Near the tail of a close, a selected order often fills between selection and its
click. If a selected order is neither among the current Basic rows nor in the
native list's complete committed data during reduce-only recovery, the batch ends
without clicking further targets and without counting that order as released
quantity (an order that is committed but not rendered still stops the task): absence alone cannot prove the quantity
was freed, because an external order may have replaced it. The runner then waits,
rereads the authoritative position and rebuilds, so a fill continues the task,
while an unchanged position followed by another rejection stops with the existing
no-progress explanation. On 2026-11-10 the previous rule (any missing target is
terminal) stopped a JCTUSDT continuous close at round 624/628 with
`无法确认待替换订单`. The step status reads `待替换挂单已成交或消失，重新核对持仓`.
Ordinary replacements keep stopping on a missing target.

The order can also leave the book after its click, so its cancellation is rejected
(live: `90802011`, `-2011` "Unknown order sent") and no matching success receipt
exists. During reduce-only recovery, and in the single-close preflight below, an
unconfirmed cancellation then waits up to 3 seconds for the account stream to
report that exact order (symbol, order ID and client order ID) ended: `FILLED` for
its whole preflight quantity, or order status `EXPIRED`, `EXPIRED_IN_MATCH` or
`CANCELED` (Binance's [user data stream](https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/user-data-streams.md)
lists both expiry statuses; expiry reason 4 is an order "knocked out by another
higher priority RO" order, the reduce-only competition). Only the identity and the
status decide an expiry or cancellation; the execution type and quantity are not
relied on, because nothing is counted as released. These statuses are terminal, so
the page keeps the latest 200 trusted terminal frames and each batch starts from
them; a frame that arrives before the batch, or before the rejection, also counts.
Every unconfirmed cancellation logs the frame's `x`, `X`, `er`, `q`, `z` and `T`.

Live evidence (BTCUSDT, 2026-12-06, user-authorized far-from-market close-short
orders on a 0.004 BTC short, no fills): four 0.001 orders at 38,000 to 38,300
reserved the position; a new order at 39,000 was accepted and in the same
millisecond the 38,000 order's frame read `x: "EXPIRED"`, `X: "EXPIRED"`, `er: "4"`,
`z: "0"`, with the same `s`, `i`, `c` fields as NEW, CANCELED and FILLED frames
(plus `R: true` for reduce-only). A new order at 37,000, below every reserving
order, was rejected with `code: "90802022"` (a string) and `success: false`. A
native row cancel of the 38,100 order held at the request stage while a 39,100
order expired it was answered `{"code":"90802011","message":"撤单失败，该委托单已经被撤销或者成交，请刷新您的委托列表","data":null,"success":false}`;
the EXPIRED frame arrived before that response. A single-row cancel opened no
confirmation dialog, and the place-order response's `clientOrderId` equals the
frame's `c`. With that evidence the
batch ends like a vanished target: nothing is counted as released, a timed-out
request still in flight is no longer awaited (the filled order has nothing left
to cancel), and the runner rereads the position with the same status
`待替换挂单已成交或消失，重新核对持仓`. A partial fill, a foreign
identity, or no frame keeps the existing stop `未收到匹配的成功撤单回执，已停止重新挂单`.
On 2026-11-10 a JCTUSDT continuous close stopped that way at round 202/204 while
its last four close orders filled in the same second and the position reached
zero. Every unconfirmed cancellation logs `Cancellation not confirmed` with the
order ID, the first observed reason (`request not dispatched`, `HTTP <status>`,
`response code <code> status <status>`, `response for another order`, `no
response <error>`, `unreadable response <error>`, `multiple requests`, `response
timeout`, `account event timeout`) and the ending frame's fields, or `null`.
Ordinary replacements stop on an unconfirmed cancellation even with a fill frame.

Recovery rebuilds use the smaller of the confirmed API position quantity and the
latest valid DOM closeable quantity. Missing DOM quantity never falls back to the
API amount. Symbol, direction, precision, and option context stay pinned to the
active round. Cancel, position-read, context, and unconfirmed-submit errors during
this recovery are terminal and cannot inherit unrelated continuous retry policies.
Changing the orderbook precision or the ratio, order count or gap is never a
recovery failure. Outside recovery these changes already end the round with
`precision_changed` / `options_changed` and the session continues with the new
settings after its cooldown. Inside recovery (after a `90802022`, while it rereads the
position, waits, rebuilds or places the plan) the runner wraps other errors as terminal
`CloseLadderRecoveryError`s so a failed recovery step cannot be retried by the
session; the two panel-setting kinds pass through unwrapped, and the rebuild reports
an option change as `options_changed` too. A replacement result is evaluated before
the context: a failed replacement (for example an open native dialog or an
unconfirmed receipt) stays terminal even if the settings also changed. The
cancellation adapter returns `settings_changed` with the original error only when its
scope check raised the change, which happens before a click or after the previous
click was confirmed, so no cancellation outcome is unknown; confirmed identities are
recorded before that check. On 2026-11-11 a JCTUSDT continuous
close stopped at round 176/184 with `执行中价格精度已变化，已停止` because the change fell
inside that window; outside it the same change continued the session, which is why
the stop looked intermittent. Symbol or mode changes and failed recovery steps still
end the session. The taker share is read once per round and is not checked at all.

Once reduce-only recovery begins, the executor disables max-open-orders capacity
recovery too, so a later `90802025` cannot trigger a separate batch of cancellations.
Ordinary single-round clicks and OPEN ladders retain their existing replacement
contract. No additional API or DOM cancellation path is introduced.

## Ladder Defaults

A contract without saved ladder options starts on these defaults, each tab on its own:

| Tab | Taker | Ratio | Orders | Gap | Precision |
| --- | --- | --- | --- | --- | --- |
| Open | 20% | 2% | 5 | 7 | second native option |
| Close | 50% | 0.3% | 5 | 7 | second native option |

Changes made while the contract has a position are saved as usual. Once the position
API reports the contract flat in both directions, its saved ladder options at every
precision and its saved precision are removed for both tabs, so the defaults apply
again. The stored quantity multipliers and the direction are unchanged.

- `jh_binance_position_seen:<SYMBOL>` records that the contract had a position. The flat
  check that restores the defaults removes it, so options changed while flat are kept
  until another position has closed. Because the mark is stored, a position closed
  during a reload, on another contract's page or on another device restores the
  defaults at the next check of that contract on this browser.
- The check runs when the account position count is first read or changes and when the page
  switches contract, in either trade mode. A close ladder's own position reads also set the mark.
- A read that times out, fails on the network, or still shows a position while the native
  counter is already zero is repeated once after 3 seconds. An HTTP error is not repeated.
  The repeated read never resets the leverage, which the user may have set meanwhile.
- Nothing is restored while a ladder, single-order or cancellation task runs, because an
  ordinary ladder stops when its options change. After the task the position is read
  again: an open ladder may have built a new position, and then its options are kept. A
  tab whose options changed during that wait, or before an unusable read was repeated,
  keeps all of them; the other tab restores. Visiting another contract keeps the wait.
- Options, including taker, are saved per precision, so a precision without saved options
  shows the defaults even when another precision of the contract has saved ones. The
  quantity multiplier is also saved per precision: its stored values are untouched, but a
  restored precision shows the multiplier saved for that precision.

## Order Type Tabs

The user's layout is four fixed entries, `限价 | 条件委托 | 市价 | 只做 Maker ▾`
(2.7.314; 2.7.313 hid Limit in the menu, which made the row change between three and
four entries) (`dom/order-type-tabs.js`). Binance's order form has `LIMIT` and `MARKET` tabs and one
slot tab whose menu picks Conditional, Trailing Stop, Post Only, TWAP or Scaled; the slot
shows the type last picked there and carries its `data-tab-key`. So once a conditional
order was placed, Binance shows no Post Only tab. The menu opens on hover only (React
derives it from `mouseover`/`mouseout`; a click on the trigger does nothing), is portaled
to the body, and its listbox has the ID named by the slot combobox's `aria-controls`.
Options carry stable test IDs (`conditional`, `trailingStop`, `postOnly`,
`ordertype_twap_login`, `ordertype_scaled_login`). A picked option takes effect within
about 50 ms and Binance closes the menu. The menu opens on a Binance timer: two to three
seconds in a visible tab, 2.5 s and 14 s in a hidden one, where Chrome throttles timers;
picking worked in both. The wait is ten seconds. Verified on 2026-12-18.

- The script inserts a `条件委托` button (Binance's own tab classes, not `role="tab"`, so
  account-order tab searches ignore it) between `LIMIT` and `MARKET`. It picks Conditional
  in the menu, which no longer offers it; every other menu option stays native.
- While the slot holds Conditional, it reads `只做 Maker` in the inactive color without the
  selected-tab underline (Binance's `::after`, shown by opacity; 2.7.316, before which both
  the button and the slot were underlined) and a click on it picks Post Only in the menu instead of reselecting Conditional. The slot keeps
  Conditional after the user selects Limit or Market, so this follows the slot's own
  `data-tab-key`, not the selected type (2.7.315; before, the row showed Conditional twice
  after switching from Conditional to Market).
- In this row only (the tab list carries `data-jh-order-type-tabs`), the selected-tab underline
  is 24px wide in `--color-PrimaryYellow` instead of Binance's 16px `--color-BtnBg` bar
  (`#FCD535`, read 2026-12-19), which the user found too faint (2.7.325). Limit and Market
  are 28px wide, so the bar still fits under them.
- A slot holding Post Only shows the short `只做 Maker` label (CSS only; the native
  `只做Ｍaker (Post Only)` text stays in the DOM for the Post Only checks). With the native label
  the selected slot was 125px wide and the row 285px in a 250px list, so Binance's list scrolled
  and hid Limit; with the short label it is 90px and the row fits (NVDAUSDT, 2026-12-18, measured
  with Limit, Market and Post Only selected).
- Ladders that need Post Only pick it in the menu when no Post Only tab is visible.
- An orderbook click on Conditional places a market conditional order (see Conditional
  Orderbook Click), and on Market a market order (see Market Orderbook Click). A click on any
  other type than Limit, Post Only, Market or Conditional places nothing and reports
  `单击下单未执行：请先切到只做 Maker、限价、市价或条件委托`; it does not switch the type. No selected
  order-type tab counts as such a type, not as Limit.
- A Market tab outside a tab list, or a list without Limit or the slot, still unrecognized
  three seconds later raises the `order-type-menu` dependency alert, so one partial React
  render does not. A slot or menu option not found when switching raises it at
  once; the ladder then stops with `只做 Maker 未生效`. Each reason is reported once. A menu
  that does not open in time only fails that switch: it is a slow page, not a changed
  dependency.
- A click on `条件委托` while Conditional is selected does nothing, so a conditional draft
  is kept.

### Conditional Orderbook Click

By the user's decision (2026-12-18), manual orders are Post Only, Conditional or Market. While
the form is on Conditional, a trusted orderbook price click places one market conditional
order triggered by the last price at the clicked price, with the panel's action (open: the
stored side; close: the usual close-action resolution). Inside the shared account lock it:

1. refuses while the form's `止盈/止损` switch is checked (`请先取消勾选止盈/止损`), because the
   click never sends attached orders;
2. picks `市价` in the price-type select and `最新` in the trigger-type select through Binance's
   own selects (click the `.bn-select-trigger`, pick the option of the list named by the
   combobox's `aria-controls`, wait until the select shows it), only when they show something
   else. The two selects have no stable IDs; each is recognized by the value it shows, outside
   the order-type tab list. Their labels are the zh-CN ones observed live; English labels are
   unobserved, so an English form raises the alert rather than guessing;
3. writes the trigger and quantity with the controlled-input synchronizer into a form that has
   exactly one `triggerPrice-` input, no `limitPrice-` input (matched by id only; the
   inputs' labels and placeholders were not recorded live) and one disabled `marketPrice-`
   field, then re-checks the symbol, mode, precision, selected type, both selects and TP/SL
   before clicking the action button.

The quantity is the multiplier times a market minimum: `MARKET_LOT_SIZE` minimum and step, and
for an opening order raised to 102% of `MIN_NOTIONAL` at the lowest of the trigger, the best
bid and ask, and the page mark price (Binance's placement-time notional basis for
STOP_MARKET is unverified, so it must pass at any of them). A closing order is reduce-only and
has no notional floor. Missing rules, an unreadable mark price or a quantity off the market
rules refuse the click with the taker reason (`单击下单未执行：…`). The panel's quantity line
shows the Market click's quantity (see below), which the trigger can only raise: its title says
so, since the panel cannot know the trigger before the click.

Since 2.7.320 the panel sizes Market and Conditional forms like their clicks (market lot rules,
102% of `MIN_NOTIONAL` at the lowest of best bid, best ask and page mark price), and shows
`无此合约规则` when the market lot or notional rule is missing, as the click refuses then. Its
rule lookup for Limit and Post Only is unchanged and still serves ladder planning. When the
limit price field is empty, the panel's reference price is the page mark price, read from the
ticker as for taker orders. Before 2.7.320 it read `#__APP_DATA` under the bundle route id
`bd56`; on NVDAUSDT (2026-12-18) the mark price sat under other route ids, so Market and
Conditional panels showed the bare `0.01` while the click sent `0.04`.

The fetch interceptor checks the request before it leaves the page. A conditional capture
accepts only `POST /bapi/futures/v1/private/future/order/algo-order` whose keys are exactly
those of the live body (open: `symbol, side, positionSide, quantity, newClientOrderId,
workingType, priceProtect, algoType, orderType, clientAlgoId, triggerPrice`; close adds
`timeInForce`), with `algoType CONDITIONAL`, `orderType` STOP_MARKET or TAKE_PROFIT_MARKET
(Binance picks it from the trigger's side of the last price), the clicked symbol, hedge-mode
side and position side, decimal-equal quantity and trigger (a string), `workingType
CONTRACT_PRICE`, a boolean `priceProtect`, `timeInForce GTE_GTC` when closing, and nonempty
client IDs. Any other body, and a place-order request during a conditional capture, or an
algo-order request during a Basic order capture (single click, maker or taker), is blocked
and the click or ladder stops with `下单请求与计划不一致（…），已拦截并停止` after the request-start
wait; the blocked body stays refused for 60 seconds. Acceptance requires HTTP
200, `success true`, no error code, `data.algoStatus NEW` and the request's own
`clientAlgoId`. The status reads `单击条件开多已提交 · 触发 80.9 × 0.07`.

Live evidence (NVDAUSDT, hedge mode, 2026-12-18; two test orders placed and cancelled with the
user's consent): the native submit is a `fetch` whose initiator is the userscript's wrapper, so
the interceptor sees it; no confirmation dialog appeared. Open long:
`{"symbol":"NVDAUSDT","side":"BUY","positionSide":"LONG","quantity":0.05,"newClientOrderId":"web_coin_…","workingType":"CONTRACT_PRICE","priceProtect":true,"algoType":"CONDITIONAL","orderType":"STOP_MARKET","clientAlgoId":"web_algo_coin_…","triggerPrice":"201.36"}`
answered `code "000000"`, `algoStatus NEW`. Close short: the same keys plus
`"timeInForce":"GTE_GTC"`, no `reduceOnly` field, answered `reduceOnly: true`.

Installed 2.7.317 was checked on NVDAUSDT the same day with trusted clicks at precision 1, each
order cancelled from the Conditional list right after (no dialog, no dependency alert). Open mode,
form on 限价: a click on the 123 bid (last price about 134) switched the price type to 市价, kept
最新, and sent `side BUY, positionSide LONG, quantity 0.05, orderType TAKE_PROFIT_MARKET,
triggerPrice "123.00"` (the page formats the trigger to the tick; it compares equal), answered
`algoStatus NEW`; status `单击条件开多已提交 · 触发 123 × 0.05` while the panel showed 0.04 (the
Limit-rule figure). Close mode on a short: a click on the 145 ask sent `side BUY, positionSide
SHORT, quantity 0.01, timeInForce GTE_GTC, orderType STOP_MARKET`, answered `reduceOnly: true`,
listed as 只减仓 是. On 限价 the form also shows a time-in-force select (`GTC`), which 市价
removes. Not observed: a rejection body, an English form. Selects that change their structure
raise the `conditional-form` dependency alert; a list that does not open or a pick that does
not show within one second fails only that click.

### Market Orderbook Click

By the user's decision (2026-12-18), while the form is on Market a trusted orderbook price click
places one native MARKET order with the panel's action; the clicked price only starts it. The
form stays on Market. Binance's own orderbook click does nothing on Market (NVDAUSDT,
2026-12-18: the form, its quantity and the selected type were unchanged and no request left).

- **Quantity:** the multiplier times the `MARKET_LOT_SIZE` minimum; an opening order is raised to
  102% of `MIN_NOTIONAL` at the lowest of the best bid, best ask and page mark price, as for
  taker orders. A closing order has no notional floor. The same refusals as for Conditional
  apply (`单击下单未执行：…`). The panel's quantity line shows the same quantity a click sends.
- **Form options:** the live Market form shows `滑点容差` in both modes and `止盈/止损` only when
  opening (both `[role=checkbox]` with `aria-checked`). The mode's checkboxes must each be found
  exactly once, or the `market-form` dependency alert is raised and the click stops
  (`未识别市价单表单选项，已停止`); a checked one refuses the click (`请先取消勾选滑点容差`). The
  check runs before the quantity is written and again before the submit click.
- **Request:** the capture expects `kind marketClick`. Its body keys must be exactly those of the
  live body (`symbol, type, side, positionSide, quantity, newClientOrderId, placeType`, the same
  for opening and closing), with `type MARKET`, the clicked symbol, hedge-mode side and position
  side and a decimal-equal quantity; anything else is blocked like the conditional body. The
  client order ID is registered for account-stream evidence.
- **Outcome:** a clear rejection (one settled 2xx JSON response with `success false` and a
  definite code) is reported as such. A dialog that appeared while no request left the page holds
  the order and is never confirmed (`下单后出现确认弹窗，未自动确认，已停止`); if the user confirms it
  later, Binance places it with the written quantity. Any other failure may have created the
  order: after a sent request the script waits up to five seconds for a trusted account-stream
  frame with its client order ID and then reports it submitted; otherwise the original
  unconfirmed error stands. A request that never started is reported with that error, never as
  "not placed".
- **Holds:** after any unknown outcome, further market clicks on that symbol are refused for 15
  seconds unless the account stream proves the order
  (`单击下单未执行：上一笔市价单结果未确认，请先核对当前委托和历史成交`), because a second market
  order fills at once. When a ladder fails to return the form to Post Only after a taker order,
  market clicks are refused (`单击下单未执行：阶梯吃单后表单停在市价，请先手动选择下单类型`) until
  the user's own click on an order-type tab, the slot, Conditional or a menu option.

Live evidence (NVDAUSDT, hedge mode, 2026-12-18; one 0.04 market long opened and closed through
the native form with the user's consent, no dialog): open
`{"symbol":"NVDAUSDT","type":"MARKET","side":"BUY","positionSide":"LONG","quantity":0.04,"newClientOrderId":"web_coin_…","placeType":"order-form"}`
answered `status NEW`, `reduceOnly false`; close the same keys with `side SELL`, answered
`reduceOnly true`.

Installed 2.7.318 was checked on NVDAUSDT the same day with trusted clicks (no dialog, no
dependency alert, the form stayed on 市价, both options unchecked). Open mode, multiplier 1: a
click on the 135.9 bid sent exactly the native open body with `quantity 0.04` (`0.04 × 1`, ≥ 5 U at
136.14), answered `status NEW`, `reduceOnly false`; status `单击市价开多已提交 · 数量 0.04`. Close
mode, multiplier 4 (raised with `+`): a click on the 136.4 ask sent the same keys with `side SELL,
positionSide LONG, quantity 0.04`, answered `reduceOnly true`, and the long's 可平量 went back to
0.00. The reset button then set the multiplier from 4 to 1 and disabled itself, and the order-type
row fit its 250px list with the short `只做 Maker` label. Not observed: the body with `滑点容差` or
`止盈/止损` checked, an English form, an unknown outcome or a held click.

Installed 2.7.320 was checked on NVDAUSDT on 2026-12-18 after a reload, without orders: the
panel on Market and on Conditional both showed `0.04 × 1 = 0.04 ≥5U @ 135.86`, the size the click
sends, instead of the former `0.01 × 1` from the dead `#__APP_DATA` mark price. Conditional's
title carried the trigger-price caveat. No dependency alert; the form was restored to Market.

## Ladder Taker Orders

The ladder title row reads `阶梯下单 · 吃单` and is followed by `关 / 20% / 50% / 80%`.
The selection is stored per mode, symbol and precision like the other ladder options
(`jh_binance_ladder_{open,close}_taker:<SYMBOL>:<precision>`). It defaults to 20% for
opening and 50% for closing (see *Ladder Defaults*); `关` keeps every ladder order
Post Only. It is read once when a round starts and
is not part of the option context, so changing it never interrupts the running round
and applies from the next one.

Taker count (`core/ladder-taker.js`, computed once on a round's first plan after
auto-fit):
- one-round ladder (open or close): `max(1, floor(orders × ratio))` for any nonzero
  ratio, capped at the order count; three orders give 0/1/1/2 for 关/20/50/80%;
- continuous close: the remainder carries to later rounds in the session
  (`carry += orders × percent`, `count = floor(carry / 100)`), so three orders at 20%
  take one market order about every other round. A ratio change restarts the carry.
  Slots that never reached a click return to the carry when the round ends, but at
  most one owed order is kept, and no round takes more than
  `ceil(orders × ratio)`, so failed rounds never build a backlog of market orders.

Each round sends its taker slots first, using the nearest levels' quantities, then
reprices the remaining levels from the current book and places them Post Only. A
taker slot is the native MARKET order: click the `MARKET` order-type tab, require
positive evidence (selected `data-tab-key="MARKET"` and no visible price input), write
only the quantity, wait for the native action button, click, and confirm through the
shared place-order acknowledgement. The form always returns to Post Only in `finally`
before any error propagates; failing to return stops the task.

Before the request leaves the page, the fetch hook checks the native body. A taker
must be `type=MARKET` with the planned symbol, `side`, `positionSide` and quantity
and carry `newClientOrderId`; a ladder maker must not be `type=MARKET` and must also carry `newClientOrderId`, the identity the round uses to tell which of its makers a replacement cancelled (Binance's order form sets it for every non-conditional order). A mismatch
or unreadable body is rejected locally and stops the task with
`下单请求与计划不一致（<field>），已拦截并停止`.

A taker budget unit is spent before the click. It returns only when no place-order
request left the page (Binance's own reason is reported), when exactly one settled
HTTP 2xx JSON response has `success: false` and a definite error code, or when the
request got a single rate-limited response and no success (the unit then returns to
the session carry, which stays capped at one order). The codes -1000, -1006, -1007 and -1008 leave the
execution status unknown and do not qualify as a confirmed rejection.

Every exchange response to a taker is classified exactly as the same response would
be for a maker. The taker's own stops are limited to the order form: failing to
select the market tab, the market form changing before the click, failing to return
to Post Only, and a dialog holding the order (below). A confirmed rejection rethrows the
maker error (for example `90802022` enters the reduce-only recovery and the slot is
retried once after replacement; `90802025` uses the once-per-round capacity
recovery, releasing the 50 farthest close orders and resending the same market
order, and where makers have no capacity recovery, in OPEN ladders, a single
click's reduce-only replacement attempt and reduce-only recovery, it ends the task). Any other outcome (timeout, 5xx,
several responses, unrecognized result) may have created the order, so the script
first waits up to 5 seconds for a trusted account-stream frame with the request's
client order ID and continues the round if one arrives. Without it, the maker
error is rethrown: HTTP 418/429 waits and resumes continuous close, an unconfirmed
submission (5xx, no response, an unrecognized 2xx) ends the round and continuous
close resumes, and any other failure ends the task. During reduce-only recovery
these errors end the task, as they do for makers. The same slot is never resent
within the round. Because a resumed round's market orders fill at once, accepting a
possible duplicate after an unconfirmed submission costs more for takers than for
makers; the next round still plans from the current position, and reduce-only
orders cannot exceed it.
Binance does return `90802025` for market orders (QUSDT, 2026-11-13).

A dialog that appears after the click while no place-order request has left the
page is holding the order: the task stops without confirming it. Once the request
was sent, a new dialog is ignored as it is for makers. Stop after the request left
the page counts the order as placed and then stops; the form always returns to
Post Only.

Ladder makers now also depend on the native place-order body being a JSON string:
an unreadable body or a maker body with `type=MARKET` is blocked. A blocked body is
refused again for 60 seconds so a native retry cannot reach the exchange.

In OPEN mode a taker slot is first raised, never lowered, to cover 102% of the
symbol's `MIN_NOTIONAL` at the lowest of the current best bid, best ask and the
page mark price, in `MARKET_LOT_SIZE` steps, and the console logs the planned and
sent quantities with the prices. Binance values MARKET orders at the mark price
([USDⓈ-M filters](https://developers.binance.com/docs/derivatives/usds-margined-futures/common-definition):
"Since MARKET orders have no price, the mark price is used"). The mark price is read
from the ticker by its label (`标记价格` on zh-CN, `Mark` on en, both observed on
2026-11-11); exactly one label whose container holds only that label and a number
counts. On JCTUSDT the page value matched `/fapi/v1/premiumIndex` one update late
(about 1–3 s) and differed from the last price by −0.6% to +0.4%; the 2% margin
absorbs that delay. A candidate is a visible label whose nearest ancestor (up to five levels; three were
observed) holds only the label and one value; bare labels such as table headers are
not candidates, and exactly one candidate is required. The value must lie between the
displayed best bid −5% and best ask +5% (the displayed book may be aggregated by a
coarse precision). No candidate or several, or a value outside that band, places the
slot Post Only and raises the `taker-mark-price` dependency alert once with the
counts or the values; a single candidate whose value is a placeholder (for example
`--` while the symbol switches) places the slot Post Only without an alert. If the exchange still rejects the market
order with `90804164` (notional below minimum), nothing was placed: the round's
remaining slots, including this one, are placed Post Only with the reason instead of
failing the round, and that share is forfeited rather than carried to the next round.
The ladder sizes orders at maker prices, which for a short sit above the market:
on 2026-11-11 a 2x JCTUSDT open-short ladder sized each order at about 5 USDT, and
the market order at the bid fell below 5 USDT; Binance's page refused it without
a request (`下单请求仍未返回`). Reduce-only closing orders have no minimum notional
and keep their planned size. Without a readable book or minimum notional the slot
is placed as Post Only. A 2x JCTUSDT open short at 2.7.250 (bid and ask only) was
rejected by the exchange with `90804164`, because the mark price was below the book.

A taker slot is placed as Post Only instead, with
`本轮吃单改为挂单：<reason>` kept on the round's final status (or the wait between
continuous rounds), when the quantity violates
`MARKET_LOT_SIZE` (min, step or max; the max is required; checked after the OPEN
raise), the private account stream is not connected, or an OPEN slot's notional
cannot be checked (`无法按市价核对最小下单金额`). These rule-based skips forfeit the round's remaining
taker slots.

Statistics cover the latest ladder task (a continuous session or one round) and
stay until the next task starts. The `吃单` title tooltip shows four lines: total
taker orders and how many fills were above (long) or below (short) the previous
fill; favorable, unfavorable, flat, no-data and pending counts 5 and 30 seconds
after each fill. The fill price is the FILLED frame's average price; an order that
ends EXPIRED or CANCELED counts as unfilled unless part of it traded, in which case
its average price is used. Favorable is judged for the position, not the single
trade: higher later prices are favorable for longs (also after a close-long sell)
and lower prices for shorts. A continuous session resets the statistics only once
it holds the account lock. Samples read the best price on the
side the order traded against (bid for a sell, ask for a buy) and record no data
when the page is hidden or on another symbol. Per-order detail is logged to the
console with `[TAKER]`.

Live evidence (JCTUSDT, 2026-11-11, one user-authorized 1-JCT market close-long):
the MARKET form has only a quantity input, a slider and an unchecked slippage
tolerance checkbox; no confirmation dialog appeared; the body was
`{symbol, type: "MARKET", side: "SELL", positionSide: "LONG", quantity: 1,
newClientOrderId, placeType: "order-form"}` (hedge mode, no `reduceOnly` field);
the HTTP response was `success: true` with `status: "NEW"`, `avgPrice: "0"` and
`reduceOnly: true`; the account stream sent NEW, then `TRADE`/`FILLED` with `ap`
and `m: false`. The fee was about 0.05% of the notional. One-way position mode was
not observed and is refused by the `positionSide` check.

## Versioning

Bump `@version` in `src/binance-orderbook-trade/index.user.js` when behavior changes, then run:

```bash
npm run build:binance-orderbook-trade
```

Do not bump for docs-only changes.

## Binance Safety Rules

Do not infer trading semantics from stale DOM or old symbol state. Anything involving quantity rules must be derived from the current symbol.

Quantity rules come from `/fapi/v1/exchangeInfo`, which ignores query parameters and returns every USD-M contract (961 rows, about 1.2 MB on 2026-12-04). Each page keeps one table: it fetches the whole table once, validates every row on its own and builds a symbol index before replacing the previous one, so contract switches in the tab need no request. Every caller during a request shares it. Rule fields are validated as raw positive decimal strings without grouping commas; LOT_SIZE `minQty` and `stepSize` are required, and an absent MARKET_LOT_SIZE or MIN_NOTIONAL value stays unknown while a present malformed one invalidates the row. A malformed row affects only its contract: it keeps that contract's last valid rules with their original load time, or reports `此合约交易规则无效` when none are usable. A contract absent from the latest table inherits nothing and reports `交易规则中无此合约`; it is not refetched before the table's next scheduled refresh, and a page reload fetches the table again. A failed request (HTTP error, network failure, invalid JSON or no `symbols` array) keeps the previous table and its load times, logs the failure and retries after a five-second cooldown. After ten minutes a panel render refreshes the table without blocking clicks, which keep using the loaded rules. Rules older than one hour since their own load are unusable, so quantity shows as loading and clicks and ladders refuse to order until a refresh succeeds. A ladder waiting for a rules request stops on Stop; the shared request finishes in the background.

On 2026-12-04 a cold start of the installed 2.7.282 on EVAAUSDT sent one table request, and in-page switches BTCUSDT → ETHUSDT → BTCUSDT → EVAAUSDT in the same document sent none; each contract's minimum, recomputed from the live table and the native order price, matched the panel. After a reload the visible EVAAUSDT panel showed `0.6` and `≥5U @ 9.8476`, consistent with a 0.1 step and a 5 USDT minimum notional; hidden tabs keep their first-render `等待价格精度` until shown. An intraday rule change, a malformed live row, a removed contract and the one-hour expiry were not observed live and are covered offline with the scenario clock.

Live DOM/source evidence, DevTools prototypes, state-based browser validation,
and the evidence report contract are owned by
`docs/binance-orderbook-trade-ui-automation.md`.

### One-Step Actions

The user decided on 2026-12-17 that three actions need one click. Every other native confirmation stays manual.

- **Cancel (panel and continuous-close automatic cleanup).** The script confirms Binance's cancel-all dialog once when its question names the captured
  contract and its Basic orders — both after a trusted panel click (2026-12-17) and during continuous-close automatic cleanup at 40 Basic orders (2026-12-22). The older question without a contract, a synthetic click on the panel button and a
  changed symbol leave the confirmation to the user. Because Binance reveals the inserted dialog through CSS alone,
  the script polls its visibility every 25 ms until it is seen.
  A running ladder does not have to be stopped (user decision, 2026-12-17). Both workflows operate the native
  order list and dialogs, so the ladder finishes its current order, pauses while the cancellation runs, and
  then places its remaining orders from the current book; between two continuous rounds the cancellation starts
  at once and the next round waits for it. A reduce-only recovery wait also pauses for it, and a confirmed clear
  replaces the recovery's own replacement. A click during the last order, or before a stop or failure, still
  runs after the ladder ended. Every cancellation first waits for place-order requests that have no response yet
  (at most 12 seconds), including one whose native click preceded Stop and whose request starts up to 3.5 seconds
  later, because Stop ends a ladder without its last response. A maker accepted within the last two
  seconds, or one whose outcome is unknown, must be listed or ended before the result can be `当前交易对无基础单`;
  otherwise the cancellation fails and asks the user to check Open Orders and Trade History. Stop ends a paused ladder without ending the cancellation. After a confirmed
  clear the round no longer prices beyond its cancelled makers; after any other result it still does. A failed
  cancellation never ends the ladder, and its reason has its own row (`jh-binance-cancel-failure`) because
  ladder progress replaces the status. A failed ladder's reason moves there as well when a
  cancellation follows it. The row is cleared by the next cancel click, a ladder's
  reason also by the next ladder start, and it is hidden on other contracts.
- **Account rebalance (panel).** The click reads and executes the plan without a preview.
- **Transfer (Binance's dialog).** The conditions are under *Native Transfer Dialog Assistant*.

For one second after an automatic confirmation (for a transfer, after its success) orderbook price clicks are ignored
with `单击下单未执行：确认弹窗刚自动关闭`: a habitual click on the vanished confirm button would otherwise place an order.

USDT account rebalancing has automatic and manual paths that share the same full-allocation planner. The inline `账户再平衡` action becomes available only after the account-order widget has continuously reported zero positions and zero open orders for two seconds, and a fresh all-symbol futures-position response also confirms that every position is flat. A script trade or cancel task invalidates that eligibility as soon as it holds the shared account lock; a click the lock refuses never started, so it leaves eligibility and an in-flight rebalance untouched. When a task that held the lock ends, readable zero account counters restart the same guarded eligibility window even if the counts did not change during the task or the earlier check was blocked by the running task. A refused click restarts the window only when no rebalance runs in this tab, because its task flag can still block a qualification check while its refusal is shown. A continuous session restarts this window only after the whole session ends, not between rounds. Hidden pages defer qualification until the existing visibility lifecycle observes the account again. The action executes immediately, without a preview.

Automatic rebalancing runs once per verified globally flat episode after the same
two-second zero-counter window. Both paths allocate total available USDT to
the whole-percent targets in `src/binance-orderbook-trade/config.js` through
`buildUsdtRebalancePlan`. The allocation must name exactly Funding, Spot, and
Futures with whole percentages of at least 1 that total 100; the script rejects
any other value when it loads. The action tooltip and
already-balanced status derive the reduced ratio (70/20/10 is shown as 7:2:1)
from the same configuration, so changing the allocation needs no other edit.
Funding and Spot targets are floored to eight decimals; Futures receives the
remainder so the complete balance is conserved. Any of the three accounts may
donate to an underallocated account, including refilling Futures after a loss
once the account has no positions or open orders. Funding and Spot are adjusted
even when Futures already holds its target. At most two sequential transfers
complete the allocation, and unchanged final balances produce an empty plan for
either entrypoint. An empty automatic plan reports that no transfer is needed;
it does not record an automatic transfer completion.
Automatic qualification, waiting, progress, completion, and failure messages use
the separate `jh-binance-auto-rebalance-status` row. It starts hidden, uses safe
text/title updates, and retains paired Chinese/English status and progress across
locale-driven panel rebuilds. Known script-owned account rejection reasons are
localized at presentation; raw provider and browser diagnostics remain unchanged,
except that a request timeout (the browser's abort) reads as the localized
`Binance 请求超时` in both the automatic and the manual path.
Automatic work never replaces a retained manual trading or cancellation result;
the general flat-account message is shown only when the trading row is idle.
The qualification check's all-symbol position request has a 5-second timeout. A
timeout retries the check once after 3 seconds with a localized
`自动再平衡：Binance 请求超时，3 秒后重试` status; any account change in between
cancels the retry like the first check, and a check from an older window never
overwrites the status of a newer one. A second timeout reports
`自动再平衡资格检查失败：Binance 请求超时` (English on English pages) instead of the
browser's raw abort text and waits for the next account change. Missing request
headers and a position API that still reports the closed position after the counters
reached zero use the same single retry, because no later counter change would repeat
the check; the second result is reported with its reason. On 2026-11-13 a
QUSDT tab showed the raw `signal is aborted without reason` after one slow
response, while other tabs had already rebalanced the account.

All transfers hold the origin-wide exclusive Web Lock
`userscripts:usdt-account-operation:v1`. Script single orders, cancellations,
ladders, and whole continuous sessions hold that lock in shared mode. A busy
lock refuses a new manual or trading action immediately instead of queuing a stale click. A queued
exclusive request also refuses it, so this tab's own rebalance blocks this tab's actions while queued or
held; the refusal then reads `账户操作已阻止：本页正在进行账户再平衡` instead of blaming another tab. Background
work that must not be lost waits instead: automatic qualification waits for the exclusive lock with an
epoch-bound AbortSignal, then rechecks every precondition after acquisition, and the activity
observation waits for the shared lock without reporting a busy account to the user.
Invalidating eligibility cancels a pending lock request;
continuous rounds execute inside their session lock. Ladder and continuous-task
controllers are published synchronously before requesting the lock. Each acquired
lock checks Stop before beginning chart coalescing or trade-form work, so a Stop
in the click turn cannot be lost while the browser schedules its lock callback.
The page can also switch contract or precision in that interval. A single ladder
captures the clicked symbol and precision (and does not start without a recognized
precision); its first plan refuses either change with `开始前…已变化，已停止`
before any form write. During an ordinary ladder, a precision change lets the
already-sent request settle, then stops the old plan before another level is sent.
A continuous session re-checks its clicked symbol immediately before each round,
with no await in between, and stops with `交易对已切换`, because without a visible
chart nothing else re-checks the symbol before the first round. A precision or ladder
option change during a continuous session lets the current request settle, then skips
the old remaining levels and rebuilds the next round from the current profile. A
single order re-checks its clicked symbol, mode, and precision inside the lock before
writing the native form and again before submitting; a switch during the form write
itself (up to two writes across a few frames) can still leave the clicked values in
the new contract's form, and the pre-submit check refuses the order. Cancel
current-symbol orders captures the observed clicked symbol and, if the page changed
contract before the grant, refuses with `撤单未执行：交易对已变化…` before switching tabs,
filters, or opening the native dialog.
A native transfer that the script confirms holds the lock in shared mode until its result is known.
Other native Binance actions,
other browsers, and devices are outside this script lock's scope.

Inside the lock, the script reads `/bapi/accounts/v1/private/account/user/base-detail`
with POST `{}` and requires code `000000`, a nonempty string user ID, an existing
Futures account, and an explicit false portfolio-margin flag. It hashes the ID
with SHA-256 and stores the versioned episode record under
`userscripts:automatic-usdt-rebalance:v2:<digest>`. Missing state initially
qualifies; `consumed` becomes `active` only after a new authoritative nonflat
snapshot. That activity observation uses the same lock in shared mode so it can
observe an ongoing script trade while remaining excluded by transfers. It starts
only while a stored record could change: a `consumed` or completed record, or any
unrecognized value, which keeps the validating path that reports it. Stored
`active` records alone never request account identity on account-counter changes
during trading. Skipping those no-op observations leaves
persisted episodes and transfer decisions unchanged; it only removes the
eligibility-window restart and shared-lock hold that each finished observation
used to cause incidentally. A finished observation restarts the flat window only
when no qualification timer or check is pending: a pending qualification reads the
episode under the exclusive lock after the observation releases its shared lock, so
restarting it would only cancel that check and add another window (this race kept
reloaded CI scenarios on the waiting status under a paused clock). A verified
nonflat snapshot rearms the episode even when the account flattens before the
observation finishes; earlier releases discarded it whenever the local qualification
window changed, so brief activity (an order cancelled or a position closed within the
observation's requests) left the next empty episode reporting `notRepeated`.

Account-counter transitions are the only observation triggers, so a resting order must
not lose its trigger. A trigger that arrives while an observation runs requests one
follow-up observation after it, made only while local counts are still nonflat (an
activity that already ended cannot produce a nonflat snapshot). A trigger that meets an
exclusive holder, in this or another tab, waits for the shared lock instead of being
refused. A trigger that arrives while an automatic or manual rebalance in this tab
holds the account is recovered when that task ends: the script then observes again
if local counts are still nonflat. Earlier releases dropped these triggers, so an
order placed in that window and cancelled later left the next empty episode
reporting `notRepeated`.

The first transfer of a plan, from either path, records `consumed` immediately
before its POST; a plan refused before its first transfer leaves the episode
unchanged. No record tracks an individual transfer or its outcome. A failed,
timed-out, or unconfirmed transfer stops the plan and is reported; the automatic
path does not run again in that episode, and nothing asks the user to review the
earlier transfer. The next rebalance, an explicit manual one or the automatic run
of a later verified episode, plans from the balances it then reads, so a transfer
that Binance applied without a readable response is accounted for once it appears
in those balances. There is no automatic retry or rollback. Missing Web Locks,
digest support, storage, or identity contracts surface an error.

The optional `outcome: 'automatic_completed'` belongs only to a `consumed` record
and is written after every automatic transfer and its expected balance are
confirmed. It preserves the completed Chinese/English message across reloads and
currency tabs. A `consumed` record without an outcome, written by manual transfers,
zero-transfer episodes, and interrupted plans, keeps the episode consumed without
claiming automatic success. New authoritative activity removes the
completion marker together with the old episode; the marker never grants
transfer eligibility.

Upgrading the allocation policy preserves existing episode records. A consumed
episode, including an older completed outward-only plan, is not rerun because
its balances miss the new targets. New authoritative account activity is still
required before another automatic episode; an explicit manual rebalance can
adjust the current balances in the meantime.

Every automatic attempt and every transfer step verifies all-symbol positions,
POST `/bapi/futures/v1/private/future/order/open-orders` with `{}`, and POST
`/bapi/futures/v1/private/future/order/open-algo-order` with
`{algoType: "CONDITIONAL"}`. Both pinned order endpoints must return successful
complete arrays, including other symbols. Each step rereads account identity and
balances, then checks the route, eligibility epoch, and counters again
synchronously immediately before persisting and submitting. Script tasks are checked
before the exclusive lock (qualification and the manual click); while a rebalance
holds that lock no script trade can hold the shared one, so a task flag then only
marks a refused click. Ordinary
USD-M symbol pages with no query parameters alone qualify. Any query, including
the native copy-trading `cl=public` / `cl=private` modes, prevents automatic
qualification before identity is requested.
A stored record that is invalid stops the manual
rebalance without a transfer and stays unchanged.
The manual action reads its identity, account state, balances and plan inside the exclusive lock.

The rebalance path is pinned to the current Binance page bundle contract instead of automating the native transfer dialog. It reads Spot and Funding available USDT from `/bapi/asset/v2/private/asset-service/wallet/balance`, reads the U-M Futures transferable amount from `/bapi/futures/v1/private/future/user-data/getMaxWithdrawAmount`, and submits at most two sequential transfers through `/bapi/asset/v1/private/asset-service/wallet/transfer` with `{ asset, amount, kindType }`. Wallet rows are identified by the stable `accountType` values `MAIN`, `CARD`, and `FUTURE`; `walletName` is localized and must not be used as an identifier. The wallet read must carry Binance's own `lang` request header, which the script captures with the other page headers: as observed on 2026-12-08, the endpoint answers success without `lang` but omits `FUTURE` and every other derivative wallet, so the script refuses the read with a named missing-header error instead. The private transfer BAPI uses those same account codes; do not substitute the public SAPI names `FUNDING` or `UMFUTURE`. It does not save an API key and does not fall back to DOM clicking if this private BAPI contract changes.

For manual full rebalancing, one click starts the plan. The script rechecks all positions, all open orders, and the exact three-account balance snapshot before every transfer. Each successful response must then be reflected by a fresh balance read before the next transfer starts. An intervening position, order, or balance change stops the task; a partial completion is reported explicitly and is never retried or rolled back automatically. After a lost response a new click plans from the balances it then reads.

Automatic rebalancing requires visibility again before each transfer. Hiding the tab after the user starts a manual rebalance does not cancel it. The initial eligibility still requires a visible trading page; each transfer continues to require the same fresh account checks, matching balances, and current trading route while hidden.

Ladder replacement must stay scoped and direction-aware. Automatic replacement may cancel only visible basic open-order rows for the current symbol and the same plan direction (`开多`, `开空`, `平多`, or `平空`). It must not use current-symbol cancel-all for ladder replacement, must not touch conditional/protection orders, and must retry the ladder plan only after the replacement path is validated by current DOM rows.

An opening ladder whose quantity is below the minimum checks after every confirmed row cancellation what it freed. It
reads the native openable quantity before each click and waits up to five seconds for it to grow by at least half of
the cancelled quantity.
Once the openable quantity covers the plan, also before the first click, it cancels nothing more; without that growth it stops with
`撤单后可开数量未恢复，可用保证金不足`. Freed margin first covers an account deficit, which the form does not show: on
2026-12-18 a NOTUSDT ladder cancelled six opening orders at once, the openable quantity stayed below one minimum
order, and nothing was placed. The wait also keeps the rebuilt plan from reading the quantity before Binance
recalculated it; the five-second limit is not a measured latency. After an exchange margin refusal the shown quantity
already exceeds the plan, so that replacement still frees the plan's own quantity without this check.

Binance's reduce-only competition ([failed-orders FAQ](https://www.binance.com/en/support/faq/detail/360039707291), updated 2026-11-09) lets a new reduce-only limit order with a more aggressive price cancel lower-priority ones; history shows them as `已过期`, and a new order that ranks below the existing ones was rejected with `90802022`. On BTCUSDT (2026-12-06, a 0.004 BTC short whose four close orders already reserved it), repeated close ladders were therefore partly placed while older rows expired under the replacement, whose native row cancels then failed with `90802011` (`-2011 CANCEL_REJECTED`, order not in the book) and stopped. A single close ladder now checks first whenever the open-order count is not zero (an unreadable count also checks): it loads the complete current-symbol same-direction Basic list, reads the authoritative position, and, only if those rows plus the new plan exceed the position, frees just the excess before the first maker: rows ranked farthest from the last trade price are cancelled through the receipt-confirmed row path until their remaining quantity covers it, as the exchange's own competition (and [Bybit's documented reduce-only rule](https://www.bybit.com/en/help-center/article/Reduce-Only-Order)) would choose, so the nearest orders stay. The batch must confirm the excess, not the selected rows' total, so a selected row that partly fills meanwhile does not stop it. With 38 existing orders and a ladder that needs room for one more unit, one order is cancelled, not 38. The plan is then rebuilt from the current book with the clicked symbol, precision, ratio, order count and gap, capped by the position read after the cancellations. When everything fits, nothing is cancelled. A `90802011` cancel response is accepted only with the order's own terminal frame (see the evidence rules above): the batch then ends without counting that order as freed, because an expired order's quantity went to the order that displaced it, and the check runs again on a fresh list and position, at most three passes (`已有同向平仓挂单持续变化，已停止`). Rows this check cancelled, or whose orders ended, are excluded from later passes even while they linger in the native list, and an order whose terminal frame already arrived is never counted or selected. Without that frame the ladder still stops with `未收到匹配的成功撤单回执`. Continuous close does not run this check, because each round would cancel the session's own orders. The check briefly switches the account widget to Basic current orders with other symbols hidden and restores it, also when the count covers only other symbols; a single close ladder now stops with the panel's message when that widget is unavailable, and when the rendered rows of the symbol do not match the complete native list (`当前委托列表与原生数据不一致，已停止撤单`), so a row it cannot read never understates the reserved quantity. Every same-direction Basic close order counts, including one another tab's ladder placed, as the existing replacement already does. Known residual risks: the rebuilt plan is capped by the position but not re-checked against the remaining orders, so a position reduced by other means during the check, or a displacing reduce-only order that the native list does not show yet, can still trigger a reduce-only rejection, which falls back to the list-order replacement. That ordinary replacement keeps stopping on an unconfirmed cancellation, because it has no reread loop.

Ladder preflight and final price/quantity checks resolve one unique active input
pair per synchronous check. Reacquire that pair after every awaited button or
input-stability boundary; never retain it across asynchronous work or native writes.
This avoids duplicate form scans without relaxing live-value or context checks.

User-facing failures must preserve the observed reason instead of collapsing multiple states into one generic message. In particular, an unread openable quantity, a confirmed zero available balance, and a Binance-calculated openable quantity of zero are separate outcomes. Use the panel term `价格精度` consistently instead of exposing the internal `缩放值` name. Cancellation feedback should describe the user-visible action and result, not implementation details such as row-by-row processing, observer roots, context loss, or temporary chart-state manipulation. Combined `A or B` failures are allowed only when the code cannot distinguish the causes; when each branch is already known, report that branch directly.

Ladder order acknowledgement uses two deadlines with different semantics. The script allows 3.5 seconds for the click to start the exact Binance place-order request. After that fetch is observed, it waits up to 12 seconds for the same response because Binance documents a 10-second matching-engine processing boundary. A normal response ends the wait immediately; this is not a fixed per-order delay. A response that remains unknown after the response deadline is terminal and must not be retried automatically because the original order may already exist.

Binance's order toasts are not scoped to a contract or an order, so a toast about another order can appear between the click and its request. A failure toast seen before the request therefore waits one second: a request that starts within it decides the result, otherwise the toast is reported as the page's own refusal. One settled 2xx or 4xx JSON response with `success=false` and a definite code is the exchange's refusal and ends the task with `交易所拒单`, its message and code, even when the page text does not read as a failure. Codes that leave the execution open (`-1000`, `-1006`, `-1007`, `-1008` and their `9080xxxx` forms) and HTTP 408 stay unconfirmed; `-1003` and `-1015` in both forms use the rate-limit recovery. The `9080xxxx` forms of these codes are inferred from `90802022`, `90802025` and `90804164` and have not been observed. The established reduce-only, capacity, maker-price and rate-limit recoveries are evaluated first, and an ordinary ladder's existing replacement of same-direction orders still applies when the refusal's message says that open orders hold the balance or quantity.

Every observed place-order response keeps a sanitized diagnostic contract: HTTP status, Content-Type, `Retry-After`, `X-MBX-ORDER-COUNT-10S`, `X-MBX-ORDER-COUNT-1M`, `X-MBX-USED-WEIGHT-1M`, JSON parse status, top-level response keys, `data` field names, `success`, `code`, and the bounded error message. Never retain request headers, request bodies, authentication values, order IDs, prices, quantities, or response `data` values. Unknown outcomes remain terminal; diagnostics identify the upstream response but do not authorize retries.

Continuous ladder trading is available only for close actions through `Option/Alt + click`; an ordinary click remains one round. A round is the complete existing ladder-close workflow, including any scoped same-direction replacement and cleanup. After a completed round, the runner must observe the same symbol, close mode, current precision, and native close button as ready before starting a full one-second cooldown. It must validate readiness again after the cooldown; losing readiness restarts the wait and a new full cooldown. Every new round must rebuild its plan from the latest panel profile and live trading context. A failed, stopped, or interrupted round ends the continuous session.

An already clicked ladder or single-order task may continue when Chrome hides the page. Input and action-button stability checks use separate timer tasks while hidden because paint frames can pause; they still re-read live controls, current symbol, mode, precision, price, quantity, and the exact native response before moving to the next order. A single-order draft expires 15 seconds after its trusted price click, so a long background stall cannot later submit its old clicked price and quantity. Continuous close readiness and reduce-only recovery use those same live conditions without treating `document.hidden` as a refusal. Stop aborts an active ladder wait before any later submit. Background timers can be throttled, so neither order timing nor the one-second continuous cooldown has a strict wall-clock guarantee while hidden. A frozen or discarded page cannot run page JavaScript until Chrome resumes or reloads it; this userscript does not resume an unconfirmed order automatically after reload.

Ladder input synchronization normally has a 1200 ms foreground observation budget. If any foreground observation gap reaches 180 ms (including the first and last gaps), an unsuccessful base window receives one supplemental window ending 1200 ms after the original foreground deadline. This gap is an observation policy, not proof of the cause of a browser stall. Supplemental observations use separate 100 ms timer tasks and retain the same field state machine, 180 ms stability requirements, independent observations, and five-write limit per input identity. Late callbacks cannot renew the budget, and visibility changes cannot extend a granted supplement. Ordinary hidden waits retain their observation-count budget; single-order and action-button waits do not opt in. Stop and the existing pre-submit context, Maker, button, price, and quantity checks remain required. The three-second recovery after a safe pre-submit input failure is unchanged.

Continuous-session feedback stays in the shared ladder status row and uses `连续阶梯平多` / `连续阶梯平空` as the stable action name. The action, phase, and counters are separated with ` · ` instead of concatenating `连续` after the ordinary ladder label. `2/3 轮` means two rounds completed out of three started, `本轮 1/3 笔` reports the active or latest partial plan, and `累计 7 笔` reports all confirmed submissions across the session. Confirmed cancellations are appended only when greater than zero. The active round must combine its live progress with the completed-round aggregate; ordinary single-round status text must never overwrite the continuous-session identity. Round outcomes must expose a detached progress snapshot so a terminal continuous summary cannot be overwritten by the latest single-round message.

The status shows at most two lines, with the full text in its tooltip. A continuous session keeps the two-line
height for its whole duration, because its progress alternates between one and two lines and each change would
move the page. Switching the contract clears the previous contract's result when no script task runs; a task
that the switch interrupts still reports its own end. Once the account has a position or an open order, the
finished automatic-rebalance notices (completed, no transfer needed, not repeated, paused) are removed, while
failure reasons stay.

A session waiting for readiness, stopping, or failing before its first recorded
round has `lastRound: null`. Its status shows zero rounds and zero confirmed
submissions, with no current-plan segment. Formatting this valid initial state
must not fail or invent a round.

The active continuous-close control keeps a compact direction-specific stop action (`停止平多` / `停止平空`) on one line throughout both execution and inter-round waiting. Before the native submit control is ready, the status places `等待按钮恢复` immediately after the continuous action name. Only after the fixed cooldown actually begins may it show `1s 后继续` in that same priority position; this is a static duration label, not a countdown. `停止中`, `已停止`, `失败`, and `已中止` use the same phase slot. The button must not temporarily revert to a ladder-start action between rounds.

When a close ladder, continuous or a single ordinary click, receives the observed Binance private-page response `code=90802025`, `success=false`, and the max-open-orders message, classify it as a confirmed no-submit capacity rejection. Load the complete lazy current-orders list before ranking rows; the first 50 rendered rows are not a complete candidate set. Release up to 50 current-symbol, same-close-direction Basic limit orders farthest from the current trade price, preserving the nearest orders that are most likely to complete the close. Resume the same unsubmitted ladder level so already confirmed levels are not duplicated. Permit this recovery once per round; a second confirmed capacity rejection ends the current round and lets continuous mode resume after its recovery delay. A single click is one round: its reduce-only replacement attempt cannot recover capacity again, so a capacity rejection there ends the click. Do not use Cancel All, and do not touch open-direction, opposite-direction, conditional, or protection orders. If a selected row disappears because it fills while recovery is running, treat that slot as already released but count a cancellation only after the script confirms its own row-cancel action. When no row of the batch is released or confirmed, the stop names each unconfirmed cancellation's reason with its count, for example `未收到匹配的成功撤单回执，已停止本轮（3 笔 response code 90802011 status undefined (Unknown order sent.)）`: HTTP status and body, Binance's code, status and message, a timeout, or a click whose request was never observed. A continuous close on NVDAUSDT stopped this way on 2026-12-18 at its 58th round, with the reasons not yet recorded; the suspected cause, unverified, is reduce-only competition expiring the farthest rows while they still listed (see the BTCUSDT observation above), which this path does not accept by terminal frames.

The [desktop native list](https://bin.bnbstatic.com/static/chunks/47252.4bfb3452.js)
receives the full filtered data and renders a separate window that grows by 50 near the bottom.
Read both snapshots from the same mounted host in the active Basic scope. Start ranking only
when loading is false and every rendered item's props match its source item in order, or when
the native list commits its own empty state. Neither the Basic tab count, the scrollbar position,
nor a period without new rows proves completeness. If the contract cannot be verified within
seven seconds, this attempt must not click any row.

Resolve the mounted host's current committed React Fiber before reading the list owner
and rendered window. React 18.2 can leave DOM `__reactProps$` event caches unchanged
after children-only commits; neither that cache nor an arbitrary alternate is the
current list. A memoized row may also retain a different props object with equal
values. Associate each rendered element with its current Fiber using element type,
key, and all own prop values, then verify its mounted DOM order. Reject ambiguous
ownership, duplicate order identities, or an unprovable window. The real React
regression tests cover both stale event caches and memoized rows. During loading,
show the loaded/total count before round counters; during recovery waits, show the
failure reason before the wait duration and counters.

React MemoComponent wrappers (tag 14) cannot prove a row's rendered values: a custom
comparator can commit new outer props while preserving old inner DOM. Reject those
windows. The observed native rows use SimpleMemoComponent (tag 15), whose committed
row props are checked directly. This is a React 18.2 adapter, not a public Binance
extension contract; changed host contracts must remain unavailable for cancellation.

On 2026-12-03 a read-only check on live BTCUSDT and EVAAUSDT pages found that 3 of 6
account-tab hosts kept an attached Fiber that was not the current one (the
`当前委托` tab on both pages), so a read through the attached Fiber can lag one commit
on the real page. Resolving the current Fiber succeeded for all six and for 30
ancestor levels each. The pages had no open orders then, so no row was compared,
and a partially filled row has not been read live; a partial fill requires a real
trade. The alternating-commit regression runs against real React 18.2 offline.

Capacity recovery snapshots each selected row's symbol, order ID and client order ID from its native
React owner. Resolve the row host and each owner through their current committed Fibers: React 18.2
keeps the host's attached Fiber from instance creation, and bailouts keep earlier return links, so
that chain can report fills from an older commit and overstate releasable quantity. Before each click, reacquire the current Basic row and verify its direction and identity.
The full display key prunes layout checks, while a price or quantity change requires a complete-list lookup by ID.
Allow at most two native cancellations in flight. The observed USD-M Basic endpoint is
`POST /bapi/futures/v1/private/future/order/cancel-order` (manual AINUSDT cancellation, 2026-11-07).
Wait for its matching request to start before clicking the next row; a native confirmation is always manual. Count each successful HTTP 200 receipt once, only when
the request's symbol and both IDs match the expected order and the business response has
`success=true`, `code="000000"`, matching IDs and `data.status="CANCELED"`.
Stop admitting clicks on Stop, scope change, or an unconfirmed result. Drain requests already in flight
(up to 12 seconds per request) before completing the task; a missing or mismatched receipt stays unconfirmed.
Zero known releases end the session. After a partial release, the unfinished ladder can continue;
if a later recovery selects an unresolved order from the same session, end before issuing new cancellations.

Ordinary quantity-based replacement stays sequential and does not wait 240 ms for a row to
stay absent. The same live HTTP cancellation confirmed the order ID and status, but contained
no quantity fields. For quantity, pair that response with the same order's terminal
`ORDER_TRADE_UPDATE` on the page's existing `wss://fstream.binance.com/private/stream`
connection. Match the symbol, order ID and client order ID, and require both execution type
and order status to be `CANCELED`. The released amount is the original amount minus the
cumulative fill (`q - z`), as in [Binance's account stream](https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/user-data-streams)
and its [native order adapter](https://bin.bnbstatic.com/static/chunks/35455.143e05da.js).
An HTTP success counts as one cancellation; missing, contradictory or insufficient quantity
cannot authorize replacement orders. Never extend the preselected set to make up a shortfall.
Native row preflight accepts both current Binance `executedQty` forms: decimal strings
retained by the initial REST list and finite nonnegative numbers produced by account
updates. Keep valid strings exact; expand numeric values into non-exponent decimal text.
Validate types and decimal syntax before the decimal parser, which otherwise accepts
trimmed text. Reject invalid inputs and fills larger than `origQty`; a fully filled row
has zero remaining quantity. On 2026-11-07, one AIN list contained two numeric-zero rows
and two string-zero rows, all with string `origQty`. Treating only numbers as valid
stopped replacement preflight before cancellation. Mixed-source browser scenarios must
require quantity from both forms, and terminal account events remain the release proof.
Once the entire target quantity is confirmed, or an opening ladder's plan fits earlier, ordinary replacements wait once for the original
IDs to disappear from the Basic list. Continuous reduce-only recovery uses the terminal
receipts, then waits and rereads the authoritative position before rebuilding the plan.
Neither a cancelled order nor list synchronization certifies the trading form balance.
On 2026-11-07, one manual AINUSDT Basic cancellation matched the clicked row, the native
POST and a trusted private-stream event by symbol and both order IDs. Measured from the
start of the request, the browser observed the terminal event at 128 ms and read the
successful HTTP 200 response at 129 ms. Both `x` and `X` were `CANCELED`. The original
quantity matched the native row and the cumulative fill was zero, so the entire original
quantity was released. Partial fills are covered by offline tests.

When selecting account-order tabs, scope to the bottom account-orders tab group. Do not globally match `当前委托` or `Open Orders`.

Binance serves two current futures layouts, so both are recognized explicitly. Neither one is a fallback for the other.
- **Grid layout:** the account tabs and an `#OPEN_ORDERS` scope with its `隐藏其他合约` checkbox share one widget.
- **FlexLayout (`flexlayout-react`):** on 2026-12-13 it was served to one browser of the account and the grid to another. Binance version and feature gates matched, and window width did not decide it.
  - **Tabs:** each account tab is an outer `.flexlayout__tab_button[role=tab]` that carries `aria-selected`, its id and `aria-controls`. It wraps a nested Binance `bn-tab[role=tab]` with the same text. FlexLayout also renders off-screen copies of every tab in the `aria-hidden` `.flexlayout__layout_tab_stamps` container.
  - **Candidate rule:** account-tab candidates are therefore visible tabs that are neither nested in another tab nor inside the stamps container. The stamps are excluded by FlexLayout's class, not by any `aria-hidden` ancestor, because a modal can hide the application the same way.
  - **Open Orders scope:** the scope is the tab's linked `role=tabpanel`. Its id must be unique and its `aria-labelledby` must name the tab, and it must contain the Basic and Conditional sub-tabs. A page showing both this panel and `#OPEN_ORDERS` is ambiguous and yields no scope.
  - **Filter checkbox:** the same `[name=hideOtherSymbol]` checkbox lives in the tab bar toolbar (`.flexlayout__tabset_tabbar_outer`) and reflects the selected tab. On 2026-12-13 it read unchecked for Positions and checked for Open Orders. The filter workflow searches the panel and that toolbar, and still checks, waits and restores the box as in the grid layout; FlexLayout is never treated as implicitly filtered.
  - **Sub-tabs:** FlexLayout adds an `全部` / `All` sub-tab, selected by default. It is restored by identity after a workflow and is never a Cancel All scope.
  - **Observation:** waits observe the tab bar and the visible panel rather than their common ancestor, which also holds the live orderbook. The roots are re-resolved on every wait, and each root's parent is watched so that a replaced node wakes the wait.
  - **Unresolved tab:** if a visible trading page leaves the bottom Open Orders tab unresolved for 60 seconds, the panel raises the `account-orders` dependency alert once.
- **Live check (2026-12-13, TNSRUSDT and DYMUSDT):** in the FlexLayout panel the existing row helpers found the rows in the same 13-cell order. The `撤销挂单` row icons, native order identities and the committed native list (complete, current symbol only) all resolved. `全撤` is rendered only when the current symbol has orders.

When a pane is found through `aria-controls`, confirm it contains current-orders controls such as `隐藏其他合约` or `全撤`. Binance may reuse pane ids in unrelated tab systems.

Find `全撤` / `Cancel All` only as a visible, enabled native button inside the verified current-orders scope. Do not depend on Binance utility classes such as `cursor-pointer`; the page's native button classes can change independently of its label and role. The Conditional sub-tab has a button with the same label, so the gates after every wait, including the last one before the click, must still find Basic selected. Only a visible, selected Basic tab proves the scope; missing sub-tabs (for example during a re-render, or a layout without them) stop the workflow before the click. When the workflow ends, it restores the original sub-tab only while Basic is visibly still selected, before and after restoring the symbol filter; a sub-tab the user selected meanwhile stays, even if it is hidden.

Before opening the native dialog, the script decides whether the current symbol has Basic orders. Current-symbol rows or the filtered Cancel All control mean it has orders, and an account-wide `当前委托(0)` count means it has none. The `暂无当前委托。` text alone does not: it must be backed by the native Basic list's committed empty state, because a loading list could show that text before its data. With neither proof at the 1.6-second final read, report `读取挂单时未确认当前委托列表已加载完成` instead of `当前交易对无基础单`, open no dialog, and restore the temporary view. A loading list that shows the empty text was not observed live; the offline fixture covers it.

After a confirmed Cancel All, an account-wide `当前委托(0)` count proves completion. While other contracts keep that count above zero, the absence of visible current-symbol rows is only a candidate: the native Basic list must also have committed its own empty state (`loading` false, no current-symbol items, the list's `emptyState` mounted), read through the same current-Fiber adapter as capacity recovery, and the candidate must hold for the settle window. If no rows are visible but that state is not committed by the deadline, report `等待撤单完成时未确认当前委托列表已加载完成` rather than a completion or a remaining order. On 2026-12-03 a live EVAAUSDT Cancel All briefly set `loading` true while the old row stayed mounted, then committed the empty state after the count reached zero; with an EVAAUSDT order open, the BTCUSDT Basic list with the symbol filter on committed the empty state while the count was one. A reload that removes the rows before the data arrives was not observed live and is covered by the offline fixture.

When the Open Orders panel is missing at the deadline, the failure names what was missing
and when it was first lost: `等待撤单完成时未找到当前委托面板（当前选中：仓位(2)，撤单确认后 1.2 秒起）`,
`（未找到当前委托标签…）` or `（当前委托已选中，但未识别到委托列表…）`. On 2026-12-18 a NOTUSDT
Cancel All beside a running continuous close ladder ended with the bare message, and
whether the tab was left or the list was not recognized could not be told afterwards.

On 2026-12-04 the installed 2.7.281 was checked with far-from-market Post Only test orders (two EVAAUSDT, one DOGEUSDT; leverage raised for the test and restored), confirming only after the script reported `撤单确认弹窗已打开` and 0.5 s more. EVAAUSDT Cancel All recognized the native question for its two Basic orders and sent one `cancel-orders` request for EVAAUSDT; the list showed `loading` with its rows kept, then committed the empty state with the count at one (DOGEUSDT), and `撤单已完成` followed after the settle window. A second request on EVAAUSDT with only the DOGEUSDT order open reported `当前交易对无挂单` from the committed empty list in about 40 ms without a dialog. DOGEUSDT Cancel All then completed through the zero-count path. Every run restored the original account tab, left no fills or orders, and raised no dependency alert. Selecting the Conditional sub-tab during the waits before the native click was not reproduced live; it needs sub-second manual timing and is covered by clock-gated offline tests. A loading list that shows the empty text before its data was not observed either.

SVG action controls need separate treatment from normal buttons. A visible Binance SVG can have `getClientRects()` dimensions without `offsetWidth` / `offsetHeight`, and the SVG itself may not expose a native `.click()` method. If no clickable ancestor exists, dispatch a bubbling `MouseEvent("click")` and verify the live page state changes. A row's cancel control is the nearest clickable ancestor only when it lies inside that row; otherwise the icon itself is the target. In FlexLayout the enclosing `role=tabpanel` carries `tabindex`. On 2026-12-13 the unscoped `closest()` returned that panel for every TNSRUSDT row, so all rows were dropped and a close ladder failed with `当前委托完整列表 7 秒内未加载完成`.

When orderbook depth is missing, infer missing maker prices from the current displayed orderbook step, not from exchange `tickSize`.

Orderbook precision recommendations must remain non-invasive and on demand. The script may sample latest-trade price movement once when a symbol is first seen, and once again when the user clicks refresh, but it must not keep a background sampling loop alive. Each completed sample round replaces the current symbol's stored sample snapshot; do not merge old sample rounds into a new recommendation. The sample window starts only after latest-trade rows are visible. A user-initiated refresh automatically applies its supported recommendation through the native precision control, including while a ladder or single-order draft is active. An ordinary ladder then stops after its in-flight request settles, a continuous ladder rebuilds its next round, and a single-order draft refuses submission if its captured precision changed. Initial/background recommendations remain advisory and never change precision. Do not use the current visible orderbook display step as recommendation fallback: that value is already affected by the user's selected Binance precision and can turn a deliberately coarse test setting such as `1` into a false recommendation. Do not pick the smallest observed move directly; map moves to precision buckets and choose the dominant supported bucket.

The last explicitly selected orderbook precision is stored per contract and trade mode. Both the panel shortcuts and the native precision menu save a choice once the native field confirms it. Entering a contract or switching between OPEN and CLOSE restores that mode’s saved precision if Binance still offers it, including native values outside the shortcut row. With no saved choice, select the current recommendation when it is visible in the shortcut row. If no visible recommendation is available, select the second shortcut precision. Automatic restoration waits for active order tasks to finish.

Maker ladders offer row gaps of 1, 2, 3, 5, and 7 (default 7). A missing row is projected from the last visible row using the smallest observed adjacent price increment. Asks increase and bids decrease. Refreshes and replacement plans within a round price new makers beyond the outermost acknowledged maker the round still has open; a market fill or rejected request does not establish a maker price. A maker the round's own replacement or capacity recovery confirmed cancelled, matched by its client order ID, no longer counts, so a replacement that cancelled every maker of the round starts from the current book instead of beyond prices that are now empty (observed live on BTCUSDT: three cancelled makers pushed the rebuilt ladder 1,500 USDT away). A filled maker still counts. A new round starts from the current book.

Numeric panel profiles are scoped by current symbol, Binance orderbook precision, and trade mode (`OPEN` or `CLOSE`). Quantity multiplier, ladder percentage, level count, and row span must restore independently for each profile. Direction remains symbol-and-mode scoped, while panel expansion and precision samples keep their existing scopes. An unrecognized precision is not a default profile: disable numeric editing and reject single-order or ladder execution until the live `.orderbook-tickSize` value is available. Ladder planning, repricing, and open-order replacement must retain the captured precision and stop if it changes. The multiplier row is `-`, `+` and a reset button (`重置为 1 倍`, disabled at one) that saves one for the current profile in a single click; its gaps and widths are sized so the row fits the 280px minimum panel width with a four-digit multiplier.

Binance's current orderbook precision control keeps `.orderbook-tickSize` and its `.tick-content` field, but portals the menu to `body`. Its native Select renders `.bn-select-overlay-options[role="listbox"]` inside `.bn-select-overlay`, with `.bn-select-option[role="option"]` choices. The custom field omits `aria-controls`; the native Select source generates a stable listbox ID and passes it through `Dropdown.overlay.props.id`.

`dom/orderbook-precision.js` resolves that ID from the current `.bn-select` host's React owner chain, stopping at the captured tick-size root. The host fiber and its alternate must each yield one identical ID; this is a stable-identity check, not a current-fiber algorithm. Missing, escaped, ambiguous, or disagreeing ownership is an explicit DOM-contract error. Resolve the menu by that exact ID and validate its current structure and visibility; never choose an unrelated numeric menu by a global option scan or by matching its values. This adapter depends on the native React ownership contract verified against the live Select/Dropdown/Tooltips source on 2026-09-12, so future host changes require fresh DOM and source evidence rather than a selector fallback.

Precision jobs and the existing tick-size observer handle only this named contract error, clear stale native options, and show a visible unavailable state. Reading the current displayed precision remains independent of menu ownership. Bootstrap rechecks symbol, root, trigger, and displayed precision after menu cleanup before accepting its option snapshot. Cleanup toggles only the captured native trigger and never selects an option; menus that were already open remain open. The observer remains scoped to tick-size child and text changes, with no document-wide portal observer or background retry loop.

Closed-dropdown precision interaction, Tampermonkey source activation, live test
scope, and state-based browser evidence are specified in
`docs/binance-orderbook-trade-ui-automation.md`.

### Option cancel of conditional orders

A plain click on 撤单 cancels the symbol's Basic orders only. A trusted Option/Alt click
(2.7.329, the user's decision of 2026-12-20) also cancels the symbol's conditional orders
that carry a quantity, in both directions, and keeps `全部平仓` (closePosition) orders,
the position's own TP/SL. The button's tooltip says so. A synthetic click cannot ask for
it, because a conditional cancel has no dialog. The button is disabled while a cancellation
runs or waits for a ladder, so Option applies only to a cancellation it starts. The quantity
cell must read `<qty> <base>`: with Binance's quantity unit set to USDT every row reads as
unknown and the step stops without cancelling.

Live facts (RESOLVUSDT, 2026-12-20):
- A Conditional row has 13 cells. Its quantity cell reads `全部平仓` or `<qty> <base>`,
  and its actions cell holds `修改订单` and `撤销挂单` icons.
- Clicking `撤销挂单` opened no dialog. It sent
  `POST /bapi/futures/v1/private/future/order/cancel-algoOrder` whose body is the
  list's row model (`algoId`, `clientAlgoId`, `algoType`, `orderType`, `symbol`,
  `quantity:"1"`, …), not the `open-algo-order` item. The response was
  `{code:"000000", success:true, data:{algoId, msg:"success"}}`, and the account
  stream then sent `ALGO_UPDATE` with `X:"CANCELED"` and `cp:false`.
- `open-algo-order` items carry `algoId` (a number), `closePosition` (a boolean) and
  `quantity` (`"0.0"` for closePosition).

The step runs after a Basic result of `cleared` or `no_orders`, under the same task and
shared account lock:
1. **Read.** It reads `open-algo-order`. The allow-list is the symbol's `NEW` orders with
   `closePosition:false`. A closePosition order with a quantity, or another order without
   one, is a contract error. An empty allow-list touches nothing; when Basic also had no
   orders, the status reports `无可撤挂单 · 保留全部平仓 N 笔` if closePosition orders
   remain, or `当前交易对无挂单` when none do.
2. **Open the list.** It selects Current Orders → Conditional with other symbols hidden.
   It requires as many current-symbol rows that read as `<decimal> <base>` as the
   allow-list holds. A row that reads as neither that nor `全部平仓` stops the step.
3. **Cancel row by row.** It clicks the first quantity row's `撤销挂单`, one click at a
   time.
   - The fetch hook admits a `cancel-algoOrder` request, matched by path on any origin,
     only once per allow-listed `algoId`. Any other request is refused before it leaves
     the page (`Conditional cancel blocked`), so a misread row cannot cancel a
     closePosition order.
   - Each click needs its admitted request within 3.5 s and a response with
     `code 000000`, `data.msg success` and the same `algoId` within 12 s, then the row
     must leave the list.
   - A click that sends no request raises the `conditional-cancel` dependency alert. The
     guard then keeps refusing for 60 s, so a late request from that click cannot
     bypass it.
   - A dialog, though not observed, is left to the user.
4. **Confirm.** A final `open-algo-order` read, repeated for up to 3 s, must no longer
   list a cancelled `algoId`.

The account stream's `ALGO_UPDATE` is not used: no released quantity is computed here,
and Binance's list is authoritative. Every failure stops the remaining clicks with a
specific status. A cancel request of the user's own during the step is refused or ends
the step, which is the safe direction. The Conditional sub-tab, the filter and the
account tab are restored as in the Basic workflow.

Not live-tested: the grid account layout (the Intel Mac) and the English labels
(`Close Position` is assumed).

### Continuous close automatic cleanup

Before each round of a continuous close ladder (`startContinuousLadder`, including round 1), the
script clears piled-up Basic orders once the current symbol reaches **40** Basic orders
(`CONTINUOUS_LADDER_AUTO_CLEANUP_THRESHOLD`, 2.7.331; user decisions of 2026-12-18 and 2026-12-22):

1. **Fast-path prune.** If the bottom `当前委托(N)` count is readable and `< 40`, no network read is
   sent because the account-wide count includes every contract and conditional orders.
2. **Authoritative read.** Otherwise the script waits for Binance headers and calls
   `POST /bapi/futures/v1/private/future/order/open-orders` (`{}`, 15 s timeout, abortable by Stop).
   `countCurrentSymbolBasicOrders` requires `success === true`, an array `data`, and a non-empty
   string `symbol` on every item (live flat order rows carry `symbol`; paired strategy wrappers were
   not observed on this REST endpoint and are rejected rather than skipped). Only explicit transient
   transport failures (`AbortError` timeout, `TypeError` network error, HTTP 408/5xx -> 3 s
   `open_orders_not_ready` cooldown; HTTP 418/429 -> `rate_limited` cooldown) recover. Auth,
   non-418/429 4xx, parse, and contract errors fail fast.
3. **Scoped Basic Cancel All.** If a manual cancellation started during the read, the session waits
   for it and re-checks. When the current symbol's Basic count is `>= 40`, the script runs
   `runCancelTask(symbol, { autoConfirm: true, showNoOrdersFeedback: false, abortSignal, onStatus })`.
   Status updates stay wrapped in the continuous-session identity (`连续阶梯平多/平空`). Conditional
   orders (including `全部平仓` TP/SL) and other symbols' orders are never touched.
4. **Stop and failure boundaries.** Stop (`abortSignal`) aborts before `cancelAllButton.click()`
   and before dialog confirmation (including leaving a manual static dialog without hanging), while
   letting an already-confirmed cancellation finish clearing before the continuous session stops.
   Any cleanup failure (including a dismissed static dialog or missing dialog) stops the continuous
   session immediately without retrying Cancel All or placing another round.

Not live-tested: the 40-order automatic cleanup path on a real Binance account.

### Account read timeouts

Every private request names its own timeout; none has a default.

- Reads that trading depends on wait up to 15 s (`ACCOUNT_READ_TIMEOUT_MS`,
  2.7.328): the per-symbol position reads (close confirmation, continuous close
  readiness, reduce-only recovery, the automatic leverage reset) and the
  conditional trigger read for the order book dots. On 2026-12-20 Binance's own
  reads took 12 to 15 s on a slow network, and the former 5 s let them fail in
  series; a position read failing inside reduce-only recovery ends the round.
- Account rebalance requests keep 5 s (`USDT_REBALANCE_REQUEST_TIMEOUT_MS`):
  balances, account identity, the all-symbol position and order reads and the
  transfer itself. The rebalance holds the exclusive account lock, which refuses
  every trading click meanwhile, and a read that succeeds slowly would carry the
  rebalance on to a transfer whose own timeout leaves its result unknown. A slow
  network therefore stops a rebalance before it transfers.
- The post-transfer balance confirmation window is a separate 5 s
  (`USDT_REBALANCE_BALANCE_CONFIRM_MS`), and leverage changes keep 5 s.

## Native Transfer Dialog Assistant

`transfer-dialog/assistant.js` assists Binance's own transfer dialog (`.bn-modal.transfer-warp`) when the
target is USD-M Futures and the coin is USDT. Every other route stays native. A transfer out of Futures shows
the available balance behind a plain label without `.transfer-available-label` (observed on 2026-12-17 after
the user swapped the accounts), so only the two account names are read there.

- **Balance text.** The native text starts at `0` and stays there until the dialog's requests settle, so a
  loading label covers it through a data attribute and CSS. The React-owned text is never edited.
- **Shared deposit limit.** Available is `min(source free, residualDeposit)`, and the dialog requests that
  limit again for every recomputation. Identical requests of one opening share one successful response for up
  to 10 seconds. A failed one is not shared: each later caller sends its own. In eight alternating openings
  on 2026-12-17 the median time to a visible balance was 542 ms without and 439 ms with it, with single
  openings near 2 s in both; the wallet response itself is not made faster.
- **Source.** If the opened source holds less than `TRANSFER_MIN_SOURCE_USDT`, the first funded account of
  Spot (`MAIN`), Funding (`CARD`), Options (`TOPTION`) is selected. A missing or inactive account is unknown,
  not empty. Selecting a source also updates Binance's own `transfer-<key>-from` storage entry. On the first
  opening after a page load every account is disabled and labeled as not activated until Binance renders the
  wallet response, 4-6 ms after the script has read it (2026-12-17), so the switch waits for a selectable
  option, up to 5 seconds, before it counts as a mismatch.
- **Amount.** The prefill is the batch's initial balance divided by `TRANSFER_PREFILL_SPLITS` in `config.js`,
  capped by the available amount. A remainder below the minimum joins the last part.
- **Batch.** `userscripts:transfer-batch:v1:<account digest>` keeps one initial balance per source, without
  expiry and shared by all tabs. It restarts when the account was emptied (read as empty, or emptied by a
  confirmed native transfer) or when its balance exceeds the initial one. The script's own rebalance drops
  the Spot and Funding entries before and after each of its transfers; Options is not part of a rebalance.
- **Confirmation.** A plain trusted click on the order form's transfer button, or on the transfer icon beside its
  available balance, lets that opening confirm once, if it starts within 10 seconds. Both open the same dialog; the
  user decided on 2026-12-19 that the icon confirms too. The icon has no test id, only `aria-label="划转"` (one per
  page in open and close mode, observed 2026-12-19; the English `Transfer` label is unobserved), so a page that shows
  the button without exactly one such icon for 60 s raises the `transfer-icon` dependency alert. Option/Alt+click,
  another entry point or a synthetic click does not confirm. The script clicks the
  footer's only primary button when it filled the amount itself, the route, source, amount and available balance still
  match, no field error is shown and Binance removed `aria-disabled` (observed right after the prefill, 2026-12-17). An
  active button proves only that the amount reached React's state. Any trusted pointer or key press since the click, or
  more than 20 seconds, leaves the filled dialog to the user. The click runs under the shared account lock, so a
  rebalance in any tab blocks it. The outgoing request must equal the filled transfer or it is refused. An HTTP or
  network failure, an unreadable response or a missing request is an unknown result: a separate warning row asks the user to check
  the balances until the next plain click, which opens a manual dialog. A transfer Binance rejects is left to
  Binance's own message; the panel status row does not report it. So does every plain click while a transfer is
  unanswered for up to 30 seconds. Both rules also cover transfers that the user confirmed by hand. Once the result is known, the user's next input lifts the request check. The script never retries and never closes the dialog;
  Binance closes it after a success (user report, 2026-12-17).
- **Manual control.** A trusted use of an account, coin or amount control stops the automation for that
  opening. The amount is written at most once per opening and only after the displayed balance equals the
  value computed from the responses, because the previous source's number stays visible after a switch.

The session starts at the dialog's first request, so nothing observes the page while the dialog is closed.
Binance first renders the dialog inline and about 10 ms later replaces it with another element under `<body>`;
one wallet request serves both, so responses belong to the opening and not to the element. On the
first opening after a page load the coin field is empty until Binance's asset list arrives (about 1.4 s on
2026-12-17), so an empty field waits under the loading label for up to 20 seconds, while a filled field without a recognized coin
is a structure mismatch. A click before Binance connects the button opens nothing and is not reported; neither
is a repeated click on an observed dialog, nor a dialog that has been open for less than a full grace period. The
script's own account requests are marked and bypass the assistant. Structure, label, request or balance mismatches raise
the `transfer-dialog` dependency alert and leave the native dialog usable.

## Manual Test Matrix

Run manual checks when behavior touches trading flow, DOM selectors, account orders, or Binance rules:

- switch symbol, then immediately click an orderbook price
- test both `LIMIT` and `MARKET`
- check the order type row always reads `限价 | 条件委托 | 市价 | 只做 Maker`, whichever is selected, and the menu offers no `条件委托`; click `条件委托`, then the slot, and verify each click switches once; click `条件委托`, then `市价`, and verify the slot still reads `只做 Maker`; verify only one entry is underlined at a time; with the form left on Conditional, run a ladder and verify it switches to Post Only
- with the form on Conditional and its price type on 限价, click a bid away from the market in open mode and verify the script picks 市价, keeps 最新, places one conditional order whose trigger and quantity match the status `单击条件开多已提交 · 触发 …`, and that it appears in Conditional open orders (cancel it); repeat in close mode and verify the order is reduce-only; check TP/SL and verify the click is refused without changing the form
- with the form on Market, click the orderbook in open mode on a small contract and verify one market order fills with the status quantity `单击市价开多已提交 · 数量 …` and the form stays on Market; close it with a click in close mode; check `滑点容差` and verify the click is refused
- test open and close modes
- verify rules-not-ready refuses to order
- verify orderbook precision recommendation comes from latest-trade price movement, not from the current orderbook display precision
- verify the vertical depth profile renders only in Trading View mode, is clipped to the main K-line pane, stays aligned after price movement/zoom/scale-mode changes, does not block chart clicks, and resumes with a fresh symbol-owned session after returning from Basic or native Depth mode
- switch symbols and hide/show the tab while the profile is active; verify no old-symbol bars or stale status survive
- verify the manual precision refresh button starts one longer sample round, applies its supported recommendation, and does not schedule background resampling
- verify initial/background recommendations remain advisory and do not change Binance orderbook precision
- verify precision decrease/increase selects the exact native divide-by-10/multiply-by-10 option, restores the corresponding symbol-mode-precision panel profile, and stops at a missing native decade option
- start ladder order, confirm start buttons are disabled while running
- with a small position, run a one-round close ladder at taker 20%: the first order is a market order, the rest are Post Only, the order-type tab returns to Post Only, and the `吃单` tooltip shows the fill; run a continuous close at 50% and confirm market orders appear on alternating counts (1, 2, 1, …)
- after clicking ordinary open and close ladders, hide or minimize Chrome while the first order is pending; verify the task completes the remaining orders with the captured direction, and that Stop prevents a pending hidden control check from submitting
- hide the page immediately after a trusted single-order price click; verify exactly one current-symbol order is submitted after the input settles
- hold a hidden single-order draft for longer than 15 seconds, then resume the page; verify the stale clicked price is refused without a native order request
- hide the page after one continuous-close round is acknowledged; verify the next round can start after live readiness and cooldown, then Stop while its response is pending and verify no additional order starts
- hide the page after starting current-symbol cancellation or a USDT rebalance; verify the original scope, per-step account checks, final balance, and temporary UI restoration
- repeat one background scenario in an actual Chrome/Tampermonkey tab and after minimizing Chrome; record the installed userscript version, hidden/frozen/discarded state, elapsed time, request count, exact exchange response, and refreshed authoritative order/account state
- Option/Alt-click a close ladder button, confirm the next round starts only after the prior round is complete, the native close action is ready, and one full second has elapsed; change ratio, levels, row span, and precision during the wait and confirm the next plan uses the updated profile
- change every ladder option in both tabs while holding a position, close it completely, and verify both tabs return to the values in *Ladder Defaults*
- open the native transfer dialog for the first time after a page load, while its coin field is still empty, and verify the prefilled part without an alert; then repeat with Spot funded, then with Spot empty: verify the loading label, the selected source and the prefilled part without confirming; type an amount or pick an account while it loads and confirm nothing is overwritten
- during a continuous close cooldown, make the native close action temporarily unavailable and confirm the cooldown restarts only after readiness returns; confirm Stop also aborts the cooldown immediately
- complete multiple continuous close rounds, then stop both during a round and during cooldown; confirm every active-round status starts with `连续阶梯平多` or `连续阶梯平空` and shows completed/started rounds, live-round order ratio, cumulative confirmed submissions, and no zero-cancellation segment
- confirm continuous close keeps the direction-specific stop button between rounds, places `等待按钮恢复` or `1s 后继续` before the progress counters, and never exposes a start button during the cooldown
- cancel current-symbol orders with one click; verify that only the current contract's Basic orders are cancelled and the dialog closes by itself
- click the transfer button; verify one prefilled transfer, then Option+click it and verify that nothing is sent without a manual confirmation
- with the static question (no contract name), keep the native cancel-all dialog open for longer than the former decision deadline, verify the script remains in the dialog-tracking state, then cancel and confirm the original order count and temporary page state are restored
- cancel the native cancel-all dialog through its secondary button, Escape, and backdrop; verify chart and account-order UI state restores immediately without waiting for order clearing
- reload while the native cancel-all dialog is open; verify the next page load restores the original chart OpenOrders setting from the same-tab recovery journal
- replace close ladder orders when existing reduce-only close orders occupy the closeable quantity
- with too little margin, open a ladder while same-direction opening orders exist; verify that at most one of them is cancelled when the openable quantity does not recover
- replace open ladder orders only by current-symbol same-direction basic open-order rows; verify no cancel-all path or conditional/protection orders are used
- reach the 200-open-order boundary with a single close ladder and verify it frees at most 50 farthest same-direction Basic rows once, resumes the rejected level and completes; then reach it during continuous close, verify the script fully loads the lazy current-order list, cancels at most 50 farthest current-symbol same-direction Basic rows, preserves nearest rows, resumes the rejected unfinished level without duplicating confirmed levels, and moves to the next round after the recovery delay if the same capacity rejection repeats in that round
- verify SVG cancel controls work when the visible cancel target has no native `.click()` method
- verify account-orders tab and hide-other-symbol state are restored
- verify the userscript version or live behavior after a Tampermonkey update before continuing live tests
- hide the tab and return, then verify the panel recovers
- switch the Binance page from Chinese to English and back without reloading; verify panel headings, controls, tooltips, current status, round/order counters switch immediately while the current task and saved profile remain unchanged
- on an English page, trigger one expected business refusal and one raw script exception; verify the business status is English while the raw exception text and Binance error code remain unchanged and copyable

If a path was not manually tested, state that in the final summary.

## Release Handoff

Remote release, commit, PR, and publish sequencing is owned by
`.agents/skills/userscript-release/SKILL.md`. Keep this manual focused on the orderbook
source and business contracts; use the release skill for the stage authorized in
the current conversation. Browser/Tampermonkey post-release validation is
owned by `docs/binance-orderbook-trade-ui-automation.md`.
