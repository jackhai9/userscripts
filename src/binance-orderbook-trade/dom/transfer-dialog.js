import { BINANCE_PAGE_TEXT, matchesBinancePageText } from '../contracts/binance-page-text.js';

export const TRANSFER_DIALOG_SELECTOR = '.bn-modal.transfer-warp';
export const TRANSFER_BUTTON_SELECTOR = '[data-testid="orderform-transfer-button"]';
export const TRANSFER_NOTICE_ATTRIBUTE = 'data-jh-transfer-notice';
const NOTICE_STYLE_ID = 'jh-transfer-notice-style';
/** Controls whose use means the person took over this opening. */
const MANUAL_CONTROL_SELECTOR = '[role="combobox"], [role="option"], button, .transfer-wallet_convert-icon';

function readAccountCode(element) {
  const text = element?.textContent ?? '';
  return Object.keys(BINANCE_PAGE_TEXT.transferAccount)
    .find((code) => matchesBinancePageText(text, BINANCE_PAGE_TEXT.transferAccount[code])) ?? null;
}

/** Svgs that name the transfer action: on the trading page, the icon beside the order form's available balance. */
export function findTransferIcons(document) {
  return Array.from(document.querySelectorAll('svg[aria-label]'))
    .filter((icon) => matchesBinancePageText(icon.getAttribute('aria-label'), BINANCE_PAGE_TEXT.transferAction));
}

/**
 * The control that a click on `target` used to open the transfer dialog from the order form: its transfer button,
 * or the transfer icon beside its available balance (same dialog, observed on 2026-12-19). Otherwise `null`.
 */
export function findTransferOpener(target) {
  const button = target.closest?.(TRANSFER_BUTTON_SELECTOR);
  if (button) return button;
  const icon = target.closest?.('svg[aria-label]');
  return icon && matchesBinancePageText(icon.getAttribute('aria-label'), BINANCE_PAGE_TEXT.transferAction) ? icon : null;
}

export function findTransferDialog(document) {
  return document.querySelector(TRANSFER_DIALOG_SELECTOR);
}

/** The only primary footer button, once Binance accepts the entered amount; otherwise `null`. */
function readConfirmButton(dialog) {
  const buttons = dialog.querySelectorAll('.bn-modal-footer button.bn-button__primary');
  if (buttons.length !== 1 || buttons[0].disabled || buttons[0].getAttribute('aria-disabled') === 'true') return null;
  return buttons[0];
}

/**
 * Reads the mounted dialog, or returns `null` while its content is still being built. Accounts other
 * than the known ones read as `null`. Only routes into USD-M Futures are managed and read further. The coin reads as `null`
 * while its field is empty: after a page load Binance shows the dialog before its asset list arrives.
 */
export function readTransferDialog(dialog) {
  const content = dialog.querySelector('.transfer-content');
  if (!content) return null;
  const selects = content.querySelectorAll('.transfer-wallet_content__select [role="combobox"]');
  // Isolated Margin adds a trading-pair select beside the account, and that route is not managed.
  if (selects.length > 2) return { managed: false };
  const from = readAccountCode(selects[0]);
  const to = readAccountCode(selects[1]);
  // A transfer out of Futures has another balance row, without the label read below (observed on 2026-12-17).
  if (selects.length === 2 && to !== 'FUTURE') return { managed: false, from, to };
  const coinField = content.querySelector('.transfer-coin_single-formItem .bn-select-field-input');
  const coin = coinField?.querySelector('.transfer-coin_choice .typography-subtitle1') ?? null;
  const amountInput = content.querySelector('.transfer-amount-input input');
  const available = content.querySelector('.transfer-available-label')
    ?.closest('.flex-align')?.lastElementChild ?? null;
  const missing = [
    [selects.length === 2, 'account selects'],
    [coin || coinField?.textContent.trim() === '', 'coin'],
    [amountInput, 'amount input'],
    [available && !available.querySelector('.transfer-available-label'), 'available balance'],
  ].filter(([found]) => !found).map(([, name]) => name);
  if (missing.length > 0) throw new Error(`transfer dialog lacks: ${missing.join(', ')}`);
  return {
    managed: true,
    from,
    to,
    coin: coin && coin.textContent.trim(),
    amountInput,
    available,
    availableText: available.textContent.replace(/\s*USDT\s*$/, '').trim(),
    confirmButton: readConfirmButton(dialog),
    hasError: Array.from(content.querySelectorAll('.bn-formItem-errMsg')).some((element) => element.textContent.trim() !== ''),
  };
}

/**
 * Binance keeps the options of both account selects mounted, with the same names in each, so the
 * lookup is limited to the first (source) list.
 */
function findSelectableSources(dialog, code) {
  const list = dialog.querySelector('.transfer-wallet_content__select [role="listbox"]');
  return Array.from(list?.querySelectorAll('[role="option"]') ?? [])
    .filter((option) => readAccountCode(option) === code && option.getAttribute('aria-disabled') !== 'true');
}

/** On the first opening after a page load every account is disabled until Binance has rendered the balances. */
export function isTransferDialogSourceSelectable(dialog, code) {
  return findSelectableSources(dialog, code).length > 0;
}

export function selectTransferDialogSource(dialog, code) {
  const options = findSelectableSources(dialog, code);
  if (options.length !== 1) throw new Error(`${options.length} source options for ${code}`);
  options[0].click();
}

/** Writes through the native setter so React's controlled input accepts the value. */
export function setTransferDialogAmount(input, amount) {
  const view = input.ownerDocument.defaultView;
  Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value').set.call(input, amount);
  input.dispatchEvent(new view.Event('input', { bubbles: true }));
}

export function isManualTransferControl(event, dialog) {
  if (!event.isTrusted || !dialog.contains(event.target)) return false;
  if (event.type === 'input') return true;
  const control = event.target.closest?.(MANUAL_CONTROL_SELECTOR);
  return !!control && dialog.querySelector('.transfer-content')?.contains(control) === true;
}

function ensureNoticeStyle(document) {
  if (document.getElementById(NOTICE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = NOTICE_STYLE_ID;
  // The React-owned text stays untouched and keeps its size: the notice covers it on the same baseline.
  style.textContent = `
    [${TRANSFER_NOTICE_ATTRIBUTE}] { display: inline-block; position: relative; visibility: hidden; }
    [${TRANSFER_NOTICE_ATTRIBUTE}]::after {
      content: attr(${TRANSFER_NOTICE_ATTRIBUTE}); position: absolute; top: 0; left: 0; white-space: nowrap; visibility: visible;
    }
  `;
  document.head.appendChild(style);
}

export function setTransferDialogNotice(available, text) {
  if (text === null) {
    available.removeAttribute(TRANSFER_NOTICE_ATTRIBUTE);
    return;
  }
  ensureNoticeStyle(available.ownerDocument);
  if (available.getAttribute(TRANSFER_NOTICE_ATTRIBUTE) !== text) {
    available.setAttribute(TRANSFER_NOTICE_ATTRIBUTE, text);
  }
}
