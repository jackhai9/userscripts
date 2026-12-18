import { findTradePanelInsertionPoint } from './trade-form.js';

/**
 * Keeps the panel in Binance's trade header without reading layout.
 *
 * `wait()` covers a page whose header has not mounted yet: structural mutations wake a render once the
 * insertion contract holds. Some pages never satisfy it (one-way mode, signed out), so a document-wide
 * observer must not stay attached for those: each episode expires after `waitLimitMs` and leaves recovery
 * to the route watchdog. Only `stop()` or `watch()` (hiding, route exit, placement) starts a new episode;
 * repeated failed renders cannot re-arm an expired one.
 *
 * `watch(panel)` covers a placed panel. React may replace the header or the row the panel sits before, which
 * takes the panel out of the page or out of place; the childList of each ancestor (no subtree) shows that
 * without watching the form's own updates, and the callback compares node identities only.
 */
export function createPanelPlacementObserver(document, {
  panelId, onReady, waitLimitMs, setTimeout, clearTimeout,
}) {
  if (!(waitLimitMs > 0) || typeof setTimeout !== 'function' || typeof clearTimeout !== 'function') {
    throw new Error('Panel placement observer requires a positive wait limit and timer functions');
  }
  const view = document.defaultView;
  const ownedSelector = `#${panelId}`;
  let mutationObserver = null;
  let expiryTimer = null;
  let expired = false;
  let placementObserver = null;

  function isOwned(node) {
    const element = node.nodeType === view.Node.ELEMENT_NODE ? node : node.parentElement;
    return Boolean(element?.closest(ownedSelector));
  }

  function containsModeTabs(node) {
    return node.nodeType === view.Node.ELEMENT_NODE
      && (node.id === 'position-direction' || Boolean(node.querySelector('#position-direction')));
  }

  function isNativeModeTabsChange(nodes) {
    for (const node of nodes) {
      if (!isOwned(node) && containsModeTabs(node)) return true;
    }
    return false;
  }

  function hasNativeNode(nodes) {
    for (const node of nodes) {
      if (!isOwned(node)) return true;
    }
    return false;
  }

  function touchesNativePlacement(mutation) {
    const tabs = document.getElementById('position-direction');
    // Text changes matter only for the mode labels; checking them first keeps
    // market-data text updates to one lookup and one containment test.
    if (mutation.type === 'characterData') return Boolean(tabs?.contains(mutation.target));
    if (isOwned(mutation.target)) return false;
    if (isNativeModeTabsChange(mutation.addedNodes) || isNativeModeTabsChange(mutation.removedNodes)) return true;
    if (!tabs || (!hasNativeNode(mutation.addedNodes) && !hasNativeNode(mutation.removedNodes))) return false;
    if (tabs.contains(mutation.target)) return true;
    // The insertion contract spans the tabs, column, row, and native header.
    let owner = tabs;
    for (let level = 0; owner && level < 4; level += 1, owner = owner.parentElement) {
      if (owner === mutation.target) return true;
    }
    return false;
  }

  function release() {
    mutationObserver?.disconnect();
    mutationObserver = null;
    placementObserver?.disconnect();
    placementObserver = null;
    if (expiryTimer !== null) clearTimeout(expiryTimer);
    expiryTimer = null;
  }

  function stop() {
    release();
    expired = false;
  }

  function wait() {
    if (expired || mutationObserver) return;
    placementObserver?.disconnect();
    placementObserver = null;
    expiryTimer = setTimeout(() => {
      expiryTimer = null;
      release();
      expired = true;
    }, waitLimitMs);
    mutationObserver = new view.MutationObserver(mutations => {
      if (!mutations.some(touchesNativePlacement)) return;
      if (findTradePanelInsertionPoint(document)) onReady();
    });
    mutationObserver.observe(document.documentElement, {
      childList: true, subtree: true, characterData: true,
    });
  }

  function watch(panel) {
    stop();
    const parent = panel.parentElement;
    const before = panel.nextElementSibling;
    placementObserver = new view.MutationObserver(() => {
      if (panel.isConnected && panel.parentElement === parent && panel.nextElementSibling === before) return;
      placementObserver.disconnect();
      placementObserver = null;
      onReady();
    });
    for (let ancestor = parent; ancestor && ancestor !== document.documentElement; ancestor = ancestor.parentElement) {
      placementObserver.observe(ancestor, { childList: true });
    }
  }

  return { wait, watch, stop };
}
