import {
  combineLocalizedText,
  formatLocalizedText,
  isLocalizedText,
  localizedText,
  UI_LOCALE_EN,
  UI_LOCALE_ZH_CN,
} from '../../shared/ui-locale.js';
import { compareDecimalStrings, isPositiveDecimalString } from './decimal.js';

function assertLadderProgress(progress) {
  if (
    !progress
    || !Number.isInteger(progress.submittedOrders)
    || progress.submittedOrders < 0
    || !Number.isInteger(progress.cancelledOrders)
    || progress.cancelledOrders < 0
    || !Number.isInteger(progress.currentPlanSubmittedOrders)
    || progress.currentPlanSubmittedOrders < 0
    || (
      progress.plannedOrders === null
        ? progress.currentPlanSubmittedOrders !== 0
        : !(
          Number.isInteger(progress.plannedOrders)
          && progress.plannedOrders > 0
          && progress.currentPlanSubmittedOrders <= progress.plannedOrders
        )
    )
  ) {
    throw new Error('阶梯进度状态无效');
  }
}

/** Only a live round progress carries the maker ledger; status snapshots keep the counters alone. */
function assertLadderMakers(progress) {
  assertLadderProgress(progress);
  if (!Array.isArray(progress.makers)) throw new Error('阶梯进度状态无效');
}

function assertLadderLabel(label) {
  if (!(isLocalizedText(label) || (typeof label === 'string' && label.trim() !== ''))) {
    throw new Error('阶梯动作名称无效');
  }
}

function assertLadderMessage(message) {
  if (!(isLocalizedText(message) || (typeof message === 'string' && message.trim() !== ''))) {
    throw new Error('阶梯进度信息无效');
  }
}

function formatLadderProgressCounts(progress) {
  assertLadderProgress(progress);
  const zhCN = [];
  const en = [];
  if (progress.plannedOrders !== null) {
    zhCN.push(`已挂 ${progress.currentPlanSubmittedOrders}/${progress.plannedOrders} 笔`);
    en.push(`Placed ${progress.currentPlanSubmittedOrders}/${progress.plannedOrders}`);
  } else if (progress.submittedOrders > 0) {
    zhCN.push(`已挂 ${progress.submittedOrders} 笔`);
    en.push(`Placed ${progress.submittedOrders}`);
  }
  if (progress.cancelledOrders > 0) {
    zhCN.push(`已撤 ${progress.cancelledOrders} 笔`);
    en.push(`Cancelled ${progress.cancelledOrders}`);
  }
  return zhCN.map((text, index) => localizedText(text, en[index]));
}

function appendLadderProgressCounts(status, progress) {
  const counts = formatLadderProgressCounts(progress);
  return counts.length > 0
    ? combineLocalizedText([status, ...counts], ' · ')
    : status;
}

/**
 * The shared object remains readable after an AbortSignal rejects the running ladder promise.
 */
export function createLadderProgress() {
  return {
    makers: [],
    submittedOrders: 0,
    cancelledOrders: 0,
    plannedOrders: null,
    currentPlanSubmittedOrders: 0,
  };
}

export function snapshotLadderProgress(progress) {
  assertLadderProgress(progress);
  return {
    submittedOrders: progress.submittedOrders,
    cancelledOrders: progress.cancelledOrders,
    plannedOrders: progress.plannedOrders,
    currentPlanSubmittedOrders: progress.currentPlanSubmittedOrders,
  };
}

export function setLadderPlannedOrders(progress, plannedOrders) {
  assertLadderProgress(progress);
  if (!Number.isInteger(plannedOrders) || plannedOrders <= 0) {
    throw new Error('阶梯计划笔数无效');
  }
  progress.plannedOrders = plannedOrders;
  progress.currentPlanSubmittedOrders = 0;
}

export function recordLadderSubmittedOrder(progress) {
  assertLadderProgress(progress);
  if (
    progress.plannedOrders !== null
    && progress.currentPlanSubmittedOrders >= progress.plannedOrders
  ) {
    throw new Error('阶梯已挂笔数超过计划');
  }
  progress.submittedOrders += 1;
  if (progress.plannedOrders !== null) progress.currentPlanSubmittedOrders += 1;
}

/**
 * Makers acknowledged in this round that it has not cancelled. A fill keeps its maker: the price was
 * used, and repricing beyond it never duplicates an order that is still open.
 */
export function recordLadderAcknowledgedMaker(progress, { price, clientOrderId }) {
  assertLadderMakers(progress);
  if (!isPositiveDecimalString(price)) throw new Error('阶梯挂单价格无效');
  if (typeof clientOrderId !== 'string' || clientOrderId === '') throw new Error('阶梯挂单缺少客户端订单编号');
  if (progress.makers.some((maker) => maker.clientOrderId === clientOrderId)) {
    throw new Error('阶梯挂单客户端订单编号重复');
  }
  progress.makers.push({ price, clientOrderId });
}

/** A confirmed cancellation of one of this round's makers frees its price for the rebuilt plan. */
export function recordLadderCancelledOrder(progress, clientOrderId) {
  assertLadderMakers(progress);
  if (clientOrderId !== null && (typeof clientOrderId !== 'string' || clientOrderId === '')) {
    throw new Error('已撤订单客户端编号无效');
  }
  progress.cancelledOrders += 1;
  progress.makers = progress.makers.filter((maker) => maker.clientOrderId !== clientOrderId);
}

/** Once every order of the contract was cancelled, no maker of this round is open to price beyond. */
export function releaseLadderMakers(progress) {
  assertLadderMakers(progress);
  progress.makers = [];
}

/**
 * New makers in a round are priced beyond the outermost maker it still has open, so a refresh or a
 * replacement plan never duplicates one; with none left it starts from the current book. Bids move
 * outward to lower prices and asks to higher ones.
 */
export function getLadderReferenceMakerPrice(progress, side) {
  assertLadderMakers(progress);
  if (side !== 'BID' && side !== 'ASK') throw new Error(`Unknown ladder price side: ${side}`);
  const outward = side === 'ASK' ? 1 : -1;
  let reference = null;
  for (const { price } of progress.makers) {
    if (reference === null || compareDecimalStrings(price, reference) === outward) reference = price;
  }
  return reference;
}

export function formatStoppedLadderProgress(label, progress) {
  assertLadderLabel(label);
  return appendLadderProgressCounts(localizedText(
    `${formatLocalizedText(label, UI_LOCALE_ZH_CN)}已停止`,
    `${formatLocalizedText(label, UI_LOCALE_EN)} stopped`,
  ), progress);
}

export function formatInterruptedLadderProgress(label, reason, progress) {
  assertLadderLabel(label);
  assertLadderMessage(reason);
  return appendLadderProgressCounts(localizedText(
    `${formatLocalizedText(label, UI_LOCALE_ZH_CN)}已中止：${formatLocalizedText(reason, UI_LOCALE_ZH_CN)}`,
    `${formatLocalizedText(label, UI_LOCALE_EN)} interrupted: ${formatLocalizedText(reason, UI_LOCALE_EN)}`,
  ), progress);
}

export function formatFailedLadderProgress(label, message, progress) {
  assertLadderLabel(label);
  assertLadderMessage(message);
  const counts = formatLadderProgressCounts(progress);
  const details = counts.length > 0
    ? combineLocalizedText([...counts, message], ' · ')
    : message;
  return localizedText(
    `${formatLocalizedText(label, UI_LOCALE_ZH_CN)}失败：${formatLocalizedText(details, UI_LOCALE_ZH_CN)}`,
    `${formatLocalizedText(label, UI_LOCALE_EN)} failed: ${formatLocalizedText(details, UI_LOCALE_EN)}`,
  );
}

export function formatCompletedLadderProgress(label, completedOrders, totalOrders, progress) {
  assertLadderLabel(label);
  assertLadderProgress(progress);
  if (
    !Number.isInteger(completedOrders)
    || completedOrders < 0
    || !Number.isInteger(totalOrders)
    || totalOrders < 0
  ) {
    throw new Error('阶梯完成笔数无效');
  }
  if (completedOrders !== totalOrders) {
    throw new Error('阶梯完成进度与计划不一致');
  }
  if (
    progress.plannedOrders !== totalOrders
    || progress.currentPlanSubmittedOrders !== completedOrders
  ) {
    throw new Error('阶梯完成进度与计划不一致');
  }
  const parts = [localizedText(
    `${formatLocalizedText(label, UI_LOCALE_ZH_CN)}已完成`,
    `${formatLocalizedText(label, UI_LOCALE_EN)} completed`,
  ), localizedText(
    `已挂 ${completedOrders}/${totalOrders} 笔`,
    `Placed ${completedOrders}/${totalOrders}`,
  )];
  if (progress.cancelledOrders > 0) {
    parts.push(localizedText(
      `已撤 ${progress.cancelledOrders} 笔`,
      `Cancelled ${progress.cancelledOrders}`,
    ));
  }
  return combineLocalizedText(parts, ' · ');
}

export function formatPositionClosedLadderProgress(label, progress) {
  assertLadderLabel(label);
  return appendLadderProgressCounts(localizedText(
    `${formatLocalizedText(label, UI_LOCALE_ZH_CN)}已结束 · 当前方向已无持仓`,
    `${formatLocalizedText(label, UI_LOCALE_EN)} ended · No position in this direction`,
  ), progress);
}
