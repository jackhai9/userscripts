import { test, expect } from '../test.js';
import { createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';
import { installSimulatedVisibility, setSimulatedVisibility } from '../helpers/simulated-visibility.js';
import { openUserscriptScenario } from '../helpers/userscript-page.js';

const LINK = '[data-orderbook-legend-link]';
const GROUP = '[data-jh-header-toolbar]';
const MORE = '[data-jh-header-toolbar-more]';
const ALERT = '#jh-binance-dependency-alert';
const LEGEND_URL = 'https://legend.coinglass.com/zh/chart?exchange=Binance&symbol=HYPEUSDT';

/** Opens the fixture on a paused virtual clock with the link mounted in the header button group. */
async function openWithLegendLink(page) {
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, createCancelScenario());
  await pauseScenarioClock(page);
  await page.clock.runFor(5_000);
  await expect(page.locator(LINK)).toHaveAttribute('href', LEGEND_URL);
  return { host };
}

/** A hidden tab may defer the native header; the fixture removes it to stand for that. */
async function holdHeader(page) {
  await page.evaluate(() => {
    window.__heldHeader = document.querySelector('header.header');
    window.__heldHeader.remove();
  });
}

async function renderHeader(page) {
  await page.evaluate(() => document.body.prepend(window.__heldHeader));
}

/**
 * Legend link lines of the panel dependency alert. The fixture's chart frame also raises an unrelated
 * chart-save alert after about a minute of virtual time, so assertions read only this area.
 */
async function readLegendAlertLines(page) {
  const title = await page.locator(ALERT).getAttribute('title');
  return (title ?? '').split('\n').filter((line) => line.startsWith('Legend 跳转按钮失效'));
}

test('user sees the Legend link in a separate button group right after the native header menu', async ({ page }) => {
  // Given the trading page with its native header.
  await page.setViewportSize({ width: 1400, height: 900 });
  const { host } = await openWithLegendLink(page);

  // When the user looks at the header.
  const menu = await page.locator('.header-menu-list').boundingBox();
  const group = await page.locator(GROUP).boundingBox();
  const divider = await page.locator(GROUP).evaluate((element) => getComputedStyle(element).borderLeftWidth);

  // Then the group follows the menu behind a gap and a divider, with the link visible inside it.
  expect(group.x - (menu.x + menu.width)).toBeGreaterThanOrEqual(16);
  expect(divider).toBe('1px');
  await expect(page.locator(`${GROUP} ${LINK}`)).toBeVisible();
  await expect(page.locator(`${GROUP} + .header-children`)).toHaveCount(1);
  await expect(page.locator(MORE)).toBeHidden();
  expect(host.errors).toEqual([]);
});

test('user reaches the Legend link through the "⋯" menu when the header is too narrow', async ({ page }) => {
  // Given the link in a header too narrow to show the group expanded.
  await page.setViewportSize({ width: 1400, height: 900 });
  const { host } = await openWithLegendLink(page);
  await page.setViewportSize({ width: 690, height: 900 });
  await page.clock.runFor(5_000);
  await expect(page.locator(MORE)).toBeVisible();
  await expect(page.locator(LINK)).toBeHidden();

  // When the user opens the "⋯" menu.
  await page.locator(MORE).click();

  // Then the link is visible in the dropdown.
  await expect(page.locator(LINK)).toBeVisible();
  await expect(page.locator(LINK)).toHaveAttribute('href', LEGEND_URL);

  // When the user clicks elsewhere on the page.
  await page.locator('#futuresOrderbook').click({ position: { x: 5, y: 5 } });

  // Then the dropdown closes.
  await expect(page.locator(LINK)).toBeHidden();

  // When the window widens again and the next sync runs.
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.clock.runFor(5_000);

  // Then the group is expanded again without the "⋯" button.
  await expect(page.locator(LINK)).toBeVisible();
  await expect(page.locator(MORE)).toBeHidden();
  expect(host.errors).toEqual([]);
});

test('user never sees the script buttons overlap the native header icons when even "⋯" does not fit', async ({ page }) => {
  // Given the link mounted in a wide header.
  await page.setViewportSize({ width: 1400, height: 900 });
  const { host } = await openWithLegendLink(page);

  // When the window narrows until the native menu and icons fill the header and the next sync runs.
  await page.setViewportSize({ width: 560, height: 900 });
  await page.clock.runFor(5_000);

  // Then the group is hidden instead of overlapping the account icons.
  await expect(page.locator(GROUP)).toHaveAttribute('data-mode', 'hidden');
  await expect(page.locator(MORE)).toBeHidden();
  await expect(page.locator(LINK)).toBeHidden();

  // When the window widens again and the next sync runs.
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.clock.runFor(5_000);

  // Then the expanded group returns.
  await expect(page.locator(LINK)).toBeVisible();
  expect(host.errors).toEqual([]);
});

test('user sees no dependency alert while a slow load renders the header late', async ({ page }) => {
  // Given a trading page whose native header has not rendered yet.
  const { host } = await openWithLegendLink(page);
  await holdHeader(page);

  // When the header stays absent for 30 seconds of route syncs and then renders.
  await page.clock.runFor(30_000);
  await expect(page.locator(LINK)).toHaveCount(0);
  expect(await readLegendAlertLines(page)).toEqual([]);
  await renderHeader(page);
  await page.clock.runFor(5_000);

  // Then the link returns in the header group without any dependency alert.
  await expect(page.locator(`header ${GROUP} ${LINK}`)).toHaveAttribute('href', LEGEND_URL);
  expect(await readLegendAlertLines(page)).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user is alerted once when the trading page keeps no matching header for a minute', async ({ page }) => {
  // Given a trading page whose native header no longer matches the contract.
  const { host } = await openWithLegendLink(page);
  await holdHeader(page);

  // When the header stays unmatched for under a minute after the first sync notices it.
  await page.clock.runFor(55_000);

  // Then no Legend link alert is shown yet.
  expect(await readLegendAlertLines(page)).toEqual([]);

  // When the header is still unmatched past a minute and later syncs keep missing it.
  await page.clock.runFor(30_000);

  // Then the Legend link dependency is reported exactly once.
  await expect(page.locator(ALERT)).toBeVisible();
  expect(await readLegendAlertLines(page)).toEqual([
    'Legend 跳转按钮失效（顶部导航栏结构）：顶部导航栏按钮区的「Legend ↗」按钮不会出现。细节：no page header menu matched for 60 s',
  ]);
  await expect(page.locator(LINK)).toHaveCount(0);
  expect(host.errors).toEqual([]);
});

test('user hiding the tab restarts the header wait', async ({ page }) => {
  // Given a visible trading page that has lacked its header for 40 seconds.
  const { host } = await openWithLegendLink(page);
  await installSimulatedVisibility(page);
  await holdHeader(page);
  await page.clock.runFor(40_000);

  // When the tab is hidden for 30 seconds and then stays visible for another 40 seconds.
  await setSimulatedVisibility(page, true);
  await page.clock.runFor(30_000);
  await setSimulatedVisibility(page, false);
  await page.clock.runFor(40_000);

  // Then neither visible stretch reaches a minute, so no Legend link alert is shown.
  expect(await readLegendAlertLines(page)).toEqual([]);
  expect(host.errors).toEqual([]);
});
