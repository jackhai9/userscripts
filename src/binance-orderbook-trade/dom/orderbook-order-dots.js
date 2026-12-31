import {
  addDecimalStrings,
  compareDecimalStrings,
  floorDecimalToStep,
  isPositiveDecimalString,
  normalizeDecimalString,
} from '../core/decimal.js';
import { BINANCE_THEME } from '../../shared/binance-theme.js';

export const CONDITIONAL_TRIGGER_ATTRIBUTE = 'data-jh-conditional-trigger';
const STYLE_ID = 'jh-orderbook-order-dots-style';
const PRICE_SELECTOR = '#futuresOrderbook .orderbook-progress :is(.ask-light, .bid-light).emit-price';
const MARKED_SELECTOR = `#futuresOrderbook [${CONDITIONAL_TRIGGER_ATTRIBUTE}]`;
/** The user found 7px dots at full strength too prominent and asked for both 20% smaller and fainter (2026-12-19). */
const DOT_PX = 5.6;
const DOT_OPACITY = 0.8;

/** Binance's price cell no longer wraps its text in a span, so the dot has nothing to follow. */
export class OrderbookPriceCellError extends Error {}

/**
 * Binance's conditional-order API can serialize small trigger prices in exponent form. Expand them as
 * strings so matching an order-book level never depends on binary floating-point rounding.
 */
function normalizeTriggerPrice(value) {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  const normalized = normalizeDecimalString(raw);
  if (normalized !== null) return normalized;

  const match = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(raw);
  if (!match) return null;
  const exponent = Number(match[3]);
  if (!Number.isSafeInteger(exponent)) return null;

  const integerPart = match[1];
  const fractionPart = match[2] ?? '';
  const digits = integerPart + fractionPart;
  const decimalPosition = integerPart.length + exponent;
  const expandedLength = decimalPosition <= 0
    ? 2 - decimalPosition + digits.length
    : Math.max(decimalPosition, digits.length + 1);
  if (expandedLength > 256) return null;

  const expanded = decimalPosition <= 0
    ? `0.${'0'.repeat(-decimalPosition)}${digits}`
    : decimalPosition >= digits.length
      ? `${digits}${'0'.repeat(decimalPosition - digits.length)}`
      : `${digits.slice(0, decimalPosition)}.${digits.slice(decimalPosition)}`;
  return normalizeDecimalString(expanded);
}

/**
 * Trigger prices of the symbol's waiting conditional orders, from Binance's `open-algo-order` response
 * (fields observed on 2026-12-19). A trailing stop has no fixed trigger until it activates, so it is left out.
 */
export function readConditionalTriggerPrices(payload, symbol) {
  if (payload?.success !== true || !Array.isArray(payload.data)) {
    throw new Error('open-algo-order response has no data list');
  }
  const prices = new Set();
  for (const order of payload.data) {
    if (typeof order?.symbol !== 'string' || typeof order.algoStatus !== 'string' || typeof order.orderType !== 'string') {
      throw new Error('open-algo-order item lacks symbol, algoStatus or orderType');
    }
    if (order.symbol !== symbol || order.algoStatus !== 'NEW') continue;
    if (order.orderType === 'TRAILING_STOP_MARKET' && order.triggerPrice === null) continue;
    const price = normalizeTriggerPrice(order.triggerPrice);
    if (!isPositiveDecimalString(price)) {
      throw new Error(`open-algo-order ${order.orderType} has trigger price ${JSON.stringify(order.triggerPrice)}`);
    }
    prices.add(price);
  }
  return [...prices];
}

/**
 * Binance groups asks up to their level and bids down: an ask row P holds (P − step, P], a bid row [P, P + step).
 * Each trigger therefore names one ask and one bid level, computed once instead of per row and render.
 */
function triggerLevels(triggers, step) {
  const ask = new Set();
  const bid = new Set();
  for (const trigger of triggers) {
    const floor = normalizeDecimalString(floorDecimalToStep(trigger, step));
    bid.add(floor);
    ask.add(compareDecimalStrings(floor, trigger) === 0 ? floor : normalizeDecimalString(addDecimalStrings(floor, step)));
  }
  return { ask, bid };
}

/**
 * Marks the price text of the order book levels that hold a conditional trigger price. Without a step or
 * triggers every mark is removed. A holding level whose price has no text span fails after the other levels
 * are marked. Attributes change only when they differ, so a row observer does not see its
 * own writes.
 */
export function markConditionalTriggerRows(document, triggers, step) {
  if (!step || triggers.length === 0) {
    for (const text of document.querySelectorAll(MARKED_SELECTOR)) text.removeAttribute(CONDITIONAL_TRIGGER_ATTRIBUTE);
    return 0;
  }
  const levels = triggerLevels(triggers, step);
  let marked = 0;
  let missing = null;
  for (const priceNode of document.querySelectorAll(PRICE_SELECTOR)) {
    const price = normalizeDecimalString(priceNode.textContent.replace(/,/g, '').trim());
    const holds = price !== null && (priceNode.classList.contains('ask-light') ? levels.ask : levels.bid).has(price);
    const text = priceNode.querySelector(':scope > span');
    if (holds && !text) missing = price;
    if (holds && text) marked += 1;
    if (text && holds !== text.hasAttribute(CONDITIONAL_TRIGGER_ATTRIBUTE)) text.toggleAttribute(CONDITIONAL_TRIGGER_ATTRIBUTE, holds);
  }
  if (missing !== null) throw new OrderbookPriceCellError(`order book price ${missing} has no text span`);
  return marked;
}

/**
 * Binance marks rows holding the user's Basic orders with a 3px yellow dot in the row's left gutter, which is
 * hard to see. It is enlarged around its own center, keeping Binance's placement and color. A conditional
 * trigger gets a dot right after the level's price text (observed 2026-12-19: a span inside the price cell,
 * about 70px clear of the quantity text), so both marks can share a row without overlapping. It is absolutely
 * positioned, so no price moves. Binance's theme has no blue or purple token (2026-12-19) and its link color is
 * a dark yellow, so the dot takes the text color: black on the light theme, white on the dark one.
 */
export function ensureOrderbookOrderDotStyle(document) {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  const shift = `calc((3px - ${DOT_PX}px) / 2)`;
  style.textContent = `
    #futuresOrderbook .orderbook-progress .progress-dot {
      width: ${DOT_PX}px; height: ${DOT_PX}px; transform: translate(${shift}, ${shift});
      box-shadow: 0 0 0 1px ${BINANCE_THEME.surface}; opacity: ${DOT_OPACITY};
    }
    ${MARKED_SELECTOR}::after {
      content: ''; position: absolute; top: calc(50% - ${DOT_PX / 2}px); margin-inline-start: 5px;
      width: ${DOT_PX}px; height: ${DOT_PX}px; border-radius: 50%; pointer-events: none;
      background: ${BINANCE_THEME.text}; opacity: ${DOT_OPACITY};
    }
  `;
  document.head.appendChild(style);
}
