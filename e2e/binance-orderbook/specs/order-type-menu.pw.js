import { test, expect } from '../test.js';
import { createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';

const STATUS = '#jh-binance-ladder-status';
const TABS = '.order-type-tabs [role="tablist"]';
const CONDITIONAL_BUTTON = '[data-jh-order-type-conditional]';
const SLOT = '[data-jh-order-type-slot]';
const MENU = '#fixture-order-type-menu';
const success = count => Array.from({ length: count }, () => ({ outcome: 'success', delivery: 'immediate' }));

function menuScenario(menuOrderType = 'POST_ONLY') {
  return createCancelScenario({
    ui: { openableQuantity: '10' },
    host: { orderTypeMenu: true, menuOrderType, submitApiResponses: success(5) },
  });
}

async function events(page, type) {
  return (await readFixtureState(page)).events.filter(event => event.type === type);
}

/** What the user sees in the tab row, in order, with the highlighted entries marked. */
function visibleTabs(page) {
  return page.locator(TABS).evaluate((list) => Array.from(list.children)
    .filter(element => getComputedStyle(element).display !== 'none')
    .map((element) => {
      const field = element.querySelector('.bn-select-field-input');
      const label = field && getComputedStyle(field, '::before').content !== 'none'
        ? getComputedStyle(field, '::before').content.replaceAll('"', '')
        : element.textContent.trim();
      const highlighted = element.matches('[data-jh-order-type-conditional]')
        ? element.classList.contains('active')
        : element.getAttribute('aria-selected') === 'true' && !field?.closest('[data-jh-order-type-slot="CONDITIONAL"]');
      return highlighted ? `[${label}]` : label;
    }));
}

/** The entries Binance's tab underline shows under, by their text. */
function underlinedTabs(page) {
  return page.locator(TABS).evaluate((list) => Array.from(list.children)
    .filter(element => getComputedStyle(element, '::after').opacity !== '0')
    .map(element => element.textContent.trim()));
}

test('user sees Limit, Conditional, Market and the Post Only slot as four fixed entries', async ({ page }) => {
  // Given Binance's form with Post Only selected.
  const scenario = menuScenario();

  // When the page loads with the userscript.
  const { errors } = await openUserscriptScenario(page, scenario);

  // Then the row reads Limit, the fixed Conditional button, Market and the Post Only slot, which shows
  // the short label instead of Binance's "只做Ｍaker (Post Only)".
  await expect.poll(() => visibleTabs(page)).toEqual(['限价', '条件委托', '市价', '[只做 Maker]']);
  await expect(page.locator('#jh-binance-dependency-alert')).toBeHidden();
  expect(errors).toEqual([]);
});

test('user sees the selected order type underlined by a wider bar in Binance\'s primary yellow', async ({ page }) => {
  // Given Binance's form, which draws a 16px --color-BtnBg bar under the selected tab.
  const { errors } = await openUserscriptScenario(page, menuScenario());
  await expect(page.locator(CONDITIONAL_BUTTON)).toBeVisible();

  // When the user selects Market.
  await page.locator(`${TABS} > [data-tab-key="MARKET"]`).click();
  await expect.poll(() => visibleTabs(page)).toEqual(['限价', '条件委托', '[市价]', '只做 Maker']);

  // Then the bar under Market is 24px wide in --color-PrimaryYellow, centered under the tab.
  const bar = await page.locator(`${TABS} > [data-tab-key="MARKET"]`).evaluate((tab) => {
    const style = getComputedStyle(tab, '::after');
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-PrimaryYellow)';
    document.body.append(probe);
    const yellow = getComputedStyle(probe).color;
    probe.remove();
    // The bar is positioned within the tab's padding box.
    const tabWidth = tab.clientWidth;
    return {
      width: style.width, opacity: style.opacity, image: style.backgroundImage,
      primaryYellow: style.backgroundColor === yellow,
      // Binance centers the bar through the tab's flex layout (left), the fixture through auto margins.
      centered: Math.abs(parseFloat(style.left) + parseFloat(style.marginLeft) - (tabWidth - 24) / 2) < 0.5,
    };
  });
  expect(bar).toEqual({ width: '24px', opacity: '1', image: 'none', primaryYellow: true, centered: true });
  expect(errors).toEqual([]);
});

test('user switches to Conditional with one click and back to Post Only with one click on the slot', async ({ page }) => {
  // Given Binance's form with Post Only selected.
  const { errors } = await openUserscriptScenario(page, menuScenario());
  await expect(page.locator(CONDITIONAL_BUTTON)).toBeVisible();

  // When the user clicks the Conditional button.
  await page.locator(CONDITIONAL_BUTTON).click();

  // Then Conditional is picked in Binance's menu, highlighted first, and the slot offers Post Only.
  await expect.poll(async () => (await events(page, 'order-type')).map(({ value }) => value)).toEqual(['CONDITIONAL']);
  await expect.poll(() => visibleTabs(page)).toEqual(['限价', '[条件委托]', '市价', '只做 Maker']);
  // Only the Conditional button is underlined, not also the slot that Binance selected.
  expect(await underlinedTabs(page)).toEqual(['条件委托']);

  // When the user clicks the slot that reads Post Only.
  await page.locator(SLOT).click();

  // Then Post Only is picked in the menu instead of reselecting Conditional.
  await expect.poll(async () => (await events(page, 'order-type-menu-pick')).map(({ testId }) => testId))
    .toEqual(['conditional', 'postOnly']);
  await expect.poll(() => visibleTabs(page)).toEqual(['限价', '条件委托', '市价', '[只做 Maker]']);
  expect(await underlinedTabs(page)).toEqual(['只做Ｍaker (Post Only)']);
  expect(errors).toEqual([]);
});

test('user sees one Conditional after leaving it for Market, and the slot still switches to Post Only', async ({ page }) => {
  // Given the form is on Conditional, so Binance's slot holds Conditional.
  const { errors } = await openUserscriptScenario(page, menuScenario('CONDITIONAL'));
  await expect(page.locator(CONDITIONAL_BUTTON)).toHaveClass(/active/);

  // When the user selects the Market tab, which leaves the slot holding Conditional.
  await page.locator(`${TABS} > [data-tab-key="MARKET"]`).click();

  // Then Market is highlighted and the slot still reads Post Only, so Conditional appears once.
  await expect.poll(() => visibleTabs(page)).toEqual(['限价', '条件委托', '[市价]', '只做 Maker']);
  expect(await underlinedTabs(page)).toEqual(['市价']);

  // When the user clicks the slot.
  await page.locator(SLOT).click();

  // Then Post Only is picked in the menu instead of Binance reselecting Conditional.
  await expect.poll(async () => (await events(page, 'order-type')).map(({ value }) => value)).toEqual(['MARKET', 'POST_ONLY']);
  expect((await events(page, 'order-type-menu-pick')).map(({ testId }) => testId)).toEqual(['postOnly']);
  await expect.poll(() => visibleTabs(page)).toEqual(['限价', '条件委托', '市价', '[只做 Maker]']);
  expect(errors).toEqual([]);
});

test('user keeps four fixed entries when picking Limit and sees no Conditional in the menu', async ({ page }) => {
  // Given Binance's form with Post Only selected.
  const { errors } = await openUserscriptScenario(page, menuScenario());
  await expect(page.locator(SLOT)).toBeVisible();

  // When the user opens the menu over the slot.
  await page.locator(`${SLOT} .bn-select-trigger`).hover();

  // Then the menu keeps Binance's other types but no longer offers Conditional.
  const visibleOptions = () => page.locator(MENU).evaluate(menu => Array.from(menu.children)
    .filter(option => getComputedStyle(option).display !== 'none')
    .map(option => option.textContent.trim()));
  await expect.poll(visibleOptions).toEqual(['跟踪委托', '只做Maker (Post Only)', 'TWAP']);

  // When the user selects the Limit tab.
  await page.locator(`${TABS} > [data-tab-key="LIMIT"]`).click();

  // Then Limit is highlighted in its fixed place and the row keeps its four entries.
  await expect.poll(async () => (await events(page, 'order-type')).map(({ value }) => value)).toEqual(['LIMIT']);
  await expect.poll(() => visibleTabs(page)).toEqual(['[限价]', '条件委托', '市价', '只做 Maker']);
  expect(errors).toEqual([]);
});

test('user gets a ladder in Post Only although the form was left on Conditional', async ({ page }) => {
  // Given the form was left on Conditional, so Binance shows no Post Only tab.
  const { errors } = await openUserscriptScenario(page, menuScenario('CONDITIONAL'), { replacementStream: true });
  await expect(page.locator(CONDITIONAL_BUTTON)).toHaveClass(/active/);

  // When the user opens a ladder.
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();

  // Then the ladder picks Post Only in the menu and every order is Post Only.
  await expect(page.locator(STATUS)).toContainText('已挂 5/5', { timeout: 15_000 });
  expect((await events(page, 'order-type-menu-pick')).map(({ testId }) => testId)).toEqual(['postOnly']);
  expect(new Set((await events(page, 'order-submitted')).map(({ orderType }) => orderType))).toEqual(new Set(['POST_ONLY']));
  expect(errors).toEqual([]);
});

test('user is told to switch type when clicking the orderbook on Trailing Stop, and nothing is submitted', async ({ page }) => {
  // Given the form is on Trailing Stop, which has no single-click order.
  const { errors } = await openUserscriptScenario(page, menuScenario('TRAILING'));
  await expect(page.locator(`${SLOT}[aria-selected="true"]`)).toHaveAttribute('data-tab-key', 'TRAILING');

  // When the user clicks a bid in the orderbook.
  await page.locator('#futuresOrderbook .bid-light.emit-price').first().click();

  // Then the click is refused, the form is kept, and no order is submitted.
  await expect(page.locator(STATUS)).toHaveText('单击下单未执行：请先切到只做 Maker、限价、市价或条件委托');
  expect(await events(page, 'order-submitted')).toEqual([]);
  expect(await events(page, 'order-type')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user sees a dependency alert and a stopped ladder when the menu has no Post Only option', async ({ page }) => {
  // Given the form is on Conditional and Binance's menu lost its Post Only option.
  const { errors } = await openUserscriptScenario(page, menuScenario('CONDITIONAL'), { replacementStream: true });
  await page.evaluate(() => {
    // Runs after the slot's own hover handler, before anything can read the menu.
    document.addEventListener('mouseover', () => {
      document.querySelector('[data-testid="postOnly"][role="option"]')?.remove();
    });
  });

  // When the user opens a ladder.
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();

  // Then the ladder does not start and the panel names the changed dependency.
  await expect(page.locator(STATUS)).toContainText('只做 Maker 未生效', { timeout: 15_000 });
  await expect(page.locator('#jh-binance-dependency-alert')).toBeVisible();
  expect(await events(page, 'order-submitted')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user keeps a conditional draft when clicking Conditional again', async ({ page }) => {
  // Given the form is already on Conditional.
  await installScenarioClock(page);
  const { errors } = await openUserscriptScenario(page, menuScenario('CONDITIONAL'));
  await expect(page.locator(CONDITIONAL_BUTTON)).toHaveClass(/active/);
  await pauseScenarioClock(page);

  // When the user clicks the Conditional button again and the menu's whole wait passes.
  await page.locator(CONDITIONAL_BUTTON).click();
  await page.clock.runFor(6000);

  // Then Binance's menu is not used and the type is not picked again.
  expect(await events(page, 'order-type-menu-opened')).toEqual([]);
  expect(await events(page, 'order-type')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user sees a dependency alert only when the order type tabs stay unrecognized', async ({ page }) => {
  // Given Binance's form whose menu slot can lose its select field, as after a layout change.
  await installScenarioClock(page);
  const { errors } = await openUserscriptScenario(page, menuScenario());
  await expect(page.locator(CONDITIONAL_BUTTON)).toBeVisible();
  await pauseScenarioClock(page);
  const alert = page.locator('#jh-binance-dependency-alert');
  const field = page.locator(`${SLOT} .bn-select-field-input`);

  // When the field disappears and comes back within the grace period.
  await field.evaluate((element) => { window.__field = element; element.remove(); });
  await page.clock.runFor(500);
  await page.evaluate(() => document.querySelector('[data-jh-order-type-slot] .bn-select-field').append(window.__field));
  await page.clock.runFor(4000);

  // Then no alert is raised.
  await expect(alert).toBeHidden();

  // When the field disappears for good and the grace period passes.
  await field.evaluate(element => element.remove());
  await page.clock.runFor(3500);

  // Then the alert names the changed dependency.
  await expect(alert).toBeVisible();
  expect(errors).toEqual([]);
});

test('user gets a stopped ladder but no dependency alert when the menu does not open in time', async ({ page }) => {
  // Given the form is on Conditional and Binance's menu does not open, as on a slow page.
  await installScenarioClock(page);
  const { errors } = await openUserscriptScenario(page, menuScenario('CONDITIONAL'), { replacementStream: true });
  await expect(page.locator(CONDITIONAL_BUTTON)).toHaveClass(/active/);
  await page.evaluate(() => {
    document.addEventListener('mouseover', event => event.stopPropagation(), true);
  });
  await pauseScenarioClock(page);

  // When the user opens a ladder and the menu's whole wait passes.
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  await page.clock.runFor(11_000);

  // Then the ladder does not start, nothing is submitted, and no dependency is blamed.
  await expect(page.locator(STATUS)).toContainText('只做 Maker 未生效');
  await expect(page.locator('#jh-binance-dependency-alert')).toBeHidden();
  expect(await events(page, 'order-submitted')).toEqual([]);
  expect(errors).toEqual([]);
});
