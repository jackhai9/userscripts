import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, OTHER_SYMBOL, ORDER_SETS, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario } from '../helpers/userscript-page.js';

const PANEL = '#jh-binance-close-qty-multiplier-panel';
const STATUS = '#jh-binance-ladder-status';
const ROW = '#jh-binance-ladder-status-row';
const WAIT = { timeout: 15_000 };

test('user no longer sees the last contract result after switching contracts', async ({ page }) => {
  // Given the current contract reports a finished cancellation.
  const host = await openUserscriptScenario(page, createCancelScenario({
    orders: ORDER_SETS.both, host: { cancelQuestion: 'counted' },
  }));
  await page.locator('[data-ladder-cancel-symbol="true"]').click();
  await expect(page.locator(STATUS)).toHaveText('撤单已完成', WAIT);

  // When the user opens another contract.
  await page.evaluate((symbol) => window.__BINANCE_FIXTURE__.switchSymbol(symbol), OTHER_SYMBOL);

  // Then the panel is idle for it.
  await expect(page.locator(STATUS)).toHaveText('空闲');
  expect(host.errors).toEqual([]);
});

test('user reads the whole continuous progress on two lines without the panel changing its height', async ({ page }) => {
  // Given a continuous close whose third order waits for its acknowledgement.
  const host = await openUserscriptScenario(page, createCancelScenario({
    positions: [{ symbol: CURRENT_SYMBOL, side: 'SHORT', quantity: '100' }],
    ui: { tradeMode: 'CLOSE', orderbookPrecision: '0.1' },
    host: {
      submitApiResponses: Array.from({ length: 6 }, (_, index) => ({
        outcome: 'success', delivery: [2, 3].includes(index) ? 'manual' : 'immediate',
      })),
    },
  }));
  const panel = page.locator(PANEL);
  const idleHeight = (await page.locator(ROW).boundingBox()).height;
  await panel.locator('[data-ladder-group="levels"][data-ladder-value="3"]').click();
  await panel.getByRole('button', { name: '阶梯平空', exact: true }).click({ modifiers: ['Alt'] });
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([3]);
  const runningHeight = (await page.locator(ROW).boundingBox()).height;

  // When the round ends and its longest progress text is shown.
  await host.releaseSubmitResponse(3);
  await expect(page.locator(STATUS)).toHaveText('连续阶梯平空 · 1s 后继续 · 1/1 轮 · 本轮 3/3 笔 · 累计 3 笔');

  // Then nothing is cut off and the row kept its two-line height.
  const { client, scroll } = await page.locator(STATUS).evaluate((node) => ({ client: node.clientHeight, scroll: node.scrollHeight }));
  expect(scroll).toBeLessThanOrEqual(client);
  expect([idleHeight, runningHeight, (await page.locator(ROW).boundingBox()).height]).toEqual([18, 36, 36]);
  expect(host.errors).toEqual([]);
});
