/**
 * Binance's order form keeps Limit and Market as plain tabs plus one slot tab whose hover menu picks Post Only,
 * Conditional, Trailing Stop, TWAP or Scaled; the slot shows, and carries the tab key of, the type last picked
 * there. The menu is portaled: its listbox has the ID named by the slot combobox's `aria-controls`, and each
 * option a stable `data-testid`. It opens on hover only, which React derives from mouseover and mouseout;
 * a click on the trigger does nothing. Verified on the live page on 2026-12-18.
 *
 * The user's layout puts Conditional first and Limit into that menu: "Conditional | Market | Post Only ▾".
 */

export const ORDER_TYPE_MENU_OPTION = Object.freeze({
  postOnly: 'postOnly',
  conditional: 'conditional',
});

export const ORDER_TYPE_TABS_ATTR = 'data-jh-order-type-tabs';
export const ORDER_TYPE_SLOT_ATTR = 'data-jh-order-type-slot';
export const ORDER_TYPE_SLOT_LABEL_ATTR = 'data-jh-order-type-label';
export const ORDER_TYPE_MENU_ATTR = 'data-jh-order-type-menu';
export const ORDER_TYPE_CONDITIONAL_BUTTON_ATTR = 'data-jh-order-type-conditional';
export const ORDER_TYPE_LIMIT_OPTION_ATTR = 'data-jh-order-type-limit';

const LIMIT_TAB_KEY = 'LIMIT';
const CONDITIONAL_TAB_KEY = 'CONDITIONAL';
const NATIVE_TAB_CLASSES = ['bn-tab', 'bn-tab__default', 'data-font-3'];
const NATIVE_OPTION_CLASSES = ['bn-select-option', 'icon', 'gap-2'];

/**
 * Limit stays reachable from the menu, and shows in place while it is the selected type. While Conditional is
 * selected the fixed button carries it, so the slot reads as the Post Only it switches back to.
 */
export function buildOrderTypeTabsCss() {
  const tabs = `[${ORDER_TYPE_TABS_ATTR}]`;
  const conditionalSlot = `[${ORDER_TYPE_TABS_ATTR}="${CONDITIONAL_TAB_KEY}"] > [${ORDER_TYPE_SLOT_ATTR}]`;
  return `
    ${tabs} > [role="tab"][data-tab-key="${LIMIT_TAB_KEY}"][aria-selected="false"] {
      display: none !important;
    }
    ${conditionalSlot} .bn-select-field {
      color: var(--color-SecondaryText) !important;
    }
    ${conditionalSlot} .bn-select-field-input > [data-testid] {
      display: none !important;
    }
    ${conditionalSlot} .bn-select-field-input::before {
      content: attr(${ORDER_TYPE_SLOT_LABEL_ATTR});
      padding-right: 4px;
      white-space: nowrap;
    }
    [${ORDER_TYPE_MENU_ATTR}] > [role="option"][data-testid="${ORDER_TYPE_MENU_OPTION.conditional}"] {
      display: none !important;
    }
  `;
}

function tabKey(tab) {
  return String(tab?.getAttribute('data-tab-key') || '').toUpperCase();
}

export function findOrderTypeTabList(marketTab) {
  const list = marketTab?.parentElement;
  return list?.getAttribute('role') === 'tablist' ? list : null;
}

function nativeTabs(tabList) {
  return Array.from(tabList.children).filter((tab) => (
    tab.getAttribute('role') === 'tab' && tab.hasAttribute('data-tab-key')
  ));
}

export function findOrderTypeTab(tabList, key) {
  const tabs = nativeTabs(tabList).filter((tab) => tabKey(tab) === key);
  return tabs.length === 1 ? tabs[0] : null;
}

export function findOrderTypeMenuSlot(tabList) {
  const slots = nativeTabs(tabList).filter((tab) => (
    tab.querySelector('[role="combobox"][aria-haspopup="listbox"]')
  ));
  return slots.length === 1 ? slots[0] : null;
}

export function readSelectedOrderTypeKey(tabList) {
  const selected = nativeTabs(tabList).filter((tab) => tab.getAttribute('aria-selected') === 'true');
  return selected.length === 1 ? tabKey(selected[0]) : null;
}

export function findOrderTypeMenu(slot) {
  const id = slot.querySelector('[role="combobox"]')?.getAttribute('aria-controls');
  if (!id) return null;
  const menu = slot.ownerDocument.getElementById(id);
  return menu?.getAttribute('role') === 'listbox' ? menu : null;
}

export function findOrderTypeMenuOption(menu, testId) {
  return Array.from(menu.children).find((option) => (
    option.getAttribute('role') === 'option' && option.getAttribute('data-testid') === testId
  )) || null;
}

export function hoverOrderTypeMenuSlot(slot, entering) {
  const trigger = slot.querySelector('.bn-select-trigger');
  if (!trigger) return false;
  const doc = slot.ownerDocument;
  const view = doc.defaultView;
  const PointerCtor = view.PointerEvent || view.MouseEvent;
  const events = entering
    ? [['pointerover', PointerCtor], ['mouseover', view.MouseEvent]]
    : [['pointerout', PointerCtor], ['mouseout', view.MouseEvent]];
  for (const [type, EventCtor] of events) {
    trigger.dispatchEvent(new EventCtor(type, {
      bubbles: true,
      cancelable: true,
      view,
      relatedTarget: entering ? null : doc.body,
    }));
  }
  return true;
}

/**
 * Marks the tab list with the selected type and keeps the fixed Conditional button before Market. Writes
 * only what changed, because the caller observes this list. Returns the button, or null when the list does
 * not have the shape described above.
 */
export function syncOrderTypeTabs(tabList, { conditionalLabel, postOnlyLabel, onConditionalClick }) {
  const marketTab = findOrderTypeTab(tabList, 'MARKET');
  const slot = findOrderTypeMenuSlot(tabList);
  const fieldInput = slot?.querySelector('.bn-select-field-input');
  if (!marketTab || !slot || !fieldInput || !findOrderTypeTab(tabList, LIMIT_TAB_KEY)) return null;

  const selectedKey = readSelectedOrderTypeKey(tabList) || '';
  setAttributeIfChanged(tabList, ORDER_TYPE_TABS_ATTR, selectedKey);
  for (const tab of nativeTabs(tabList)) {
    if (tab === slot) setAttributeIfChanged(tab, ORDER_TYPE_SLOT_ATTR, '');
    else if (tab.hasAttribute(ORDER_TYPE_SLOT_ATTR)) tab.removeAttribute(ORDER_TYPE_SLOT_ATTR);
  }
  setAttributeIfChanged(fieldInput, ORDER_TYPE_SLOT_LABEL_ATTR, postOnlyLabel);

  let button = tabList.querySelector(`:scope > [${ORDER_TYPE_CONDITIONAL_BUTTON_ATTR}]`);
  if (!button) {
    button = tabList.ownerDocument.createElement('div');
    button.setAttribute(ORDER_TYPE_CONDITIONAL_BUTTON_ATTR, '');
    button.setAttribute('role', 'button');
    button.tabIndex = 0;
    button.classList.add(...NATIVE_TAB_CLASSES);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      onConditionalClick();
    });
  }
  if (button.nextElementSibling !== marketTab) tabList.insertBefore(button, marketTab);
  if (button.textContent !== conditionalLabel) button.textContent = conditionalLabel;
  const active = selectedKey === CONDITIONAL_TAB_KEY;
  if (button.classList.contains('active') !== active) button.classList.toggle('active', active);
  setAttributeIfChanged(button, 'aria-pressed', String(active));
  return button;
}

/** Adds Limit to an open menu; Binance re-creates the menu on every open. */
export function decorateOrderTypeMenu(menu, { limitLabel, limitSelected, onLimitClick }) {
  setAttributeIfChanged(menu, ORDER_TYPE_MENU_ATTR, '');
  let option = menu.querySelector(`:scope > [${ORDER_TYPE_LIMIT_OPTION_ATTR}]`);
  if (!option) {
    option = menu.ownerDocument.createElement('div');
    option.setAttribute(ORDER_TYPE_LIMIT_OPTION_ATTR, '');
    option.setAttribute('role', 'option');
    option.classList.add(...NATIVE_OPTION_CLASSES);
    option.textContent = limitLabel;
    option.addEventListener('click', (event) => {
      event.stopPropagation();
      onLimitClick();
    });
    menu.prepend(option);
  }
  option.classList.toggle('active', limitSelected);
  setAttributeIfChanged(option, 'aria-selected', String(limitSelected));
  return option;
}

function setAttributeIfChanged(element, name, value) {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}
