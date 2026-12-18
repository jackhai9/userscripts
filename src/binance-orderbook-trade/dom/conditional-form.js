import { BINANCE_PAGE_TEXT, matchesBinancePageText } from '../contracts/binance-page-text.js';

const FORM_TEXT = BINANCE_PAGE_TEXT.conditionalForm;
const PRICE_TYPE_LABELS = Object.values(FORM_TEXT.priceType).flat();
const TRIGGER_TYPE_LABELS = Object.values(FORM_TEXT.triggerType).flat();

function visibleElements(root, selector, { panelId, isVisibleElement }) {
  return Array.from(root.querySelectorAll(selector))
    .filter((element) => !element.closest(`#${panelId}`) && isVisibleElement(element));
}

export function readConditionalSelectValue(combobox) {
  return String(combobox?.textContent || '').replace(/\s+/g, ' ').trim();
}

/**
 * The conditional form has two native selects without stable IDs (2026-12-18): the price type
 * (限价 / 市价 / 最优价) and the trigger type (最新 / 标记). Each is recognized by the value it shows,
 * outside the order-type tab list. Exactly one of each is required; anything else is a structure change.
 */
export function findConditionalFormSelects(root, options) {
  const comboboxes = visibleElements(root, '[role="combobox"]', options)
    .filter((combobox) => !combobox.closest('[role="tablist"]'));
  const priceTypes = comboboxes.filter((combobox) => (
    matchesBinancePageText(readConditionalSelectValue(combobox), PRICE_TYPE_LABELS)));
  const triggerTypes = comboboxes.filter((combobox) => (
    matchesBinancePageText(readConditionalSelectValue(combobox), TRIGGER_TYPE_LABELS)));
  if (priceTypes.length !== 1 || triggerTypes.length !== 1) {
    return {
      ok: false,
      detail: `${priceTypes.length} price-type and ${triggerTypes.length} trigger-type selects among ${comboboxes.length} form comboboxes; expected 1 and 1`,
    };
  }
  return { ok: true, priceType: priceTypes[0], triggerType: triggerTypes[0] };
}

/** Binance opens a select from its trigger wrapper, as the live probe did with element.click(). */
export function findConditionalSelectTrigger(combobox) {
  return combobox.closest('.bn-select-trigger');
}

/**
 * The open select's options are portaled; the combobox names their list with aria-controls. Returns
 * null while that list is not shown, else the one option with the label (or null) and the match count.
 */
export function findConditionalSelectOption(combobox, labels, { isVisibleElement }) {
  const listId = combobox.getAttribute('aria-controls');
  const list = listId ? combobox.ownerDocument.getElementById(listId) : null;
  if (!list || !isVisibleElement(list)) return null;
  const options = Array.from(list.querySelectorAll('[role="option"]'))
    .filter((option) => isVisibleElement(option) && matchesBinancePageText(option.textContent, labels));
  return { option: options.length === 1 ? options[0] : null, matches: options.length };
}

/** A checked TP/SL switch attaches extra orders to the request; the click never sends those. */
export function isConditionalTakeProfitStopLossChecked(root, options) {
  return visibleElements(root, '[role="checkbox"]', options).some((checkbox) => (
    matchesBinancePageText(checkbox.textContent, FORM_TEXT.takeProfitStopLoss)
    && checkbox.getAttribute('aria-checked') === 'true'
  ));
}

/**
 * The checked state of each trade form option checkbox (role=checkbox, aria-checked) by its label:
 * true or false when exactly one visible checkbox carries the label, otherwise null.
 */
export function readTradeFormOptionStates(root, options) {
  const checkboxes = visibleElements(root, '[role="checkbox"]', options);
  return Object.fromEntries(Object.entries(BINANCE_PAGE_TEXT.tradeFormOptions).map(([key, labels]) => {
    const matches = checkboxes.filter((checkbox) => matchesBinancePageText(checkbox.textContent, labels));
    return [key, matches.length === 1 ? matches[0].getAttribute('aria-checked') === 'true' : null];
  }));
}
