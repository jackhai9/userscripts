/**
 * Option/Alt + 撤单 also cancels the current symbol's conditional orders that carry a quantity, and keeps
 * `全部平仓` (closePosition) orders, the position's own TP/SL protection (the user's decision, 2026-12-20).
 *
 * The rows are cancelled through Binance's own row control, whose request body is the list's row model and is
 * not rebuilt here. What may be cancelled is decided from Binance's `open-algo-order` read instead: every
 * `cancel-algoOrder` request of the batch must name an allowed `algoId`, or it is refused before it is sent, so
 * a misread row cannot cancel a closePosition order or another contract's order.
 */

import { combineLocalizedText, localizedText } from '../../shared/ui-locale.js';

export const CONDITIONAL_CANCEL_PATH = '/bapi/futures/v1/private/future/order/cancel-algoOrder';

/** Binance's algo IDs exceed 2^53 only far in the future; until then an unsafe one is a contract change. */
function readAlgoId(value) {
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  return String(value);
}

/**
 * The current symbol's waiting conditional orders from an `open-algo-order` payload (fields observed
 * 2026-12-20). `cancellable` are those with a quantity; `keptCount` counts the closePosition ones.
 */
export function readCancellableConditionalOrders(payload, symbol) {
  if (payload?.success !== true || !Array.isArray(payload.data)) {
    throw new Error('open-algo-order response has no data list');
  }
  if (typeof symbol !== 'string' || !symbol) throw new Error('Conditional cancellation needs a symbol');
  const cancellable = [];
  let keptCount = 0;
  for (const order of payload.data) {
    if (typeof order?.symbol !== 'string' || typeof order.algoStatus !== 'string') {
      throw new Error('open-algo-order item lacks symbol or algoStatus');
    }
    if (order.symbol !== symbol || order.algoStatus !== 'NEW') continue;
    const algoId = readAlgoId(order.algoId);
    if (order.algoType !== 'CONDITIONAL' || algoId === null || typeof order.closePosition !== 'boolean') {
      throw new Error(`open-algo-order item has algoType ${JSON.stringify(order.algoType)}, algoId ${JSON.stringify(order.algoId)}, closePosition ${JSON.stringify(order.closePosition)}`);
    }
    // A closePosition order has no quantity of its own; any other order must carry one.
    const hasQuantity = typeof order.quantity === 'string' && /^\d+(?:\.\d+)?$/.test(order.quantity)
      && /[1-9]/.test(order.quantity);
    if (hasQuantity === order.closePosition) {
      throw new Error(`open-algo-order item has closePosition ${order.closePosition} with quantity ${JSON.stringify(order.quantity)}`);
    }
    if (order.closePosition) {
      keptCount += 1;
      continue;
    }
    cancellable.push({ algoId, clientAlgoId: order.clientAlgoId, orderType: order.orderType, quantity: order.quantity });
  }
  return { cancellable, keptCount };
}

/**
 * What a Conditional list row shows in its quantity cell: `kept` for a closePosition order (`全部平仓`),
 * `quantity` for `<decimal> <base asset>`, or null when the row shows neither or both, which stops the batch.
 * Cells are searched by text, not position, so a moved column still reads.
 */
export function classifyConditionalRow(cellTexts, baseAsset, closePositionLabels) {
  const kept = cellTexts.some(text => closePositionLabels.includes(text));
  const quantityPattern = new RegExp(`^\\d+(?:\\.\\d+)? ${baseAsset}$`);
  const quantity = cellTexts.filter(text => quantityPattern.test(text)).length === 1;
  if (kept === quantity) return null;
  return kept ? 'kept' : 'quantity';
}

/**
 * Admits each allowed `algoId` once. `admit` returns the algo ID a request may cancel, or null when the
 * request must not be sent; the reason is kept for the stop message.
 */
export function createConditionalCancelGuard(allowedAlgoIds) {
  const allowed = new Set(allowedAlgoIds);
  if (allowed.size !== allowedAlgoIds.length || allowed.size === 0) {
    throw new Error('Conditional cancellation needs distinct algo IDs');
  }
  const admitted = new Set();
  const refusals = [];
  return {
    admit(body) {
      let request;
      if (typeof body !== 'string') {
        refusals.push('request body is not text');
        return null;
      }
      try {
        request = JSON.parse(body);
      } catch {
        // JSON.parse of a string throws only SyntaxError.
        refusals.push('request body is not JSON');
        return null;
      }
      const algoId = readAlgoId(request?.algoId);
      if (algoId === null || !allowed.has(algoId)) {
        refusals.push(`algoId ${JSON.stringify(request?.algoId)} is not a cancellable conditional order of this symbol`);
        return null;
      }
      if (admitted.has(algoId)) {
        refusals.push(`algoId ${algoId} was already sent`);
        return null;
      }
      admitted.add(algoId);
      return algoId;
    },
    /** Refuses a request the caller rejects before reading its body. */
    refuse(reason) {
      refusals.push(reason);
      return null;
    },
    get refusals() {
      return [...refusals];
    },
  };
}

/** A cancel answered as observed on 2026-12-20: `code 000000`, `data.msg success`, the same algo ID. */
export function isConditionalCancelConfirmed(httpStatus, payload, algoId) {
  return httpStatus === 200
    && payload?.success === true
    && payload.code === '000000'
    && readAlgoId(payload.data?.algoId) === algoId
    && payload.data.msg === 'success';
}

/**
 * Formats the final status for Option/Alt + Cancel after both Basic and Conditional reads succeed.
 * Distinguishes "truly no open orders" from "only close-position protection remains".
 */
export function formatOptionCancelStatus({ basicCleared, cancelledCount, keptCount }) {
  if (!basicCleared && cancelledCount === 0) {
    return keptCount > 0
      ? localizedText(
        `无可撤挂单 · 保留全部平仓 ${keptCount} 笔`,
        `No cancellable orders · ${keptCount} close-position kept`,
      )
      : localizedText('当前交易对无挂单', 'No open orders for this symbol');
  }
  const parts = [localizedText('撤单已完成', 'Cancellation completed')];
  if (cancelledCount > 0) {
    parts.push(localizedText(
      `条件委托已撤 ${cancelledCount} 笔`,
      `${cancelledCount} conditional cancelled`,
    ));
  }
  if (keptCount > 0) {
    parts.push(localizedText(
      `保留全部平仓 ${keptCount} 笔`,
      `${keptCount} close-position kept`,
    ));
  }
  return combineLocalizedText(parts, ' · ');
}
