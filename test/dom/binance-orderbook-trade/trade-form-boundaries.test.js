import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadFixtureDom, isVisibleElement } from '../../helpers/dom.js';
import { captureThrownError } from '../../helpers/orderbook-migration-errors.js';
import { createAnimationFrameBoundary } from '../../helpers/orderbook-migration-frames.js';
import {
  collectTradeButtonsFromScopes,
  createTradeInputResolver,
  findActiveTradeInputs,
  findCurrentLeverageButtonFromScopes,
  findFlexLayoutOrderFormBox,
  findTradeFormRoot,
  findTradePanelInsertionPoint,
  isTradeActionButton,
  isTradeModeTab,
  parseLeverageButtonText,
  placeTradePanel,
  readTradeAvailableBalance,
  TRADE_HEADER_ATTR,
  waitForTradeActionButtonFrameState,
  waitForTradeFormFrameState,
  waitForTradeFormMutationState,
} from '../../../src/binance-orderbook-trade/dom/trade-form.js';

const fixture = await readFile(new URL('../../fixtures/binance-orderbook-trade/right-trade-form.html', import.meta.url), 'utf8');
const panelId = 'jh-binance-close-qty-multiplier-panel';

for (const { label, html } of [
  { label: 'multiple value siblings', html: '<div><span>Avbl</span><span>1 USDT</span><span>2 USDT</span></div>' },
  { label: 'missing value', html: '<div><span>Avbl</span></div>' },
  { label: 'empty value', html: '<div><span>Avbl</span><span></span></div>' },
  { label: 'malformed value', html: '<div><span>Avbl</span><span>pending</span></div>' },
  { label: 'hidden label', html: '<div><span data-hidden>Avbl</span><span>1 USDT</span></div>' },
  { label: 'hidden value', html: '<div><span>Avbl</span><span data-hidden>1 USDT</span></div>' },
]) {
  test(`user cannot infer available balance from ${label}`, () => {
    // Given the current trade form lacks one unique visible balance value
    const { window } = loadFixtureDom(`<section>${html}</section>`);

    // When the balance adapter reads the actual native DOM
    const balance = readTradeAvailableBalance(window.document.querySelector('section'), { panelId, isVisibleElement });

    // Then incomplete or hidden balance evidence remains unresolved
    assert.equal(balance, null);
  });
}

test('user reads the native available balance while the panel inside the form shows its own label', () => {
  // Given the trade form holds the native balance and, in the panel, a row with the same label
  const { window } = loadFixtureDom(`<section>
    <div id="${panelId}"><div><span>Avbl</span><span>9 USDT</span></div></div>
    <div><span>Avbl</span><span>1.5 USDT</span></div></section>`);

  // When the balance adapter reads the form
  const balance = readTradeAvailableBalance(window.document.querySelector('section'), { panelId, isVisibleElement });

  // Then only the native row counts
  assert.deepEqual(balance, { amount: '1.5', asset: 'USDT' });
});

test('user leaves trade discovery unavailable when its DOM dependencies are missing', () => {
  // Given the native form exists but one required discovery dependency is unavailable
  const { window } = loadFixtureDom(fixture);

  // When public adapters receive an absent root or visibility predicate
  const missingBalanceRoot = readTradeAvailableBalance(null, { panelId, isVisibleElement });
  const missingBalanceVisibility = readTradeAvailableBalance(window.document, { panelId, isVisibleElement: null });
  const missingInputsRoot = findActiveTradeInputs(null, { panelId, isVisibleElement });
  const missingInputsVisibility = findActiveTradeInputs(window.document, { panelId, isVisibleElement: null });
  const resolverError = captureThrownError(() => createTradeInputResolver(null, { panelId, isVisibleElement }));

  // Then readers return no inferred inputs and resolver construction exposes its invalid dependency
  assert.equal(missingBalanceRoot, null);
  assert.equal(missingBalanceVisibility, null);
  assert.equal(missingInputsRoot, null);
  assert.equal(missingInputsVisibility, null);
  assert.equal(resolverError.message, '交易表单解析依赖异常');
});

test('user rejects detached, cross-document, and unrelated trade field pairs', () => {
  // Given two documents and disconnected nodes cannot share one coherent native form owner
  const { window } = loadFixtureDom('<section><div role="tab">Open</div></section><aside><input></aside>');
  const second = loadFixtureDom('<section><input></section>');
  const tab = window.document.querySelector('[role="tab"]');
  const input = window.document.querySelector('input');
  const detached = window.document.createElement('input');

  // When native form ownership is resolved for each invalid pair
  const detachedRoot = findTradeFormRoot(tab, detached);
  const crossDocumentRoot = findTradeFormRoot(tab, second.window.document.querySelector('input'));
  const unrelatedRoot = findTradeFormRoot(tab, input);

  // Then no body-wide or foreign-document owner is accepted
  assert.equal(detachedRoot, null);
  assert.equal(crossDocumentRoot, null);
  assert.equal(unrelatedRoot, null);
});

test('user ignores panel-owned and hidden actions when repeated scopes overlap', () => {
  // Given repeated native scopes contain visible, hidden, and panel-owned buttons
  const { window } = loadFixtureDom(`
    <section id="native"><button id="long"><span>Open Long</span></button>
      <button data-hidden>Open Short</button><button>Other</button>
      <div id="${panelId}"><button>Open Short</button><div role="tab" class="bn-tab__buySell">Open</div></div>
    </section><div id="plain">Open Long</div>
  `);
  const native = window.document.querySelector('#native');
  const nestedLabel = native.querySelector('#long span');

  // When actions and mode controls are resolved from the same scopes twice
  const buttons = collectTradeButtonsFromScopes([null, native, native], 'OPEN', { panelId, isVisibleElement });
  const action = isTradeActionButton(nestedLabel, { panelId });
  const panelAction = isTradeActionButton(window.document.querySelector(`#${panelId} button`), { panelId });
  const plainAction = isTradeActionButton(window.document.querySelector('#plain'), { panelId });
  const missingAction = isTradeActionButton(null, { panelId });
  const panelTab = isTradeModeTab(window.document.querySelector(`#${panelId} [role="tab"]`), { panelId });
  const plainTab = isTradeModeTab(window.document.querySelector('#plain'), { panelId });

  // Then only the unique visible native button remains actionable
  assert.deepEqual(buttons, [native.querySelector('#long')]);
  assert.equal(action, true);
  assert.equal(panelAction, false);
  assert.equal(plainAction, false);
  assert.equal(missingAction, false);
  assert.equal(panelTab, false);
  assert.equal(plainTab, false);
});

test('user reads one current leverage through overlapping scopes without hidden or panel controls', () => {
  // Given the native form contains one valid leverage and several ineligible labels
  const { window } = loadFixtureDom(`
    <section><button id="leverage">125X</button><button>0x</button><button>126x</button>
      <button data-hidden>5x</button><div id="${panelId}"><button>10x</button></div>
    </section>
  `);
  const root = window.document.querySelector('section');

  // When the current leverage adapter visits repeated and absent scopes
  const button = findCurrentLeverageButtonFromScopes([null, root, root], { panelId, isVisibleElement });
  const leverage = parseLeverageButtonText(button.textContent);
  const absent = findCurrentLeverageButtonFromScopes([null], { panelId, isVisibleElement });

  // Then only the unique current native leverage contributes to the result
  assert.equal(button, root.querySelector('#leverage'));
  assert.equal(leverage, 125);
  assert.equal(absent, null);
});

for (const { label, mutate } of [
  { label: 'missing mode group', mutate: (document) => document.querySelector('#position-direction').remove() },
  { label: 'missing open mode', mutate: (document) => document.querySelector('#position-direction [role="tab"]').remove() },
  { label: 'missing close mode', mutate: (document) => document.querySelector('#position-direction [role="tab"]:last-child').remove() },
  { label: 'an extra mode-row child', mutate: (document) => document.querySelector('.trade-mode-row').append(document.createElement('span')) },
  { label: 'missing leading header controls', mutate: (document) => document.querySelector('.quick-controls').remove() },
]) {
  test(`user avoids inserting a panel into a native header with ${label}`, () => {
    // Given the native header structure has changed from the verified insertion contract
    const { window } = loadFixtureDom(fixture);
    mutate(window.document);

    // When the panel adapter resolves its insertion point
    const insertionPoint = findTradePanelInsertionPoint(window.document);

    // Then the changed structure provides no guessed insertion location
    assert.equal(insertionPoint, null);
  });
}

test('user keeps a correctly placed panel without another DOM insertion', () => {
  // Given the panel already occupies the verified location before the native mode row
  const { window } = loadFixtureDom(fixture);
  const insertionPoint = findTradePanelInsertionPoint(window.document);
  const panel = window.document.createElement('div');
  insertionPoint.parent.insertBefore(panel, insertionPoint.before);
  const observer = new window.MutationObserver(() => {});
  observer.observe(insertionPoint.parent, { childList: true });

  // When stable rendering places the same panel again
  const placed = placeTradePanel(panel, insertionPoint);
  const mutations = observer.takeRecords();
  observer.disconnect();

  // Then placement succeeds without detaching or reinserting the panel
  assert.equal(placed, true);
  assert.equal(panel.nextElementSibling, insertionPoint.before);
  assert.deepEqual(mutations, []);
});

test('user gets the trade header marked once as the container the compact form rules query', () => {
  // Given the verified trade header without the panel
  const { window } = loadFixtureDom(fixture);
  const insertionPoint = findTradePanelInsertionPoint(window.document);
  const panel = window.document.createElement('div');
  const observer = new window.MutationObserver(() => {});
  observer.observe(insertionPoint.parent, { attributes: true });

  // When the panel is placed and then placed again by a later render
  placeTradePanel(panel, insertionPoint);
  placeTradePanel(panel, insertionPoint);
  const attributeChanges = observer.takeRecords().map(record => record.attributeName);
  observer.disconnect();

  // Then the header carries the marker, set by the first placement only
  assert.equal(insertionPoint.parent.getAttribute(TRADE_HEADER_ATTR), '');
  assert.deepEqual(attributeChanges, [TRADE_HEADER_ATTR]);
});

test('user rejects a stale panel insertion point and missing panel inputs', () => {
  // Given React moved the target mode row away from its previously resolved header
  const { window } = loadFixtureDom(fixture);
  const insertionPoint = findTradePanelInsertionPoint(window.document);
  const panel = window.document.createElement('div');
  window.document.querySelector('.order-entry').append(insertionPoint.before);

  // When the placement adapter receives stale or incomplete placement inputs
  const stale = placeTradePanel(panel, insertionPoint);
  const missingPoint = placeTradePanel(panel, null);
  const missingPanel = placeTradePanel(null, insertionPoint);

  // Then no unverified placement moves the panel into the page
  assert.equal(stale, false);
  assert.equal(missingPoint, false);
  assert.equal(missingPanel, false);
  assert.equal(panel.isConnected, false);
});

const flexLayoutSidebar = `<div class="flexlayout__layout"></div>
  <div id="sidebar" style="display:flex;flex-direction:column">
    <div id="form-box" style="height:730px;max-height:730px">
      <div style="grid-area: orderform;"><div id="form">Form</div></div>
    </div>
    <div id="account">Account</div>
  </div>`;

test('user gets the FlexLayout sidebar box around the order form, and nothing on the grid page', () => {
  // Given a FlexLayout page, a grid page whose form is an item of the page grid, and a FlexLayout page
  // where two order forms make the box ambiguous
  const flex = loadFixtureDom(flexLayoutSidebar).window.document;
  const grid = loadFixtureDom(`<div style="display:grid;grid-template:'orderform' 1fr / 1fr">
    <div style="grid-area: orderform;"><div>Form</div></div></div>`).window.document;
  const ambiguous = loadFixtureDom(`${flexLayoutSidebar}<div><div style="grid-area: orderform;"></div></div>`).window.document;

  // When the order form box is resolved on each page
  const results = [flex, grid, ambiguous].map(findFlexLayoutOrderFormBox);

  // Then only the single FlexLayout sidebar box is returned
  assert.equal(results[0].layout, 'flex');
  assert.equal(results[0].box.id, 'form-box');
  assert.deepEqual(results[1], { layout: 'grid' });
  assert.deepEqual(results[2], { layout: 'flex', box: null });
});

test('user gets no FlexLayout order form box when the order form is an item of a grid container', () => {
  // Given a FlexLayout page whose order form element sits directly in a grid container
  const { document } = loadFixtureDom(`<div class="flexlayout__layout"></div>
    <div style="display:grid"><div style="grid-area: orderform;"></div></div>`).window;

  // When the order form box is resolved
  const result = findFlexLayoutOrderFormBox(document);

  // Then the grid container is not treated as the capped sidebar box
  assert.deepEqual(result, { layout: 'flex', box: null });
});

test('user receives current trade form state before requiring mutation observation', async () => {
  // Given an already selected native mode can be read without an observer root
  const { window } = loadFixtureDom('<div role="tab" aria-selected="true">Open</div>');
  const tab = window.document.querySelector('[role="tab"]');

  // When current and absent state are read through the mutation waiter
  const selected = await waitForTradeFormMutationState(null, () => window.document.querySelector('[aria-selected="true"]'), 1000);
  const absent = await waitForTradeFormMutationState(null, () => window.document.querySelector('[data-ready]'), 1000);

  // Then current native state is preserved while absent observation stays unresolved
  assert.equal(selected, tab);
  assert.equal(absent, null);
});

for (const frames of [0, 1.5]) {
  test(`user rejects the invalid stable frame count ${frames}`, () => {
    // Given both frame waiters have a valid browser scheduling boundary
    const { window } = loadFixtureDom('<section><button>Open Long</button></section>');
    const root = window.document.querySelector('section');
    const clock = createAnimationFrameBoundary(window);

    // When the caller requests a nonpositive or fractional stability count
    const formError = captureThrownError(() => waitForTradeFormFrameState(root, () => root, 1000, frames));
    const buttonError = captureThrownError(() => waitForTradeActionButtonFrameState(root, () => root.querySelector('button'), isVisibleElement, 1000, frames));

    // Then both public contracts reject before scheduling any browser frame
    assert.equal(formError.message, '稳定帧数必须为正整数');
    assert.equal(buttonError.message, '稳定帧数必须为正整数');
    assert.equal(clock.pendingCount, 0);
  });
}

test('user rejects absent frame schedulers and missing action locator dependencies', () => {
  // Given JSDOM has no frame scheduler until the explicit browser boundary is installed
  const { window } = loadFixtureDom('<section><button>Open Long</button></section>');
  const root = window.document.querySelector('section');

  // When consumers request frame observation without its required dependencies
  const missingView = captureThrownError(() => waitForTradeFormFrameState(null, () => root, 1000));
  const missingScheduler = captureThrownError(() => waitForTradeActionButtonFrameState(root, () => root.querySelector('button'), isVisibleElement, 1000));
  const clock = createAnimationFrameBoundary(window);
  const missingLocator = captureThrownError(() => waitForTradeActionButtonFrameState(root, null, isVisibleElement, 1000));
  const missingVisibility = captureThrownError(() => waitForTradeActionButtonFrameState(root, () => root.querySelector('button'), null, 1000));

  // Then each dependency failure remains explicit and no partial wait is scheduled
  assert.equal(missingView.message, '交易表单帧调度器不可用');
  assert.equal(missingScheduler.message, '下单按钮帧调度器不可用');
  assert.equal(missingLocator.message, '下单按钮定位器不可用');
  assert.equal(missingVisibility.message, '下单按钮定位器不可用');
  assert.equal(clock.pendingCount, 0);
});
