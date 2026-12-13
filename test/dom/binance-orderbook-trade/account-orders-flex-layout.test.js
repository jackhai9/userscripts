import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createAccountOrdersMutationSignal,
  findAccountOrdersTabByIdentity,
  findAccountPositionTab,
  findOpenOrdersBasicSubTab,
  findOpenOrdersSubTabByIdentity,
  findOpenOrdersTab,
  findSelectedAccountOrdersTab,
  findSelectedOpenOrdersSubTab,
  getAccountOrdersObservationRoots,
  getActiveOpenOrdersScope,
  getOpenOrdersFilterSearchRoots,
  getOpenOrdersSubTabIdentity,
} from '../../../src/binance-orderbook-trade/dom/account-orders.js';
import { isVisibleElement, loadFixtureDom } from '../../helpers/dom.js';

const flexHtml = await readFile(new URL('../../fixtures/binance-orderbook-trade/account-orders-flex-layout.html', import.meta.url), 'utf8');
const gridHtml = await readFile(new URL('../../fixtures/binance-orderbook-trade/account-orders-open-orders.html', import.meta.url), 'utf8');

const OPEN_ORDERS_TAB = 'flexlayout-tabbutton-#open-orders';
const OPEN_ORDERS_PANEL = 'flexlayout-tab-#open-orders';

/** The page helpers only need these two lookups; they mirror the userscript's own. */
function scopeHelpers() {
  return {
    isVisibleElement,
    findHideOtherSymbolCheckbox: (root) => root?.querySelector('[role="checkbox"][name="hideOtherSymbol"]') || null,
    findCurrentSymbolCancelAllButton: (root) => Array.from(root?.querySelectorAll('button') || [])
      .find((button) => button.textContent.trim() === '全撤') || null,
  };
}

function loadFlex() {
  return loadFixtureDom(flexHtml).window.document;
}

test('user reaches the FlexLayout account tabs through their outer buttons, not the nested tabs or stamps', () => {
  // Given the FlexLayout bottom panel with nested bn-tabs and off-screen tab stamps
  const document = loadFlex();

  // When the account tabs are resolved
  const openOrders = findOpenOrdersTab(document, { isVisibleElement });
  const selected = findSelectedAccountOrdersTab(document, { isVisibleElement });
  const position = findAccountPositionTab(document, { isVisibleElement });
  const history = findAccountOrdersTabByIdentity(document, '历史委托', { isVisibleElement });

  // Then each resolves to the single outer FlexLayout tab button that carries selection and aria-controls
  assert.equal(openOrders?.id, OPEN_ORDERS_TAB);
  assert.equal(selected?.id, OPEN_ORDERS_TAB);
  assert.equal(position?.id, 'flexlayout-tabbutton-#positions');
  assert.equal(history?.id, 'flexlayout-tabbutton-#order-history');
});

test('user gets the linked FlexLayout tabpanel as the Open Orders scope and its tab-bar filter checkbox', () => {
  // Given the selected FlexLayout Open Orders tab and its linked panel without #OPEN_ORDERS
  const document = loadFlex();

  // When the active scope and the filter search roots are resolved
  const scope = getActiveOpenOrdersScope(document, scopeHelpers());
  const roots = getOpenOrdersFilterSearchRoots(scope);
  const checkboxes = roots.flatMap((root) => Array.from(root.querySelectorAll('[name="hideOtherSymbol"]')));

  // Then the scope is the tabpanel and the checkbox is found in the toolbar of its tab bar
  assert.equal(scope?.id, OPEN_ORDERS_PANEL);
  assert.deepEqual(roots.map((root) => root.id), [OPEN_ORDERS_PANEL, 'account-tab-bar']);
  assert.equal(checkboxes.length, 1);
  assert.equal(checkboxes[0].getAttribute('aria-checked'), 'true');
});

for (const [name, breakPage] of [
  ['the panel names another tab', (document) => document.getElementById(OPEN_ORDERS_PANEL).setAttribute('aria-labelledby', 'flexlayout-tabbutton-#positions')],
  ['the panel id is reused', (document) => {
    const copy = document.createElement('div');
    copy.id = OPEN_ORDERS_PANEL;
    document.body.append(copy);
  }],
  ['the panel lacks the Basic and Conditional sub-tabs', (document) => {
    document.querySelector('#bn-tab-1').remove();
    document.querySelector('#bn-tab-2').remove();
  }],
  ['the grid layout #OPEN_ORDERS scope is also present', (document) => {
    const grid = document.createElement('div');
    grid.id = 'OPEN_ORDERS';
    grid.innerHTML = '<div role="checkbox" name="hideOtherSymbol" aria-checked="true">隐藏其他合约</div><button>全撤</button>';
    document.body.append(grid);
  }],
]) {
  test(`user gets no Open Orders scope when ${name}`, () => {
    // Given a FlexLayout page whose Open Orders panel contract is broken or ambiguous
    const document = loadFlex();
    breakPage(document);

    // When the active scope is resolved
    const scope = getActiveOpenOrdersScope(document, scopeHelpers());

    // Then no scope is chosen, so no workflow can act on an unproven panel
    assert.equal(scope, null);
  });
}

test('user gets no Open Orders scope while the FlexLayout Open Orders tab is not selected', () => {
  // Given the Positions tab is selected instead
  const document = loadFlex();
  document.getElementById(OPEN_ORDERS_TAB).setAttribute('aria-selected', 'false');
  document.getElementById('flexlayout-tabbutton-#positions').setAttribute('aria-selected', 'true');

  // When the active scope is resolved
  const scope = getActiveOpenOrdersScope(document, scopeHelpers());

  // Then there is no active Open Orders scope
  assert.equal(scope, null);
});

test('user returns to the FlexLayout "All" sub-tab, which is never taken for Basic', () => {
  // Given the FlexLayout Open Orders panel with its default "All" sub-tab selected
  const document = loadFlex();
  const scope = getActiveOpenOrdersScope(document, scopeHelpers());

  // When the selected sub-tab is captured and found again
  const selected = findSelectedOpenOrdersSubTab(scope, { isVisibleElement });
  const identity = getOpenOrdersSubTabIdentity(selected);
  const restored = findOpenOrdersSubTabByIdentity(scope, identity, { isVisibleElement });
  const basic = findOpenOrdersBasicSubTab(scope, { isVisibleElement });

  // Then "All" is restorable by identity, and Basic still resolves to the Basic sub-tab
  assert.equal(selected?.id, 'bn-tab-0');
  assert.equal(identity, '全部');
  assert.equal(restored?.id, 'bn-tab-0');
  assert.equal(basic?.id, 'bn-tab-1');
});

test('user waits on both the FlexLayout tab bar and the Open Orders panel, not the whole layout', async () => {
  // Given the FlexLayout page with the Open Orders tab selected
  const document = loadFlex();

  // When the observation roots are resolved and a signal watches them
  const roots = getAccountOrdersObservationRoots(document, { isVisibleElement });
  const signal = createAccountOrdersMutationSignal(roots);
  const beforePanel = signal.version;
  const panelChange = signal.waitForChange(beforePanel, 200);
  document.getElementById(OPEN_ORDERS_PANEL).append(document.createElement('div'));
  const panelResult = await panelChange;
  const beforeBar = signal.version;
  const barChange = signal.waitForChange(beforeBar, 200);
  document.querySelector('[name="hideOtherSymbol"]').setAttribute('aria-checked', 'false');
  const barResult = await barChange;
  signal.dispose();

  // Then the tab bar and the panel are observed, and changes in either wake the wait
  assert.deepEqual(roots.map((root) => root.id), ['account-tab-bar', OPEN_ORDERS_PANEL]);
  assert.equal(panelResult, 'changed');
  assert.equal(barResult, 'changed');
});

test('user keeps the grid layout scope, filter roots and observation root unchanged', () => {
  // Given the grid layout with #OPEN_ORDERS and a reused pane id on the Open Orders tab
  const document = loadFixtureDom(gridHtml).window.document;

  // When the scope, filter roots and observation roots are resolved
  const scope = getActiveOpenOrdersScope(document, scopeHelpers());
  const roots = getOpenOrdersFilterSearchRoots(scope);
  const observed = getAccountOrdersObservationRoots(document, { isVisibleElement });

  // Then the grid scope stays #OPEN_ORDERS, the checkbox is searched only there, and the widget is observed
  assert.equal(scope?.id, 'OPEN_ORDERS');
  assert.deepEqual(roots, [scope]);
  assert.deepEqual(observed.map((root) => root.id), ['account-orders']);
});

test('user keeps waiting on the FlexLayout panel after React replaces the observed panel node', async () => {
  // Given a signal that resolves the FlexLayout observation roots on every wait
  const document = loadFlex();
  const signal = createAccountOrdersMutationSignal(() => getAccountOrdersObservationRoots(document, { isVisibleElement }));

  // When the observed panel is replaced while a wait is pending, and the new panel then changes
  const replacedVersion = signal.version;
  const replacement = signal.waitForChange(replacedVersion, 200);
  const oldPanel = document.getElementById(OPEN_ORDERS_PANEL);
  const newPanel = oldPanel.cloneNode(true);
  oldPanel.replaceWith(newPanel);
  const replacementResult = await replacement;
  const movedVersion = signal.version;
  const moved = await signal.waitForChange(movedVersion, 200);
  const changedVersion = signal.version;
  const change = signal.waitForChange(changedVersion, 200);
  newPanel.append(document.createElement('div'));
  const changeResult = await change;
  signal.dispose();

  // Then the replacement wakes the wait, the signal moves to the new panel, and its changes wake later waits
  assert.equal(replacementResult, 'changed');
  assert.equal(moved, 'changed');
  assert.equal(changeResult, 'changed');
});
