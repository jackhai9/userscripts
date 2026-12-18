import {
  isOpenOrdersTabText,
  normalizeText,
} from '../core/cancel-orders.js';
import {
  BINANCE_PAGE_TEXT,
  includesBinancePageText,
  matchesBinancePageText,
  parseBinanceTabCount,
  startsWithBinancePageText,
} from '../contracts/binance-page-text.js';
import {
  throwIfAborted,
  waitForPromiseOrAbort,
} from '../../shared/abort.js';

function getNormalizedText(el) {
  return normalizeText(el?.textContent || '');
}

function getTabIdentity(el) {
  return getNormalizedText(el).replace(/\s*\(\d+\)$/, '').toLocaleLowerCase();
}

/**
 * Binance's FlexLayout page (seen 2026-12-13) wraps each Binance `bn-tab` inside its own
 * `.flexlayout__tab_button[role=tab]` and renders off-screen copies of every tab inside
 * `.flexlayout__layout_tab_stamps` (an `aria-hidden` measuring container). The outer tab
 * button carries the selection and `aria-controls`; the nested tab and the stamps are not
 * separate account tabs. The stamps are excluded by FlexLayout's class rather than by any
 * `aria-hidden` ancestor, because a modal may hide the whole application the same way.
 */
const FLEX_LAYOUT_TAB_STAMPS_SELECTOR = '.flexlayout__layout_tab_stamps';
const FLEX_LAYOUT_TAB_BUTTON_SELECTOR = '.flexlayout__tab_button';
const FLEX_LAYOUT_TAB_BAR_SELECTOR = '.flexlayout__tabset_tabbar_outer';

function isAccountTabCandidate(tab, isVisibleElement) {
  return isVisibleElement(tab)
    && !tab.closest(FLEX_LAYOUT_TAB_STAMPS_SELECTOR)
    && !tab.parentElement?.closest('[role="tab"]');
}

function findAccountTabCandidates(root, isVisibleElement, selector = '[role="tab"]') {
  return Array.from(root.querySelectorAll(selector))
    .filter((tab) => isAccountTabCandidate(tab, isVisibleElement));
}

function findElementsById(document, id) {
  return Array.from(document.querySelectorAll(`[id="${id.replace(/["\\]/g, '\\$&')}"]`));
}

/** A tab and its panel must name each other and the panel id must be unique (Binance reuses pane ids). */
function findLinkedTabPanel(tab, isVisibleElement) {
  const panelId = tab?.getAttribute('aria-controls');
  if (!panelId || !tab.id) return null;
  const panels = findElementsById(tab.ownerDocument, panelId);
  if (panels.length !== 1) return null;
  const [panel] = panels;
  if (panel.getAttribute('role') !== 'tabpanel' || panel.getAttribute('aria-labelledby') !== tab.id) return null;
  return isVisibleElement(panel) ? panel : null;
}

/**
 * The FlexLayout Open Orders panel: the outer tab button's linked tabpanel holding the Basic and
 * Conditional sub-tabs. A page that also shows the grid layout's `#OPEN_ORDERS` is ambiguous;
 * getActiveOpenOrdersScope rejects that combination.
 */
function findFlexLayoutOpenOrdersPanel(tab, isVisibleElement) {
  if (!tab.matches(FLEX_LAYOUT_TAB_BUTTON_SELECTOR)) return null;
  const panel = findLinkedTabPanel(tab, isVisibleElement);
  if (!panel) return null;
  if (!findOpenOrdersBasicSubTab(panel, { isVisibleElement })
    || !findOpenOrdersConditionalSubTab(panel, { isVisibleElement })) return null;
  return panel;
}

function findFlexLayoutTabButtonForPanel(panel) {
  const tabId = panel?.getAttribute('role') === 'tabpanel' ? panel.getAttribute('aria-labelledby') : null;
  if (!tabId) return null;
  const tabs = findElementsById(panel.ownerDocument, tabId);
  if (tabs.length !== 1) return null;
  const [tab] = tabs;
  return tab.matches(FLEX_LAYOUT_TAB_BUTTON_SELECTOR) && tab.getAttribute('aria-controls') === panel.id ? tab : null;
}

/**
 * Where the "hide other symbols" checkbox may live for an Open Orders scope: inside the grid
 * layout's scope, or, in FlexLayout, also in the toolbar of the tab bar that owns the panel
 * (the toolbar shows the selected tab's checkbox, outside its panel).
 */
export function getOpenOrdersFilterSearchRoots(scope) {
  if (!scope) return [];
  const tab = findFlexLayoutTabButtonForPanel(scope);
  const tabBar = tab?.closest(FLEX_LAYOUT_TAB_BAR_SELECTOR);
  return tabBar ? [scope, tabBar] : [scope];
}

/**
 * Accepts one root, several roots (FlexLayout keeps the tab bar and the tab panel in separate
 * subtrees), or a function that resolves them. With a resolver, every wait re-resolves the roots:
 * when React replaces an observed root, the signal moves to the new nodes and reports a change.
 * Each root's parent is observed for child changes, so a replacement wakes a pending wait at once.
 */
export function createAccountOrdersMutationSignal(observationRoots) {
  const resolve = typeof observationRoots === 'function' ? observationRoots : () => observationRoots;
  const normalize = (value) => (Array.isArray(value) ? value : [value]).filter(Boolean);
  let roots = normalize(resolve());
  const MutationObserverClass = roots[0]?.ownerDocument?.defaultView?.MutationObserver;
  if (!roots.length || !MutationObserverClass) return null;

  let version = 0;
  let pendingFinish = null;
  const notify = () => {
    version += 1;
    pendingFinish?.('changed');
  };
  const observer = new MutationObserverClass(notify);
  const observeRoots = () => {
    for (const root of roots) {
      observer.observe(root, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['aria-selected', 'aria-checked', 'class', 'style'],
      });
    }
    for (const root of roots) {
      const parent = root.parentElement;
      if (parent && !roots.includes(parent)) observer.observe(parent, { childList: true });
    }
  };
  observeRoots();
  const refreshRoots = () => {
    const fresh = normalize(resolve());
    if (!fresh.length || (fresh.length === roots.length && fresh.every((root, index) => root === roots[index]))) return;
    observer.disconnect();
    roots = fresh;
    observeRoots();
    version += 1;
  };

  return {
    get version() {
      return version;
    },
    waitForChange(afterVersion, timeoutMs) {
      refreshRoots();
      if (version !== afterVersion) return Promise.resolve('changed');
      return new Promise((resolve) => {
        let timer = null;
        const finish = (result) => {
          if (pendingFinish !== finish) return;
          pendingFinish = null;
          if (timer) clearTimeout(timer);
          resolve(result);
        };
        pendingFinish = finish;
        timer = setTimeout(() => finish('timeout'), timeoutMs);
      });
    },
    dispose() {
      observer.disconnect();
      pendingFinish?.('disposed');
    },
  };
}

export async function waitForAccountOrdersMutationState(
  observationRoot,
  readState,
  timeoutMs,
  abortSignal = null,
) {
  throwIfAborted(abortSignal);
  const currentState = readState();
  if (currentState) return currentState;
  const signal = createAccountOrdersMutationSignal(observationRoot);
  if (!signal) return null;
  const deadline = Date.now() + timeoutMs;

  try {
    while (true) {
      throwIfAborted(abortSignal);
      const version = signal.version;
      const state = readState();
      if (state) return state;
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) return readState();
      await waitForPromiseOrAbort(
        signal.waitForChange(version, remainingMs),
        abortSignal,
      );
    }
  } finally {
    signal.dispose();
  }
}

function hasAccountOrdersTabs(node, isVisibleElement) {
  const tabTexts = findAccountTabCandidates(node, isVisibleElement)
    .map(getNormalizedText)
    .join(' ');
  return (
    includesBinancePageText(tabTexts, BINANCE_PAGE_TEXT.accountOrders.positionTab) &&
    includesBinancePageText(tabTexts, BINANCE_PAGE_TEXT.accountOrders.openOrdersTab) &&
    includesBinancePageText(tabTexts, BINANCE_PAGE_TEXT.accountOrders.historyTab)
  );
}

function containsNestedAccountOrdersGroupOutsideTab(node, tab, isVisibleElement) {
  return Array.from(node.children).some((child) => (
    !child.contains(tab) && hasAccountOrdersTabs(child, isVisibleElement)
  ));
}

function hasOpenOrdersPanelText(node) {
  return includesBinancePageText(
    getNormalizedText(node),
    BINANCE_PAGE_TEXT.accountOrders.panelEvidence,
  );
}

function hasOpenOrdersPanelEvidence(node, {
  findHideOtherSymbolCheckbox,
  findCurrentSymbolCancelAllButton,
}) {
  if (findCurrentSymbolCancelAllButton(node)) return true;
  return Boolean(findHideOtherSymbolCheckbox(node) && hasOpenOrdersPanelText(node));
}

function isOpenOrdersBasicSubTabText(text) {
  return startsWithBinancePageText(text, BINANCE_PAGE_TEXT.accountOrders.basicSubTab);
}

function isOpenOrdersConditionalSubTabText(text) {
  return startsWithBinancePageText(text, BINANCE_PAGE_TEXT.accountOrders.conditionalSubTab);
}

/** FlexLayout adds an "All" sub-tab, selected by default; it is restorable but never a Cancel All scope. */
function isOpenOrdersAllSubTabText(text) {
  return startsWithBinancePageText(text, BINANCE_PAGE_TEXT.accountOrders.allSubTab);
}

function isKnownOpenOrdersSubTabText(text) {
  return isOpenOrdersBasicSubTabText(text)
    || isOpenOrdersConditionalSubTabText(text)
    || isOpenOrdersAllSubTabText(text);
}

function isAccountPositionTabText(text) {
  return matchesBinancePageText(text, BINANCE_PAGE_TEXT.accountOrders.positionTab)
    || parseBinanceTabCount(text, BINANCE_PAGE_TEXT.accountOrders.positionTab) !== null;
}

export function parseAccountPositionTabCount(text) {
  return parseBinanceTabCount(text, BINANCE_PAGE_TEXT.accountOrders.positionTab);
}

export function findOpenOrdersBasicSubTab(root, { isVisibleElement }) {
  return Array.from(root.querySelectorAll('[role="tab"]'))
    .find((tab) => isVisibleElement(tab) && isOpenOrdersBasicSubTabText(getNormalizedText(tab))) || null;
}

export function findOpenOrdersConditionalSubTab(root, { isVisibleElement }) {
  return Array.from(root.querySelectorAll('[role="tab"]'))
    .find((tab) => isVisibleElement(tab) && isOpenOrdersConditionalSubTabText(getNormalizedText(tab))) || null;
}

export function findSelectedOpenOrdersSubTab(root, { isVisibleElement }) {
  return Array.from(root.querySelectorAll('[role="tab"][aria-selected="true"]'))
    .find((tab) => isVisibleElement(tab) && isKnownOpenOrdersSubTabText(getNormalizedText(tab))) || null;
}

export function getOpenOrdersSubTabIdentity(tab) {
  if (!isKnownOpenOrdersSubTabText(getNormalizedText(tab))) return null;
  return getTabIdentity(tab);
}

export function findOpenOrdersSubTabByIdentity(root, identity, { isVisibleElement }) {
  if (!root || !identity) return null;
  const tabs = Array.from(root.querySelectorAll('[role="tab"]'))
    .filter((tab) => (
      isVisibleElement(tab) &&
      getOpenOrdersSubTabIdentity(tab) === identity
    ));
  return tabs.length === 1 ? tabs[0] : null;
}

export function isAccountOrdersTab(tab, { isVisibleElement }) {
  let node = tab.parentElement;
  let depth = 0;
  while (node && node !== tab.ownerDocument.body && depth < 5) {
    if (
      hasAccountOrdersTabs(node, isVisibleElement) &&
      !containsNestedAccountOrdersGroupOutsideTab(node, tab, isVisibleElement)
    ) {
      return true;
    }
    node = node.parentElement;
    depth += 1;
  }
  return false;
}

export function getAccountOrdersTabGroup(tab, { isVisibleElement }) {
  let node = tab?.parentElement;
  let depth = 0;
  while (node && node !== tab.ownerDocument.body && depth < 5) {
    if (
      hasAccountOrdersTabs(node, isVisibleElement) &&
      !containsNestedAccountOrdersGroupOutsideTab(node, tab, isVisibleElement)
    ) {
      return node;
    }
    node = node.parentElement;
    depth += 1;
  }
  return null;
}

export function findOpenOrdersTab(root, { isVisibleElement }) {
  const tabs = findAccountTabCandidates(root, isVisibleElement)
    .filter((tab) => isOpenOrdersTabText(getNormalizedText(tab)));
  const accountTabs = tabs.filter((tab) => isAccountOrdersTab(tab, { isVisibleElement }));
  return accountTabs.length === 1 ? accountTabs[0] : null;
}

/**
 * Elements whose mutations reflect account-orders state. The grid layout keeps tabs and panes in
 * one widget. FlexLayout keeps the tab bar (tabs and the filter checkbox) apart from the tab panel,
 * and their common ancestor also holds the live orderbook, so both are observed directly.
 */
export function getAccountOrdersObservationRoots(root, { isVisibleElement }) {
  const tab = findOpenOrdersTab(root, { isVisibleElement });
  const tabGroup = getAccountOrdersTabGroup(tab, { isVisibleElement });
  if (!tabGroup) return null;
  if (tab.matches(FLEX_LAYOUT_TAB_BUTTON_SELECTOR)) {
    const tabBar = tab.closest(FLEX_LAYOUT_TAB_BAR_SELECTOR);
    if (!tabBar) return null;
    const panel = findLinkedTabPanel(tab, isVisibleElement);
    return panel ? [tabBar, panel] : [tabBar];
  }
  return [tabGroup.closest('.react-grid-item') || tabGroup.parentElement];
}

export function getAccountOrdersTabIdentity(tab) {
  return tab ? getTabIdentity(tab) : null;
}

export function findAccountOrdersTabByIdentity(root, identity, { isVisibleElement }) {
  if (!identity) return null;
  const openOrdersTab = findOpenOrdersTab(root, { isVisibleElement });
  if (!openOrdersTab) return null;
  const tabGroup = getAccountOrdersTabGroup(openOrdersTab, { isVisibleElement });
  if (!tabGroup) return null;
  const tabs = findAccountTabCandidates(tabGroup, isVisibleElement)
    .filter((tab) => getAccountOrdersTabIdentity(tab) === identity);
  return tabs.length === 1 ? tabs[0] : null;
}

export function findAccountPositionTab(root, { isVisibleElement }) {
  const accountGroups = new Set();
  for (const tab of findAccountTabCandidates(root, isVisibleElement)) {
    if (!isOpenOrdersTabText(getNormalizedText(tab))) continue;
    const group = getAccountOrdersTabGroup(tab, { isVisibleElement });
    if (group) accountGroups.add(group);
  }
  if (accountGroups.size !== 1) return null;

  const [group] = accountGroups;
  const positionTabs = findAccountTabCandidates(group, isVisibleElement)
    .filter((tab) => isAccountPositionTabText(getNormalizedText(tab)));
  return positionTabs.length === 1 ? positionTabs[0] : null;
}

export function findSelectedAccountOrdersTab(root, { isVisibleElement }) {
  const openOrdersTab = findOpenOrdersTab(root, { isVisibleElement });
  if (!openOrdersTab) return null;
  const tabGroup = getAccountOrdersTabGroup(openOrdersTab, { isVisibleElement });
  if (!tabGroup) return null;
  return findAccountTabCandidates(tabGroup, isVisibleElement, '[role="tab"][aria-selected="true"]')[0] || null;
}

/**
 * Names what is missing when no Open Orders scope is found, so a failure says whether the tab was left,
 * absent, or showed no recognizable list.
 */
export function describeMissingOpenOrdersScope(root, { isVisibleElement }) {
  const tab = findOpenOrdersTab(root, { isVisibleElement });
  if (!tab) return { reason: 'tab_not_found', selectedTab: null };
  if (tab.getAttribute('aria-selected') === 'true') return { reason: 'panel_not_found', selectedTab: null };
  const group = getAccountOrdersTabGroup(tab, { isVisibleElement });
  const selected = group
    ? findAccountTabCandidates(group, isVisibleElement).filter((candidate) => candidate.getAttribute('aria-selected') === 'true')
    : [];
  return { reason: 'tab_not_selected', selectedTab: selected.length === 1 ? getNormalizedText(selected[0]) : null };
}

export function getActiveOpenOrdersScope(root, {
  isVisibleElement,
  findHideOtherSymbolCheckbox,
  findCurrentSymbolCancelAllButton,
}) {
  const tab = findOpenOrdersTab(root, { isVisibleElement });
  if (!tab || tab.getAttribute('aria-selected') !== 'true') return null;

  // The grid layout has one `#OPEN_ORDERS` scope; FlexLayout has a linked tabpanel instead.
  // Exactly one of the two layouts must be recognized, never one as a fallback for the other.
  const gridScopes = Array.from(root.querySelectorAll('[id="OPEN_ORDERS"]'))
    .filter((scope) => (
      isVisibleElement(scope) &&
      hasOpenOrdersPanelEvidence(scope, {
      findHideOtherSymbolCheckbox,
      findCurrentSymbolCancelAllButton,
      })
    ));
  const flexPanel = findFlexLayoutOpenOrdersPanel(tab, isVisibleElement);
  if (gridScopes.length === 1 && !flexPanel) return gridScopes[0];
  if (gridScopes.length === 0 && flexPanel) return flexPanel;
  return null;
}
