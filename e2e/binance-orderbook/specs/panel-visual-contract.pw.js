import { test, expect } from '../test.js';

import { POSITION_SETS, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario } from '../helpers/userscript-page.js';
import { readPanelVisualContract } from '../helpers/visual-contract.js';
import { binanceThemeRgb, switchBinanceTheme } from '../fixtures/binance-theme.js';
import { hitTargetsAtSurfaceCenters, showNativeModalMask, showNativeSettingsDrawer } from '../fixtures/binance-layers.js';

/** Native overlays that must cover every script surface: a dialog mask and the header settings drawer. */
const NATIVE_OVERLAYS = [
  { name: 'dialog', open: showNativeModalMask },
  { name: 'settings drawer', open: showNativeSettingsDrawer },
];

const PANEL_SELECTOR = '#jh-binance-close-qty-multiplier-panel';

async function expectPrecisionReady(page) {
  await expect(page.locator(PANEL_SELECTOR).locator('[data-orderbook-precision-value="0.01"]'))
    .toBeEnabled({ timeout: 8_000 });
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
}

async function expectVisualContract(page, name) {
  const contract = await readPanelVisualContract(page);
  expect(`${JSON.stringify(contract, null, 2)}\n`).toMatchSnapshot(name);
}

async function expectNativeDivider(page) {
  const divider = await page.locator(PANEL_SELECTOR).evaluate((panel) => {
    const panelRect = panel.getBoundingClientRect();
    const ladder = panel.querySelector('[data-panel-group="ladder"]');
    const ladderRect = ladder.getBoundingClientRect();
    const style = getComputedStyle(ladder);
    return {
      leftInset: ladderRect.left - panelRect.left,
      rightInset: panelRect.right - ladderRect.right,
      borderTopWidth: style.borderTopWidth,
      borderTopColor: style.borderTopColor,
    };
  });
  expect(divider).toEqual({
    leftInset: 1,
    rightInset: 1,
    borderTopWidth: '2px',
    borderTopColor: 'rgb(237, 237, 237)',
  });
}

test('user sees the fixed panel layout in open mode', async ({ page }) => {
  // Given the native trade form starts in open mode.
  const scenario = createCancelScenario({
    ui: { tradeMode: 'OPEN' },
  });
  // When the user opens the generated userscript panel.
  await openUserscriptScenario(page, scenario);
  // Then the precision controls, full-width divider, and layout match the checked-in visual contract.
  await expectPrecisionReady(page);
  await expect(page.locator('#jh-binance-auto-rebalance-status')).toBeVisible();
  await expectNativeDivider(page);
  await expectVisualContract(page, 'open-fixed.visual.json');
});

test('user sees only valid close directions enabled in the fixed panel layout', async ({ page }) => {
  // Given the current symbol has only a long position and the trade form starts in close mode.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.current,
    ui: { tradeMode: 'CLOSE' },
  });
  // When the user opens the generated userscript panel.
  await openUserscriptScenario(page, scenario);
  // Then the long direction is enabled, the short direction is disabled, and the visual contract is unchanged.
  const panel = page.locator(PANEL_SELECTOR);
  await expect(panel.getByRole('radio', { name: '平多' })).toBeEnabled();
  await expect(panel.getByRole('radio', { name: '平空' })).toBeDisabled();
  await expectPrecisionReady(page);
  await expectNativeDivider(page);
  await expectVisualContract(page, 'close-fixed.visual.json');
});

test('user sees the fixed panel follow the Binance dark theme', async ({ page }) => {
  // Given the open-mode panel is rendered on a Binance page in the light theme.
  const scenario = createCancelScenario({
    ui: { tradeMode: 'OPEN' },
  });
  await openUserscriptScenario(page, scenario);
  await expectPrecisionReady(page);
  const panel = page.locator(PANEL_SELECTOR);
  await expect(panel).toHaveCSS('background-color', binanceThemeRgb('light', 'BasicBg'));
  // When Binance switches to its dark theme.
  await switchBinanceTheme(page, 'dark');
  // Then the panel surface, text, border and every control use the dark Binance colors.
  await expect(panel).toHaveCSS('background-color', binanceThemeRgb('dark', 'BasicBg'));
  await expect(panel).toHaveCSS('color', binanceThemeRgb('dark', 'PrimaryText'));
  await expect(panel).toHaveCSS('border-top-color', binanceThemeRgb('dark', 'Line'));
  await expect(panel.locator('[data-panel-group="ladder"]')).toHaveCSS('border-top-color', binanceThemeRgb('dark', 'Line'));
  // The multiplier input animates its border color, so the contract is read after it settles.
  await expect(panel.locator('#jh-binance-close-qty-multiplier-input')).toHaveCSS('border-top-color', binanceThemeRgb('dark', 'InputLine'));
  await expectVisualContract(page, 'open-fixed-dark.visual.json');
});

for (const overlay of NATIVE_OVERLAYS) {
  test(`user sees the fixed panel covered by a native Binance ${overlay.name}`, async ({ page }) => {
    // Given the open-mode panel is visible and directly reachable on the page.
    await openUserscriptScenario(page, createCancelScenario({ ui: { tradeMode: 'OPEN' } }));
    await expectPrecisionReady(page);
    expect(await hitTargetsAtSurfaceCenters(page, [PANEL_SELECTOR])).toEqual({ [PANEL_SELECTOR]: 'script-surface' });
    // When Binance opens its native overlay.
    await overlay.open(page);
    // Then the overlay covers the panel instead of staying on top
    expect(await hitTargetsAtSurfaceCenters(page, [PANEL_SELECTOR])).toEqual({ [PANEL_SELECTOR]: 'native-mask' });
  });
}

test('user reads every English option label inside its own column', async ({ page }) => {
  // Given the open-mode panel is rendered on an English Binance route.
  await openUserscriptScenario(page, createCancelScenario({ ui: { tradeMode: 'OPEN' } }));
  await expectPrecisionReady(page);
  await page.evaluate(() => history.pushState({}, '', location.pathname.replace('/zh-CN/', '/en/')));
  await expect(page.locator(PANEL_SELECTOR).getByText('Precision', { exact: true })).toBeVisible();
  // When the label text of each ladder option and precision row is measured.
  const rows = await page.locator(PANEL_SELECTOR).evaluate((panel) => [...panel.querySelectorAll('[data-panel-group="ladder"] div[style*="grid-template-columns"] > span[title]:first-child')]
    .map((label) => {
      const range = document.createRange();
      range.selectNodeContents(label);
      const text = range.getBoundingClientRect();
      const cell = label.getBoundingClientRect();
      const next = label.nextElementSibling.getBoundingClientRect();
      return { label: label.textContent, overflow: Math.round((text.right - cell.right) * 10) / 10, gap: Math.round((next.left - text.right) * 10) / 10 };
    }));
  // Then every label fits its column and keeps the grid gap before the first button.
  expect(rows.map((row) => row.label)).toEqual(['Ratio', 'Orders', 'Gap', 'Precision']);
  for (const row of rows) {
    expect(row.overflow, row.label).toBeLessThanOrEqual(0);
    expect(row.gap, row.label).toBeGreaterThanOrEqual(4);
  }
});
