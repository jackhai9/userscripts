import {
  addDecimalStrings,
  compareDecimalStrings,
  isPositiveDecimalString,
  normalizeDecimalString,
  subtractDecimalStrings,
} from './decimal.js';

export function inferOrderbookDisplayStep(prices) {
  let displayStep = null;
  for (let i = 1; i < prices.length; i += 1) {
    const prev = prices[i - 1];
    const current = prices[i];
    let diff = subtractDecimalStrings(current, prev) || subtractDecimalStrings(prev, current);
    diff = normalizeDecimalString(diff);
    if (!diff || !isPositiveDecimalString(diff)) continue;
    if (!displayStep || compareDecimalStrings(diff, displayStep) < 0) displayStep = diff;
  }
  return displayStep;
}

export function calculateDisplayStepPrice(bestPrice, displayStep, side, offsetRows) {
  let price = bestPrice;
  for (let i = 0; i < offsetRows; i += 1) {
    price = side === 'ASK'
      ? addDecimalStrings(price, displayStep)
      : subtractDecimalStrings(price, displayStep);
    if (!price || !isPositiveDecimalString(price)) return null;
  }
  return price;
}

/** Use visible rows first. Missing rows continue from the outermost known price, including
 * a confirmed maker beyond the refreshed book. Market orders have no resting price.
 */
export function planBufferedMakerPrices({
  prices,
  side,
  levels,
  ladderStep,
  bufferLevels = 1,
  defaultStep = 1,
  minStep = 1,
  maxStep = 7,
  lastMakerPrice = null,
}) {
  const step = Math.max(minStep, Math.min(Number(ladderStep) || defaultStep, maxStep));
  const direction = side === 'ASK' ? 1 : -1;
  if (!prices.length || prices.some((price, i) => !isPositiveDecimalString(price)
    || (i > 0 && compareDecimalStrings(price, prices[i - 1]) !== direction))) return [];

  const displayStep = inferOrderbookDisplayStep(prices);
  const priceAt = (rows, offset) => rows[offset] ?? (displayStep && calculateDisplayStepPrice(
    rows.at(-1), displayStep, side, offset - (rows.length - 1),
  ));
  let rows = prices;
  let firstOffset = bufferLevels;
  const firstPrice = priceAt(prices, bufferLevels);
  if (!firstPrice) return [];
  if (lastMakerPrice !== null && compareDecimalStrings(firstPrice, lastMakerPrice) !== direction) {
    rows = [lastMakerPrice, ...prices.filter(price => compareDecimalStrings(price, lastMakerPrice) === direction)];
    firstOffset = step;
  }
  const result = [];
  for (let i = 0; i < levels; i += 1) {
    const offset = firstOffset + i * step;
    const price = priceAt(rows, offset);
    if (!price) break;
    result.push(price);
  }
  return result;
}

export function repriceRemainingLadderOrders({ orders, completedCount, prices }) {
  if (!Array.isArray(orders) || !Number.isInteger(completedCount) || completedCount < 0 || completedCount > orders.length) {
    throw new Error('已完成阶梯订单数无效');
  }
  const remainingCount = orders.length - completedCount;
  if (!Array.isArray(prices) || prices.length !== remainingCount) {
    throw new Error(`重定价数量不一致：预期 ${remainingCount} 个价格`);
  }
  if (prices.some((price) => !isPositiveDecimalString(normalizeDecimalString(price)))) {
    throw new Error('阶梯重定价价格无效');
  }
  return orders.map((order, index) => (
    index < completedCount
      ? { ...order }
      : { ...order, price: normalizeDecimalString(prices[index - completedCount]) }
  ));
}
