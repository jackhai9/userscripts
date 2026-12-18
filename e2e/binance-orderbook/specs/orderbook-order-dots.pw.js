import { test, expect } from '../test.js';

import { CURRENT_SYMBOL, OTHER_SYMBOL, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario } from '../helpers/userscript-page.js';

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

  // Then only that bid level carries the dot: 7px in Binance's text color, after the price text, which keeps its place.
  const dot = await page.locator(MARKED).evaluate((text) => {
    const style = getComputedStyle(text, '::after');
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-PrimaryText)';
    text.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return { width: style.width, height: style.height, position: style.position, background: style.backgroundColor === color };
  });
  expect(dot).toEqual({ width: '7px', height: '7px', position: 'absolute', background: true });
  expect(await priceRight()).toBe(rightBefore);

  // When the conditional order is cancelled and the Open Orders count changes.
  await page.evaluate((remaining) => window.__BINANCE_FIXTURE__.setOrders(remaining), orders.slice(1));

  // Then the dot goes away.
  await expect.poll(() => markedLevels(page)).toEqual([]);
});

test('user sees Binance\'s own Basic-order dot enlarged around its place', async ({ page }) => {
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

  // Then the userscript's style makes the dot 7px and keeps the center of Binance's 3px dot, 9.5px from the row's top and 5.5px from its left.
  await expect.poll(() => page.locator('#futuresOrderbook .progress-dot').evaluate((dot) => {
    const box = dot.getBoundingClientRect();
    const row = dot.parentElement.getBoundingClientRect();
    return { width: box.width, height: box.height, centerX: box.x + box.width / 2 - row.x, centerY: box.y + box.height / 2 - row.y };
  })).toEqual({ width: 7, height: 7, centerX: 5.5, centerY: 9.5 });
});
