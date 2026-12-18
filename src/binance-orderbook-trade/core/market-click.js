import { multiplyDecimalByInt, normalizeDecimalString, compareDecimalStrings } from './decimal.js';
import { matchPlaceOrderRequest, raiseQtyToMarketNotional, validateMarketOrderQty } from './ladder-taker.js';

/** The panel's action label decides the hedge-mode side and position side of a click's order. */
export const ORDER_ACTION_SIDES = Object.freeze({
  开多: Object.freeze({ side: 'BUY', positionSide: 'LONG' }),
  开空: Object.freeze({ side: 'SELL', positionSide: 'SHORT' }),
  平多: Object.freeze({ side: 'SELL', positionSide: 'LONG' }),
  平空: Object.freeze({ side: 'BUY', positionSide: 'SHORT' }),
});

/**
 * Every key of the native MARKET place-order body, identical for opening and closing orders (NVDAUSDT,
 * hedge mode, 2026-12-18; closing answered reduceOnly true without sending it). A key outside this list
 * means the user's form carries something the click did not plan, such as an attached TP/SL.
 */
const MARKET_CLICK_BODY_KEYS = Object.freeze([
  'symbol', 'type', 'side', 'positionSide', 'quantity', 'newClientOrderId', 'placeType',
]);

/**
 * Checks the native body of a market orderbook click. The form is the user's own, so unlike a ladder
 * taker (whose form the script switched itself) every key must be one the live order form sends.
 */
export function matchMarketClickRequest(bodyText, expected) {
  if (expected?.kind !== 'marketClick') throw new Error(`Not a market click expectation: ${expected?.kind}`);
  let body;
  try {
    body = typeof bodyText === 'string' ? JSON.parse(bodyText) : null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    body = null;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, reason: 'body' };
  if (Object.keys(body).some(key => !MARKET_CLICK_BODY_KEYS.includes(key))) return { ok: false, reason: 'unexpectedField' };
  return matchPlaceOrderRequest(bodyText, { ...expected, kind: 'taker' });
}

/**
 * The click quantity of an order that executes at market: the multiplier times the market minimum.
 * Opening orders cover 102% of the minimum notional at the lowest price they can be valued at (the
 * best bid and ask and the mark price, plus a conditional order's trigger); reduce-only closing orders
 * have no minimum notional. Returns { qty, unitQty } or { reason } from MARKET_QTY_REJECTION_COPY.
 */
export function resolveMarketClickQty({ mode, multiplier, rules, prices }) {
  if (!['OPEN', 'CLOSE'].includes(mode)) throw new Error(`Invalid trade mode: ${mode}`);
  if (!/^[1-9]\d*$/.test(String(multiplier))) throw new Error(`Invalid quantity multiplier: ${multiplier}`);
  const minQty = normalizeDecimalString(rules?.marketMinQty);
  const stepSize = normalizeDecimalString(rules?.marketStepSize);
  const maxQty = normalizeDecimalString(rules?.marketMaxQty);
  if (!minQty || !stepSize || !maxQty) return { reason: 'rules_missing' };
  let unitQty = minQty;
  if (mode === 'OPEN') {
    const normalizedPrices = prices.map(normalizeDecimalString);
    if (normalizedPrices.length === 0 || normalizedPrices.some(price => !price || compareDecimalStrings(price, '0') !== 1)) {
      return { reason: 'notional_unavailable' };
    }
    const lowest = normalizedPrices.reduce((low, price) => (compareDecimalStrings(price, low) < 0 ? price : low));
    unitQty = raiseQtyToMarketNotional({ qty: minQty, minNotional: rules.minNotional, price: lowest, stepSize });
    if (!unitQty) return { reason: 'notional_unavailable' };
  }
  const qty = multiplyDecimalByInt(unitQty, String(multiplier));
  const check = validateMarketOrderQty(qty, { minQty, stepSize, maxQty });
  return check.ok ? { qty, unitQty } : { reason: check.reason };
}
