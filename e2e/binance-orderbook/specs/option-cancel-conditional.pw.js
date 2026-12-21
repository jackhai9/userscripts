import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, OTHER_SYMBOL, POSITION_SETS, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { advanceClockUntil, installScenarioClock } from '../helpers/scenario-clock.js';

const CANCEL = '[data-ladder-cancel-symbol="true"]';
const STATUS = '#jh-binance-ladder-status';
const ALERT = '#jh-binance-dependency-alert';

function basic(id, symbol) {
  return { id, symbol, kind: 'basic', side: 'SELL', price: symbol === CURRENT_SYMBOL ? '90.0' : '120000.0', quantity: '0.01' };
}

/** A conditional order as `open-algo-order` and the Conditional list show it (RESOLVUSDT, 2026-12-20). */
function conditional(id, symbol, algoId, { closePosition = false, quantityText } = {}) {
  return { id, symbol, kind: 'conditional', side: '平多', price: '70.0', quantity: '0.02', algoId, closePosition, quantityText };
}

const QUANTITY_A = conditional('cond-a', CURRENT_SYMBOL, 101);
const QUANTITY_B = conditional('cond-b', CURRENT_SYMBOL, 102);
const PROTECTION = conditional('cond-tpsl', CURRENT_SYMBOL, 103, { closePosition: true });
const OTHER_CONDITIONAL = conditional('cond-other', OTHER_SYMBOL, 201);

async function openWith(page, orders, host = {}) {
  const loaded = await openUserscriptScenario(page, createCancelScenario({
    orders, positions: POSITION_SETS.current, host: { cancelQuestion: 'counted', ...host },
  }));
  const remainingIds = async () => (await readFixtureState(page)).orders.map(({ id }) => id).sort();
  return { ...loaded, remainingIds };
}

test('user who Option-clicks cancel loses the contract\'s Basic and quantity conditional orders but keeps its close-position TP/SL', async ({ page }) => {
  // Given Basic and conditional orders on both contracts, one current conditional being a close-position TP/SL.
  const host = await openWith(page, [
    basic('basic-current', CURRENT_SYMBOL), basic('basic-other', OTHER_SYMBOL),
    QUANTITY_A, PROTECTION, QUANTITY_B, OTHER_CONDITIONAL,
  ]);

  // When the user Option-clicks cancel.
  await page.locator(CANCEL).click({ modifiers: ['Alt'] });

  // Then Binance received exactly the two quantity conditional cancellations after the Basic one, and the page is restored.
  await expect(page.locator(STATUS)).toHaveText('撤单已完成 · 条件委托已撤 2 笔 · 保留全部平仓 1 笔');
  expect(host.conditionalCancelRequests()).toEqual([101, 102]);
  expect(await host.remainingIds()).toEqual(['basic-other', 'cond-other', 'cond-tpsl']);
  const state = await readFixtureState(page);
  expect(state).toMatchObject({ accountTab: 'positions', openOrdersSubTab: 'basic', hideOtherSymbols: false });
  expect(host.errors).toEqual([]);
});

test('user who clicks cancel without Option keeps every conditional order', async ({ page }) => {
  // Given a Basic and a quantity conditional order on the contract.
  const host = await openWith(page, [basic('basic-current', CURRENT_SYMBOL), QUANTITY_A]);

  // When the user clicks cancel.
  await page.locator(CANCEL).click();

  // Then only the Basic order is cancelled.
  await expect(page.locator(STATUS)).toHaveText('撤单已完成');
  expect(host.conditionalCancelRequests()).toEqual([]);
  expect(await host.remainingIds()).toEqual(['cond-a']);
});

test('user who Option-cancels with only a close-position TP/SL left keeps it', async ({ page }) => {
  // Given a Basic order and the contract's close-position TP/SL.
  const host = await openWith(page, [basic('basic-current', CURRENT_SYMBOL), PROTECTION]);

  // When the user Option-clicks cancel.
  await page.locator(CANCEL).click({ modifiers: ['Alt'] });

  // Then the TP/SL stays and nothing was sent for it.
  await expect(page.locator(STATUS)).toHaveText('撤单已完成 · 保留全部平仓 1 笔');
  expect(host.conditionalCancelRequests()).toEqual([]);
  expect(await host.remainingIds()).toEqual(['cond-tpsl']);
});

test('user who Option-cancels gets no conditional cancel when the list shows more quantity orders than Binance reports', async ({ page }) => {
  // Given a close-position TP/SL whose row shows a quantity, so the list has three quantity rows against two.
  const host = await openWith(page, [
    QUANTITY_A, conditional('cond-tpsl', CURRENT_SYMBOL, 103, { closePosition: true, quantityText: '0.02 HYPE' }), QUANTITY_B,
  ]);

  // When the user Option-clicks cancel.
  await page.locator(CANCEL).click({ modifiers: ['Alt'] });

  // Then no conditional order is cancelled.
  await expect(page.locator(STATUS)).toHaveText('条件委托列表与接口数据不一致，已停止撤单');
  expect(host.conditionalCancelRequests()).toEqual([]);
  expect(await host.remainingIds()).toEqual(['cond-a', 'cond-b', 'cond-tpsl']);
});

test('user keeps a close-position TP/SL whose row misreports it, because its cancel request never leaves the page', async ({ page }) => {
  // Given the TP/SL row shows a quantity while a quantity order's row shows 全部平仓, and the TP/SL is listed first.
  const host = await openWith(page, [
    conditional('cond-tpsl', CURRENT_SYMBOL, 103, { closePosition: true, quantityText: '0.02 HYPE' }),
    conditional('cond-a', CURRENT_SYMBOL, 101, { quantityText: '全部平仓' }), QUANTITY_B,
  ]);

  // When the user Option-clicks cancel and the TP/SL row is clicked first.
  await page.locator(CANCEL).click({ modifiers: ['Alt'] });

  // Then its request is refused before Binance sees it and the batch stops.
  await expect(page.locator(STATUS)).toContainText('条件委托撤单请求不在可撤范围内，已停止');
  expect(host.conditionalCancelRequests()).toEqual([]);
  expect(await host.remainingIds()).toEqual(['cond-a', 'cond-b', 'cond-tpsl']);
});

test('user who Option-cancels sees it stop at the first conditional cancellation Binance does not confirm', async ({ page }) => {
  // Given two quantity conditional orders and a refused first cancellation.
  const host = await openWith(page, [QUANTITY_A, QUANTITY_B], { conditionalCancelFailures: 1 });

  // When the user Option-clicks cancel.
  await page.locator(CANCEL).click({ modifiers: ['Alt'] });

  // Then the second order is not attempted.
  await expect(page.locator(STATUS)).toContainText('条件委托撤单未确认，已停止');
  expect(host.conditionalCancelRequests()).toEqual([101]);
  expect(await host.remainingIds()).toEqual(['cond-a', 'cond-b']);
});

test('user keeps a close-position TP/SL protected from a late request after a cancel click that sent nothing', async ({ page }) => {
  // Given a quantity conditional order whose cancel click sends no request, next to the contract's TP/SL.
  await installScenarioClock(page);
  const host = await openWith(page, [QUANTITY_A, PROTECTION], { rowCancelModesById: { 'cond-a': 'unchanged' } });

  // When the user Option-clicks cancel and the click's request never comes.
  await page.locator(CANCEL).click({ modifiers: ['Alt'] });
  await advanceClockUntil(page, async () => (await page.locator(STATUS).textContent()).includes('未发出撤单请求'),
    'the batch stops after the request wait');

  // Then the change is reported, and a cancel request for the TP/SL sent afterwards still never reaches Binance.
  await expect(page.locator(STATUS)).toHaveText('条件委托撤销点击后未发出撤单请求，已停止');
  await expect(page.locator(ALERT)).toBeVisible();
  const late = await page.evaluate(() => fetch('/bapi/futures/v1/private/future/order/cancel-algoOrder', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algoId: 103, symbol: 'HYPEUSDT' }),
  }).then(() => 'sent', (error) => error.message));
  expect(late).toBe('Conditional cancel blocked');
  expect(host.conditionalCancelRequests()).toEqual([]);
  expect(await host.remainingIds()).toEqual(['cond-a', 'cond-tpsl']);
});

test('user who Option-cancels gets no conditional cancel when a row reads as neither a quantity nor close-position', async ({ page }) => {
  // Given a quantity conditional order whose row shows an unknown quantity text.
  const host = await openWith(page, [conditional('cond-a', CURRENT_SYMBOL, 101, { quantityText: '1.4 USDT' })]);

  // When the user Option-clicks cancel.
  await page.locator(CANCEL).click({ modifiers: ['Alt'] });

  // Then the row is not guessed at and nothing is cancelled.
  await expect(page.locator(STATUS)).toHaveText('无法识别条件委托行，已停止撤单');
  expect(host.conditionalCancelRequests()).toEqual([]);
  expect(await host.remainingIds()).toEqual(['cond-a']);
});

test('user who Option-cancels sees the Basic result kept and the conditional step reported failed when Binance does not list conditional orders', async ({ page }) => {
  // Given a Basic order and a quantity conditional order, while Binance answers every conditional order read with HTTP 503.
  const host = await openWith(page, [basic('basic-current', CURRENT_SYMBOL), QUANTITY_A], { conditionalOrderReadFailures: 99 });

  // When the user Option-clicks cancel.
  await page.locator(CANCEL).click({ modifiers: ['Alt'] });

  // Then the Basic order is gone, the conditional order stays, and the status names the failed step instead of success.
  await expect(page.locator(STATUS)).toContainText('撤条件委托失败');
  expect(host.conditionalCancelRequests()).toEqual([]);
  expect(await host.remainingIds()).toEqual(['cond-a']);
});

test('user with only a close-position TP/SL sees kept protection on Option-cancel and no basic orders on plain cancel', async ({ page }) => {
  // Given only the contract's close-position TP/SL protection is open.
  const host = await openWith(page, [PROTECTION]);

  // When the user plain-clicks cancel.
  await page.locator(CANCEL).click();

  // Then plain cancel states that there are no Basic orders without claiming the symbol has no orders at all.
  await expect(page.locator(STATUS)).toHaveText('当前交易对无基础单');
  await expect(page.locator(CANCEL)).toHaveText('无可撤单');
  expect(host.conditionalCancelRequests()).toEqual([]);

  // When the user Option-clicks cancel on the same protection-only state.
  await page.locator(CANCEL).click({ modifiers: ['Alt'] });

  // Then Option-cancel reports no cancellable orders while naming the kept close-position protection.
  await expect(page.locator(STATUS)).toHaveText('无可撤挂单 · 保留全部平仓 1 笔');
  await expect(page.locator(CANCEL)).toHaveText('无可撤单');
  expect(host.conditionalCancelRequests()).toEqual([]);
  expect(await host.remainingIds()).toEqual(['cond-tpsl']);
});

test('user who Option-cancels with no Basic or conditional orders sees that the symbol truly has no open orders', async ({ page }) => {
  // Given only another contract has a conditional order, while the current contract has none.
  const host = await openWith(page, [OTHER_CONDITIONAL]);

  // When the user Option-clicks cancel.
  await page.locator(CANCEL).click({ modifiers: ['Alt'] });

  // Then Option-cancel confirms the current symbol has no open orders at all.
  await expect(page.locator(STATUS)).toHaveText('当前交易对无挂单');
  await expect(page.locator(CANCEL)).toHaveText('无可撤单');
  expect(host.conditionalCancelRequests()).toEqual([]);
  expect(await host.remainingIds()).toEqual(['cond-other']);
});
