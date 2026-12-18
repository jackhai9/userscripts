import {
  compareDecimalStrings, multiplyDecimalByInt, normalizeDecimalString,
} from './decimal.js';
import { raiseQtyToMarketNotional, requestQuantityText, validateMarketOrderQty } from './ladder-taker.js';

/** Endpoint of the native conditional (algo) order form, observed on 2026-12-18. */
export const BINANCE_ALGO_ORDER_BAPI_PATH = '/bapi/futures/v1/private/future/order/algo-order';

/** The panel's action label decides the hedge-mode side and position side of the order. */
export const CONDITIONAL_ACTION_SIDES = Object.freeze({
  开多: Object.freeze({ side: 'BUY', positionSide: 'LONG' }),
  开空: Object.freeze({ side: 'SELL', positionSide: 'SHORT' }),
  平多: Object.freeze({ side: 'SELL', positionSide: 'LONG' }),
  平空: Object.freeze({ side: 'BUY', positionSide: 'SHORT' }),
});

const MARKET_CONDITIONAL_ORDER_TYPES = new Set(['STOP_MARKET', 'TAKE_PROFIT_MARKET']);

/**
 * Every key of the native market conditional body (NVDAUSDT, hedge mode, 2026-12-18). Closing adds
 * timeInForce GTE_GTC and no reduceOnly field; Binance answers reduceOnly true for it. A key outside
 * this list means the form carries something the click did not plan, such as a limit price.
 */
const OPEN_BODY_KEYS = Object.freeze([
  'symbol', 'side', 'positionSide', 'quantity', 'newClientOrderId', 'workingType', 'priceProtect',
  'algoType', 'orderType', 'clientAlgoId', 'triggerPrice',
]);
const CLOSE_BODY_KEYS = Object.freeze([...OPEN_BODY_KEYS, 'timeInForce']);

function parseBody(bodyText) {
  if (typeof bodyText !== 'string') return null;
  try {
    const body = JSON.parse(bodyText);
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Checks a native algo-order body before it leaves the page. Binance itself chooses STOP_MARKET or
 * TAKE_PROFIT_MARKET from the trigger's side of the last price, so both are accepted; everything else
 * must be exactly the clicked order.
 */
export function matchConditionalOrderRequest(bodyText, expected) {
  if (expected?.kind !== 'conditional') throw new Error(`Not a conditional expectation: ${expected?.kind}`);
  const body = parseBody(bodyText);
  if (!body) return { ok: false, reason: 'body' };
  const allowedKeys = expected.mode === 'CLOSE' ? CLOSE_BODY_KEYS : OPEN_BODY_KEYS;
  if (Object.keys(body).some(key => !allowedKeys.includes(key))) return { ok: false, reason: 'unexpectedField' };
  if (body.algoType !== 'CONDITIONAL') return { ok: false, reason: 'algoType' };
  if (!MARKET_CONDITIONAL_ORDER_TYPES.has(body.orderType)) return { ok: false, reason: 'type' };
  if (body.symbol !== expected.symbol) return { ok: false, reason: 'symbol' };
  if (body.side !== expected.side) return { ok: false, reason: 'side' };
  if (body.positionSide !== expected.positionSide) return { ok: false, reason: 'positionSide' };
  if (compareDecimalStrings(requestQuantityText(body.quantity), expected.quantity) !== 0) return { ok: false, reason: 'quantity' };
  if (typeof body.triggerPrice !== 'string'
    || compareDecimalStrings(normalizeDecimalString(body.triggerPrice), expected.triggerPrice) !== 0) {
    return { ok: false, reason: 'triggerPrice' };
  }
  if (body.workingType !== 'CONTRACT_PRICE') return { ok: false, reason: 'workingType' };
  if (typeof body.priceProtect !== 'boolean') return { ok: false, reason: 'priceProtect' };
  if (expected.mode === 'CLOSE' && body.timeInForce !== 'GTE_GTC') return { ok: false, reason: 'timeInForce' };
  if (!isNonEmptyString(body.newClientOrderId)) return { ok: false, reason: 'clientOrderId' };
  if (!isNonEmptyString(body.clientAlgoId)) return { ok: false, reason: 'clientAlgoId' };
  return { ok: true, clientOrderId: body.clientAlgoId };
}

/** Accepted means a NEW algo order carrying the request's own clientAlgoId. */
export function isConditionalOrderAccepted(payload, clientAlgoId) {
  const data = payload?.data;
  return isNonEmptyString(clientAlgoId)
    && data != null && typeof data === 'object' && !Array.isArray(data)
    && data.algoStatus === 'NEW' && data.clientAlgoId === clientAlgoId;
}

/**
 * The click quantity of a market conditional order: the multiplier times the market minimum. When it
 * triggers it is a market order, so it follows the market lot rules and, for an opening order, covers
 * 102% of the minimum notional at the lowest price it can be valued at (the trigger, the best bid and
 * ask, and the mark price). A reduce-only closing order has no minimum notional.
 */
export function resolveConditionalMarketQty({ mode, multiplier, rules, prices }) {
  if (!['OPEN', 'CLOSE'].includes(mode)) throw new Error(`Invalid trade mode: ${mode}`);
  if (!/^[1-9]\d*$/.test(String(multiplier))) throw new Error(`Invalid quantity multiplier: ${multiplier}`);
  const minQty = normalizeDecimalString(rules?.marketMinQty);
  const stepSize = normalizeDecimalString(rules?.marketStepSize);
  const maxQty = normalizeDecimalString(rules?.marketMaxQty);
  if (!minQty || !stepSize || !maxQty) return { reason: 'rules_missing' };
  let unitQty = minQty;
  if (mode === 'OPEN') {
    const normalizedPrices = prices.map(normalizeDecimalString);
    if (normalizedPrices.some(price => !price || compareDecimalStrings(price, '0') !== 1)) {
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
