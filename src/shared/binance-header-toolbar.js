import { BINANCE_SCRIPT_LAYERS } from './binance-layers.js';
import { BINANCE_THEME } from './binance-theme.js';

/**
 * A userscript button group in the Binance page header, shared by every userscript.
 *
 * The header is a flex row: logos, the native menu list (`.header-menu-list`, ending with "More"),
 * a flexible spacer (`.header-children`, `flex: 1 1 0%`), then the account icons. The group sits
 * directly before the spacer, so native menu items, including any Binance adds after "More", always
 * come first and push the group right; nothing is positioned by coordinates. A visible divider and
 * a tinted chip keep the group visually separate from the native menu.
 *
 * When the header narrows, the group shrinks long before the native menu does. Items that no longer
 * fit move into a "⋯" dropdown; every sync first retries the expanded row, so widening the window
 * restores it.
 */
export const HEADER_TOOLBAR_ATTRIBUTE = 'data-jh-header-toolbar';
export const HEADER_TOOLBAR_ITEM_ATTRIBUTE = 'data-jh-header-toolbar-item';
const ITEMS_ATTRIBUTE = 'data-jh-header-toolbar-items';
const MORE_ATTRIBUTE = 'data-jh-header-toolbar-more';
const ORDER_ATTRIBUTE = 'data-jh-header-toolbar-order';

const NATIVE_MENU_SELECTOR = 'header > .header-menu-list';
const NATIVE_SPACER_CLASS = 'header-children';

const TOOLBAR_STYLE = [
  'position:relative',
  'display:flex',
  'align-items:center',
  'align-self:center',
  // Shrinks about a thousand times faster than the native menu, which keeps flex-shrink 1.
  'flex:0 1000 auto',
  'min-width:0',
  'height:28px',
  'margin-left:16px',
  'padding-left:16px',
  `border-left:1px solid ${BINANCE_THEME.line}`,
].join(';');

const EXPANDED_ITEMS_STYLE = [
  'display:flex',
  'align-items:center',
  'gap:12px',
  'min-width:0',
  'height:100%',
  'padding:0 10px',
  'overflow:hidden',
  'border-radius:6px',
  `background:${BINANCE_THEME.rowHighlight}`,
].join(';');

const DROPDOWN_ITEMS_STYLE = [
  'position:absolute',
  'top:calc(100% + 8px)',
  'left:0',
  `z-index:${BINANCE_SCRIPT_LAYERS.headerToolbarMenu}`,
  'flex-direction:column',
  'align-items:flex-start',
  'gap:10px',
  'padding:10px 12px',
  'border-radius:6px',
  `border:1px solid ${BINANCE_THEME.line}`,
  `background:${BINANCE_THEME.raised}`,
  `box-shadow:0 4px 12px ${BINANCE_THEME.shadow}`,
].join(';');

const MORE_STYLE = [
  'display:none',
  // Keeps its size so a header too narrow for it overflows the group and is detected.
  'flex:0 0 auto',
  'align-items:center',
  'justify-content:center',
  'width:28px',
  'height:28px',
  'padding:0',
  'border:0',
  'border-radius:6px',
  'font-size:16px',
  'line-height:1',
  'cursor:pointer',
  `color:${BINANCE_THEME.text}`,
  `background:${BINANCE_THEME.rowHighlight}`,
].join(';');

/** Closes the open dropdown when the user clicks outside the group; one per open dropdown. */
const outsideClickHandlers = new WeakMap();

/**
 * Returns the native header anchors, `null` while the header has not rendered, or throws when the
 * header no longer matches the contract above.
 */
function findHeaderAnchors(document) {
  const menus = document.querySelectorAll(NATIVE_MENU_SELECTOR);
  if (menus.length === 0) return null;
  if (menus.length > 1) throw new Error(`expected one native header menu list, found ${menus.length}`);
  const [menu] = menus;
  const header = menu.parentElement;
  const spacers = Array.from(header.children).filter((child) => child.classList.contains(NATIVE_SPACER_CLASS));
  if (spacers.length !== 1) throw new Error(`expected one native header spacer, found ${spacers.length}`);
  const [spacer] = spacers;
  if (!(menu.compareDocumentPosition(spacer) & menu.DOCUMENT_POSITION_FOLLOWING)) {
    throw new Error('native header spacer precedes the menu list');
  }
  // Native content in the spacer would come after the group; Binance's own content must stay first.
  if (spacer.textContent.trim() !== '' || spacer.querySelector('a, button, input, img, svg')) {
    throw new Error('native header spacer now holds content');
  }
  return { header, spacer };
}

function createToolbar(document) {
  const toolbar = document.createElement('div');
  toolbar.setAttribute(HEADER_TOOLBAR_ATTRIBUTE, '');
  toolbar.style.cssText = TOOLBAR_STYLE;
  const items = document.createElement('div');
  items.setAttribute(ITEMS_ATTRIBUTE, '');
  const more = document.createElement('button');
  more.type = 'button';
  more.setAttribute(MORE_ATTRIBUTE, '');
  more.setAttribute('aria-haspopup', 'true');
  more.textContent = '⋯';
  more.style.cssText = MORE_STYLE;
  more.addEventListener('click', () => setDropdownOpen(toolbar, toolbar.dataset.open !== 'true'));
  // Following an item link leaves the dropdown closed behind the new tab.
  items.addEventListener('click', (event) => {
    if (toolbar.dataset.mode === 'collapsed' && event.target.closest(`[${HEADER_TOOLBAR_ITEM_ATTRIBUTE}]`)) {
      setDropdownOpen(toolbar, false);
    }
  });
  toolbar.append(items, more);
  setMode(toolbar, 'expanded');
  return toolbar;
}

function parts(toolbar) {
  return {
    items: toolbar.querySelector(`:scope > [${ITEMS_ATTRIBUTE}]`),
    more: toolbar.querySelector(`:scope > [${MORE_ATTRIBUTE}]`),
  };
}

function setDropdownOpen(toolbar, open) {
  const { items, more } = parts(toolbar);
  toolbar.dataset.open = String(open);
  more.setAttribute('aria-expanded', String(open));
  if (toolbar.dataset.mode === 'collapsed') items.style.display = open ? 'flex' : 'none';
  const document = toolbar.ownerDocument;
  const previous = outsideClickHandlers.get(toolbar);
  if (previous) {
    document.removeEventListener('click', previous, true);
    outsideClickHandlers.delete(toolbar);
  }
  if (!open) return;
  const handler = (event) => {
    if (!toolbar.contains(event.target)) setDropdownOpen(toolbar, false);
  };
  outsideClickHandlers.set(toolbar, handler);
  document.addEventListener('click', handler, true);
}

function setMode(toolbar, mode) {
  const { items, more } = parts(toolbar);
  toolbar.dataset.mode = mode;
  // A header too narrow even for "⋯" hides the group rather than letting it overlap native icons.
  toolbar.style.visibility = mode === 'hidden' ? 'hidden' : '';
  if (mode === 'hidden') toolbar.setAttribute('aria-hidden', 'true');
  else toolbar.removeAttribute('aria-hidden');
  if (mode === 'expanded') {
    items.style.cssText = EXPANDED_ITEMS_STYLE;
    more.style.display = 'none';
    setDropdownOpen(toolbar, false);
  } else {
    items.style.cssText = DROPDOWN_ITEMS_STYLE;
    more.style.display = 'flex';
    items.style.display = toolbar.dataset.open === 'true' ? 'flex' : 'none';
  }
}

/**
 * Shows the expanded row when every item fits, the "⋯" dropdown when only that button fits, and
 * hides the group when not even that fits. An open dropdown stays until the user closes it.
 */
function fitToolbar(toolbar) {
  if (toolbar.dataset.mode === 'collapsed' && toolbar.dataset.open === 'true') return;
  setMode(toolbar, 'expanded');
  const { items } = parts(toolbar);
  if (items.scrollWidth <= items.clientWidth + 1) return;
  setMode(toolbar, 'collapsed');
  if (toolbar.scrollWidth > toolbar.clientWidth + 1) setMode(toolbar, 'hidden');
}

function insertInOrder(items, element, order) {
  element.setAttribute(ORDER_ATTRIBUTE, String(order));
  const next = Array.from(items.children).find(
    (child) => child !== element && Number(child.getAttribute(ORDER_ATTRIBUTE)) > order,
  );
  if (next) {
    if (element.nextElementSibling !== next) items.insertBefore(element, next);
  } else if (items.lastElementChild !== element) {
    items.append(element);
  }
}

/**
 * Keeps one item `id` in the header group, ordered by `order` among the items of every userscript.
 * `create(document)` builds the item once; `update(element)` refreshes it on every sync. Returns
 * `mounted` or `header-not-ready`; throws when the native header no longer matches its contract.
 */
export function syncHeaderToolbarItem(document, { id, order, create, update }) {
  if (typeof id !== 'string' || id === '') throw new Error('header toolbar item requires an id');
  if (!Number.isFinite(order)) throw new Error(`header toolbar item ${id} requires a numeric order`);
  const selector = `[${HEADER_TOOLBAR_ITEM_ATTRIBUTE}="${id}"]`;
  let anchors;
  try {
    anchors = findHeaderAnchors(document);
  } catch (error) {
    removeHeaderToolbarItem(document, id);
    throw error;
  }
  if (!anchors) {
    removeHeaderToolbarItem(document, id);
    return 'header-not-ready';
  }
  const { header, spacer } = anchors;
  const toolbars = Array.from(document.querySelectorAll(`[${HEADER_TOOLBAR_ATTRIBUTE}]`));
  let toolbar = toolbars.find((candidate) => candidate.parentElement === header) || null;
  for (const stale of toolbars) {
    if (stale !== toolbar) {
      setDropdownOpen(stale, false);
      stale.remove();
    }
  }
  if (!toolbar) toolbar = createToolbar(document);
  if (toolbar.nextElementSibling !== spacer) spacer.before(toolbar);

  const { items } = parts(toolbar);
  const matches = Array.from(document.querySelectorAll(selector));
  let element = matches.find((candidate) => candidate.parentElement === items) || null;
  for (const stale of matches) {
    if (stale !== element) stale.remove();
  }
  if (!element) {
    element = create(document);
    element.setAttribute(HEADER_TOOLBAR_ITEM_ATTRIBUTE, id);
  }
  insertInOrder(items, element, order);
  update(element);
  fitToolbar(toolbar);
  return 'mounted';
}

/** Removes item `id`; the group itself leaves the header with its last item. */
export function removeHeaderToolbarItem(document, id) {
  for (const element of document.querySelectorAll(`[${HEADER_TOOLBAR_ITEM_ATTRIBUTE}="${id}"]`)) {
    element.remove();
  }
  for (const toolbar of document.querySelectorAll(`[${HEADER_TOOLBAR_ATTRIBUTE}]`)) {
    if (parts(toolbar).items?.children.length) continue;
    setDropdownOpen(toolbar, false);
    toolbar.remove();
  }
}
