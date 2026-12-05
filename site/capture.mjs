/**
 * Captures product imagery for the showcase site from the generated userscripts running in the
 * offline browser fixtures (example data only; no Binance connection).
 *
 * Usage: node site/capture.mjs  (writes site/src/assets/shots/*.png)
 */
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createCancelScenario } from '../e2e/binance-orderbook/scenarios/cancel-current-symbol.js';
import { openUserscriptScenario } from '../e2e/binance-orderbook/helpers/userscript-page.js';
import { switchBinanceTheme } from '../e2e/binance-orderbook/fixtures/binance-theme.js';

const OUT = new URL('./src/assets/shots/', import.meta.url);
const PANEL = '#jh-binance-close-qty-multiplier-panel';

async function settle(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function captureOrderbook(browser) {
  for (const locale of ['zh-CN', 'en']) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await openUserscriptScenario(page, createCancelScenario({ ui: { tradeMode: 'OPEN' } }));
    await page.locator(`${PANEL} [data-orderbook-precision-value="0.01"]`).waitFor({ state: 'visible' });
    if (locale === 'en') {
      await page.evaluate(() => history.pushState({}, '', location.pathname.replace('/zh-CN/', '/en/')));
      await page.locator(PANEL).getByText('Single order', { exact: false }).first().waitFor();
    }
    for (const theme of ['light', 'dark']) {
      await switchBinanceTheme(page, theme);
      // The multiplier input animates its border colour; capture after it settles.
      await page.waitForFunction(() => getComputedStyle(document.getElementById('jh-binance-close-qty-multiplier-input')).borderTopColor
        === getComputedStyle(document.body).getPropertyValue('--color-InputLine').trim().replace(/^#(..)(..)(..)$/, (_, r, g, b) => `rgb(${parseInt(r, 16)}, ${parseInt(g, 16)}, ${parseInt(b, 16)})`));
      await settle(page);
      await page.locator(PANEL).screenshot({ path: new URL(`orderbook-${locale}-${theme}.png`, OUT).pathname, animations: 'disabled' });
    }
    await context.close();
  }
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  await captureOrderbook(browser);
} finally {
  await browser.close();
}
console.log('captured', OUT.pathname);
