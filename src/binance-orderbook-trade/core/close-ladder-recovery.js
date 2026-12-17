import { compareDecimalStrings, normalizeDecimalString } from './decimal.js';
import { throwIfAborted } from '../../shared/abort.js';
import { combineLocalizedText, formatLocalizedText, localizedText } from '../../shared/ui-locale.js';

export function capCloseLadderBaseQty(domQty, positionQty) {
  const comparison = compareDecimalStrings(domQty, positionQty);
  if (comparison === null) throw new Error('Invalid close recovery quantity');
  return normalizeDecimalString(comparison <= 0 ? domQty : positionQty);
}

function isConfirmedReduceOnlyConflict(error) {
  return error?.ladderFailureKind === 'reduce_only_conflict'
    && error.binanceCode === 90802022
    && error.safeNoSubmit === true;
}

/**
 * The user changing precision or the ratio, order count or gap is not a recovery failure: the session
 * continues on the next round with the new settings, exactly as it does outside recovery.
 */
const PANEL_SETTING_CHANGE_KINDS = new Set(['precision_changed', 'options_changed']);

function recoveryFailure(reason, rejection) {
  const text = combineLocalizedText([reason, rejection.message], ' · ');
  const error = new Error(formatLocalizedText(text, 'zh-CN'), { cause: rejection });
  error.name = 'CloseLadderRecoveryError';
  error.localizedText = text;
  return error;
}

/**
 * A cancelled or newly submitted order is not evidence of a smaller position.
 * Spend one scoped replacement at an unchanged authoritative quantity, then
 * require a strict position decrease before spending another. Failed recovery
 * adapters cannot inherit the outer runner's unrelated retry permissions.
 * Fills can precede the first position read, so cancellation must use a freshly
 * built tail plan even when the subsequent position reads are unchanged.
 */
export async function runCloseLadderWithPositionRecovery({
  buildPlan,
  executePlan,
  readPositionQty,
  replaceOrders,
  waitForRecovery,
  assertContext,
  signal = null,
}) {
  let plan = await buildPlan(null);
  let previousQty = null;
  let replacementQty = null;
  let lastRejection = null;
  const check = () => {
    throwIfAborted(signal);
    assertContext(plan);
  };
  const read = async () => {
    check();
    const qty = normalizeDecimalString(await readPositionQty(plan));
    check();
    if (qty === null) throw new Error('Invalid confirmed position quantity');
    return qty;
  };
  const wait = async () => {
    check();
    const { ordersCleared } = await waitForRecovery(plan, lastRejection);
    check();
    return ordersCleared;
  };
  const assertNotIncreased = (qty, baseline) => {
    if (compareDecimalStrings(qty, baseline) > 0) {
      throw recoveryFailure(localizedText(
        '目标方向持仓增加，已停止只减仓冲突恢复',
        'Position increased; reduce-only recovery stopped',
      ), lastRejection);
    }
  };

  try {
    while (true) {
      check();
      try {
        const execution = await executePlan(plan, { recovering: lastRejection !== null });
        return { plan, ...execution };
      } catch (error) {
        if (!isConfirmedReduceOnlyConflict(error)) throw error;
        lastRejection = error;
      }

      const beforeWaitQty = await read();
      if (beforeWaitQty === '0') return { status: 'position_closed' };
      if (previousQty !== null) assertNotIncreased(beforeWaitQty, previousQty);
      const ordersCleared = await wait();
      let qty = await read();
      if (qty === '0') return { status: 'position_closed' };
      assertNotIncreased(qty, beforeWaitQty);
      const decreased = compareDecimalStrings(qty, previousQty ?? beforeWaitQty) < 0;

      if (!decreased && ordersCleared) {
        // The user's own cancellation already freed what the replacement would free.
        replacementQty = qty;
      } else if (!decreased) {
        if (replacementQty !== null && compareDecimalStrings(qty, replacementQty) >= 0) {
          throw recoveryFailure(localizedText(
            '替换后仍有只减仓冲突，复核持仓未减少，已停止',
            'Reduce-only conflict persists after replacement; position has not decreased; stopped',
          ), lastRejection);
        }
        check();
        plan = await buildPlan(qty);
        check();
        const result = await replaceOrders(plan);
        // A failed replacement stays terminal even if the context also changed meanwhile; only an
        // adapter that stopped because of a settings change, with no unknown cancellation, continues.
        if (result.ok !== true) {
          if (PANEL_SETTING_CHANGE_KINDS.has(result.settingsChange?.continuousRecoveryKind)) throw result.settingsChange;
          throw recoveryFailure(result.message, lastRejection);
        }
        check();
        replacementQty = qty;
        await wait();
        const afterReplacementQty = await read();
        if (afterReplacementQty === '0') return { status: 'position_closed' };
        assertNotIncreased(afterReplacementQty, qty);
        qty = afterReplacementQty;
      }

      previousQty = qty;
      check();
      plan = await buildPlan(qty);
      check();
    }
  } catch (error) {
    if (!lastRejection
      || ['LadderStoppedError', 'ClosePositionCompletedError', 'CloseLadderRecoveryError'].includes(error.name)
      || PANEL_SETTING_CHANGE_KINDS.has(error.continuousRecoveryKind)) {
      throw error;
    }
    throw recoveryFailure(error.localizedText || error.message, lastRejection);
  }
}
