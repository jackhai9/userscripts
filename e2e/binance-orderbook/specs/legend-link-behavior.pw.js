import { test, expect } from '../test.js';
import { createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';
import { installSimulatedVisibility, setSimulatedVisibility } from '../helpers/simulated-visibility.js';
import { openUserscriptScenario } from '../helpers/userscript-page.js';

const LINK = '[data-orderbook-legend-link]';
const ALERT = '#jh-binance-dependency-alert';
const LEGEND_URL = 'https://legend.coinglass.com/zh/chart?exchange=Binance&symbol=HYPEUSDT';

/** Opens the fixture on a paused virtual clock with the link mounted after the interval row. */
async function openWithLegendLink(page) {
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, createCancelScenario());
  await pauseScenarioClock(page);
  // The fixture installs its chart API after the startup sync, so the next watchdog sync mounts the link.
  await page.clock.runFor(5_000);
  await expect(page.locator(LINK)).toHaveAttribute('href', LEGEND_URL);
  return { host };
}

/** A slow Binance load has a ready chart API before the interval row is rendered. */
async function holdIntervalRow(page) {
  await page.evaluate(() => {
    window.__heldIntervalRow = document.querySelector('.chart-toolbar');
    window.__heldIntervalRow.remove();
  });
}

/**
 * Legend link lines of the panel dependency alert. The fixture's chart frame also raises an unrelated
 * chart-save alert after about a minute of virtual time, so assertions read only this area.
 */
async function readLegendAlertLines(page) {
  const title = await page.locator(ALERT).getAttribute('title');
  return (title ?? '').split('\n').filter((line) => line.startsWith('Legend 跳转按钮失效'));
}

async function renderIntervalRow(page) {
  await page.evaluate(() => document.querySelector('.chart-widget-root').prepend(window.__heldIntervalRow));
}

test('user sees no dependency alert while a slow load renders the interval row after the chart is ready', async ({ page }) => {
  // Given a ready chart whose interval row Binance has not rendered yet.
  const { host } = await openWithLegendLink(page);
  await holdIntervalRow(page);

  // When the row stays absent for 30 seconds of route syncs and then renders.
  await page.clock.runFor(30_000);
  await expect(page.locator(LINK)).toHaveCount(0);
  expect(await readLegendAlertLines(page)).toEqual([]);
  await renderIntervalRow(page);
  await page.clock.runFor(5_000);

  // Then the link returns after the row without any dependency alert.
  await expect(page.locator(LINK)).toHaveAttribute('href', LEGEND_URL);
  await expect(page.locator(`.chart-toolbar + ${LINK}`)).toHaveCount(1);
  expect(await readLegendAlertLines(page)).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user is alerted once when a ready chart keeps no matching interval row for a minute', async ({ page }) => {
  // Given a ready chart whose interval row no longer matches the contract.
  const { host } = await openWithLegendLink(page);
  await holdIntervalRow(page);

  // When the row stays unmatched for under a minute after the first sync notices it.
  await page.clock.runFor(55_000);

  // Then no Legend link alert is shown yet.
  expect(await readLegendAlertLines(page)).toEqual([]);

  // When the row is still unmatched past a minute and later syncs keep missing it.
  await page.clock.runFor(30_000);

  // Then the Legend link dependency is reported exactly once.
  await expect(page.locator(ALERT)).toBeVisible();
  expect(await readLegendAlertLines(page)).toEqual([
    'Legend 跳转按钮失效（图表周期栏结构）：图表周期栏后面的「Legend ↗」按钮不会出现。细节：chart is ready but no interval row matched for 60 s',
  ]);
  await expect(page.locator(LINK)).toHaveCount(0);
  expect(host.errors).toEqual([]);
});

test('user hiding the tab restarts the interval row wait', async ({ page }) => {
  // Given a visible ready chart that has lacked its interval row for 40 seconds.
  const { host } = await openWithLegendLink(page);
  await installSimulatedVisibility(page);
  await holdIntervalRow(page);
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
