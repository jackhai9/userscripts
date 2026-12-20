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
 *
 * A larger position is closed too, as the next ordinary round would close it: reduce-only orders
 * cannot open one, so growth comes from the user's own opening orders filling (RESOLVUSDT,
 * 2026-12-20). Only a quantity above the highest one this round has read counts as that growth
 * and grants one more replacement; a read returning to an earlier level cannot, so position
 * reads that alternate still end in the no-progress stop.
 */
export async function runCloseLadderWithPositionRecovery({
  buildPlan,
  executePlan,
  readPositionQty,
  replaceOrders,
  waitForRecovery,
  assertContext,
  onPositionIncreased,
  signal = null,
}) {
  if (typeof onPositionIncreased !== 'function') throw new Error('Close recovery needs onPositionIncreased');
  let plan = await buildPlan(null);
  let previousQty = null;
  let replacementQty = null;
  let highestQty = null;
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
  /** Returns whether `qty` is above every quantity read so far this round. */
  const recordHighest = (qty) => {
    if (highestQty === null) {
      highestQty = qty;
      return false;
    }
    if (compareDecimalStrings(qty, highestQty) <= 0) return false;
    onPositionIncreased(highestQty, qty);
    highestQty = qty;
    replacementQty = null;
    return true;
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
      const grewBeforeWait = recordHighest(beforeWaitQty);
      const ordersCleared = await wait();
      let qty = await read();
      if (qty === '0') return { status: 'position_closed' };
      const grew = recordHighest(qty) || grewBeforeWait;
      // A larger position is rebuilt below without a cancellation; a repeated rejection there earns one replacement.
      const progressed = grew || compareDecimalStrings(qty, previousQty ?? beforeWaitQty) < 0;

      if (!progressed && ordersCleared) {
        // The user's own cancellation already freed what the replacement would free.
        replacementQty = qty;
      } else if (!progressed) {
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
        recordHighest(afterReplacementQty);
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
