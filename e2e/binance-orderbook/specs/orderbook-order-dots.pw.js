import { test, expect } from '../test.js';

import { CURRENT_SYMBOL, OTHER_SYMBOL, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario } from '../helpers/userscript-page.js';
import { advanceClockUntil, installScenarioClock } from '../helpers/scenario-clock.js';

const MARKED = '#futuresOrderbook [data-jh-conditional-trigger]';

function order(id, symbol, kind, price) {
  return { id, symbol, kind, side: 'SELL', price, quantity: '0.01' };
}

/** Prices of the order book levels that carry a conditional dot. */
function markedLevels(page) {
  return page.locator(MARKED).evaluateAll((texts) => texts.map((text) => text.textContent));
}

test('user sees a text-colored dot on the level of the current symbol\'s conditional trigger until it is cancelled', async ({ page }) => {
  // Given a 0.1 order book with a current-symbol conditional trigger at 80.75, one on another symbol and a Basic order.
  const orders = [
    order('conditional-current', CURRENT_SYMBOL, 'conditional', '80.75'),
    order('conditional-other', OTHER_SYMBOL, 'conditional', '80.9'),
    order('basic-current', CURRENT_SYMBOL, 'basic', '80.6'),
  ];
  await openUserscriptScenario(page, createCancelScenario({ orders, ui: { orderbookPrecision: '0.1' } }));

  const priceRight = () => page.locator('#futuresOrderbook .bid-light span', { hasText: '80.7' }).evaluate((text) => text.getBoundingClientRect().right);
  const rightBefore = await priceRight();

  // When the userscript has read the conditional orders and marked the level holding 80.75.
  await expect.poll(() => markedLevels(page)).toEqual(['80.7']);

  // Then only that bid level carries the dot: 5.6px in Binance's text color at 0.8 opacity, after the price text, which keeps its place.
  const dot = await page.locator(MARKED).evaluate((text) => {
    const style = getComputedStyle(text, '::after');
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-PrimaryText)';
    text.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    // Layout snaps sizes to 1/64px, so 5.6px reads back as 5.59375px.
    const size = value => Math.round(parseFloat(value) * 20) / 20;
    return { width: size(style.width), height: size(style.height), position: style.position, background: style.backgroundColor === color, opacity: style.opacity };
  });
  expect(dot).toEqual({ width: 5.6, height: 5.6, position: 'absolute', background: true, opacity: '0.8' });
  expect(await priceRight()).toBe(rightBefore);

  // When the conditional order is cancelled and the Open Orders count changes.
  await page.evaluate((remaining) => window.__BINANCE_FIXTURE__.setOrders(remaining), orders.slice(1));

  // Then the dot goes away.
  await expect.poll(() => markedLevels(page)).toEqual([]);
});

test('user sees the conditional dot come back after the first reads of a slow page load got no answer', async ({ page }) => {
  // Given a current-symbol conditional trigger at 80.75 and a page load whose first two conditional order reads fail.
  const orders = [order('conditional-current', CURRENT_SYMBOL, 'conditional', '80.75')];
  await installScenarioClock(page);
  const { conditionalOrderReads } = await openUserscriptScenario(page, createCancelScenario({
    orders, ui: { orderbookPrecision: '0.1' }, host: { conditionalOrderReadFailures: 2 },
  }));
  await advanceClockUntil(page, async () => conditionalOrderReads() === 1, 'the first read is answered');
  expect(await markedLevels(page)).toEqual([]);

  // When time passes without any Open Orders count change.
  await advanceClockUntil(page, async () => (await markedLevels(page)).length > 0, 'the dot comes back', { timeout: 20_000 });

  // Then the level holding 80.75 carries the dot again, after one retry at 10 s and one at 20 s.
  expect(await markedLevels(page)).toEqual(['80.7']);
  expect(conditionalOrderReads()).toBe(3);
});

test('user sees the conditional dot from a read that Binance answers after 8 seconds', async ({ page }) => {
  // Given a current-symbol conditional trigger at 80.75 and a first conditional order read held by the host.
  const orders = [order('conditional-current', CURRENT_SYMBOL, 'conditional', '80.75')];
  await installScenarioClock(page);
  const { conditionalOrderReads, releaseConditionalOrderRead } = await openUserscriptScenario(page, createCancelScenario({
    orders, ui: { orderbookPrecision: '0.1' }, host: { heldConditionalOrderReads: 1 },
  }));
  await advanceClockUntil(page, async () => conditionalOrderReads() === 1, 'the first read is sent');

  // When Binance answers it 8 s later, as its own reads took 12 to 15 s on 2026-12-20.
  await page.clock.runFor(8_000);
  releaseConditionalOrderRead();

  // Then the read is still awaited, the level holding 80.75 carries the dot, and no retry was needed.
  await expect.poll(() => markedLevels(page)).toEqual(['80.7']);
  expect(conditionalOrderReads()).toBe(1);
});

test('user sees Binance\'s own Basic-order dot enlarged around its place at 80% strength', async ({ page }) => {
  // Given Binance's own 3px dot rule, observed 2026-12-19.
  await openUserscriptScenario(page, createCancelScenario());
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = '.tradew-ob-container .progress-dot{z-index:2;border-radius:50%;width:3px;height:3px;position:absolute;top:8px;left:4px}';
    document.head.append(style);
    document.querySelector('#futuresOrderbook').classList.add('tradew-ob-container');
  });

  // When Binance draws its dot on an ask level.
  await page.evaluate(() => {
    const dot = document.createElement('div');
    dot.className = 'progress-dot';
    document.querySelector('#futuresOrderbook .orderbook-progress').append(dot);
  });

  // Then the userscript's style makes the dot 5.6px at 0.8 opacity and keeps the center of Binance's 3px dot,
  // 9.5px from the row's top and 5.5px from its left. Layout snaps sizes to 1/64px, so positions are compared to 0.05px.
  await expect.poll(() => page.locator('#futuresOrderbook .progress-dot').evaluate((dot) => {
    const box = dot.getBoundingClientRect();
    const row = dot.parentElement.getBoundingClientRect();
    const round = value => Math.round(value * 20) / 20;
    return {
      width: round(box.width), height: round(box.height),
      centerX: round(box.x + box.width / 2 - row.x), centerY: round(box.y + box.height / 2 - row.y),
      opacity: getComputedStyle(dot).opacity,
    };
  })).toEqual({ width: 5.6, height: 5.6, centerX: 5.5, centerY: 9.5, opacity: '0.8' });
});
