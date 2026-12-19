import { BINANCE_THEME } from '../../shared/binance-theme.js';

/**
 * Binance's order form keeps Limit and Market as plain tabs plus one slot tab whose hover menu picks Post Only,
 * Conditional, Trailing Stop, TWAP or Scaled; the slot shows, and carries the tab key of, the type last picked
 * there. The menu is portaled: its listbox has the ID named by the slot combobox's `aria-controls`, and each
 * option a stable `data-testid`. It opens on hover only, which React derives from mouseover and mouseout;
 * a click on the trigger does nothing. Verified on the live page on 2026-12-18.
 *
 * The user's layout fixes four entries: "Limit | Conditional | Market | Post Only ▾". Conditional becomes a fixed
 * button and leaves the menu; the rest stays native.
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

const LIMIT_TAB_KEY = 'LIMIT';
const CONDITIONAL_TAB_KEY = 'CONDITIONAL';
const POST_ONLY_TAB_KEY = 'POST_ONLY';
const NATIVE_TAB_CLASSES = ['bn-tab', 'bn-tab__default', 'data-font-3'];

/**
 * The fixed button carries Conditional, so the menu no longer offers it. A slot holding Conditional reads as
 * the Post Only it switches back to, without the underline Binance draws under the selected tab (its ::after),
 * so only the fixed button is underlined. Binance's slot keeps the type last picked in the menu also while Limit
 * or Market is selected, so this follows the slot's own type, not the selected one. A slot holding Post Only
 * shows the same short label instead of Binance's "只做Maker (Post Only)", which made the row wider than the
 * 312px form so it scrolled Limit out of view (NVDAUSDT, 2026-12-18). Only the display changes: the native
 * text stays in the DOM for the Post Only checks.
 *
 * Binance underlines the selected tab with a 16px bar in its light button yellow `--color-BtnBg` (read 2026-12-19),
 * too faint for the user to see which type is active. In this row only, the bar is 24px wide, which
 * still fits the 28px Limit and Market tabs, and takes the deeper `--color-PrimaryYellow`.
 */
export function buildOrderTypeTabsCss() {
  const conditionalSlot = `[${ORDER_TYPE_SLOT_ATTR}="${CONDITIONAL_TAB_KEY}"]`;
  const shortLabelSlots = [CONDITIONAL_TAB_KEY, POST_ONLY_TAB_KEY].map(key => `[${ORDER_TYPE_SLOT_ATTR}="${key}"]`);
  return `
    [${ORDER_TYPE_TABS_ATTR}] > .bn-tab__default::after {
      width: 24px;
      background-image: none;
      background-color: ${BINANCE_THEME.yellow};
    }
    ${conditionalSlot} .bn-select-field {
      color: var(--color-SecondaryText) !important;
    }
    ${conditionalSlot}::after {
      opacity: 0 !important;
    }
    ${shortLabelSlots.map(slot => `${slot} .bn-select-field-input > [data-testid]`).join(',\n    ')} {
      display: none !important;
    }
    ${shortLabelSlots.map(slot => `${slot} .bn-select-field-input::before`).join(',\n    ')} {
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

/** Whether the slot holds Conditional, which it keeps after the user selects Limit or Market. */
export function orderTypeSlotHoldsConditional(slot) {
  return tabKey(slot) === CONDITIONAL_TAB_KEY;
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
 * Marks the slot with the type it holds and keeps the fixed Conditional button before Market. Writes
 * only what changed, because the caller observes this list. Returns the button, or null when the list does
 * not have the shape described above.
 */
export function syncOrderTypeTabs(tabList, { conditionalLabel, postOnlyLabel, onConditionalClick }) {
  const marketTab = findOrderTypeTab(tabList, 'MARKET');
  const slot = findOrderTypeMenuSlot(tabList);
  const fieldInput = slot?.querySelector('.bn-select-field-input');
  if (!marketTab || !slot || !fieldInput || !findOrderTypeTab(tabList, LIMIT_TAB_KEY)) return null;

  setAttributeIfChanged(tabList, ORDER_TYPE_TABS_ATTR, '');
  const selectedKey = readSelectedOrderTypeKey(tabList) || '';
  for (const tab of nativeTabs(tabList)) {
    if (tab === slot) setAttributeIfChanged(tab, ORDER_TYPE_SLOT_ATTR, tabKey(slot));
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

/** Marks an open menu so that it hides Conditional; Binance re-creates the menu on every open. */
export function markOrderTypeMenu(menu) {
  setAttributeIfChanged(menu, ORDER_TYPE_MENU_ATTR, '');
}

function setAttributeIfChanged(element, name, value) {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}
