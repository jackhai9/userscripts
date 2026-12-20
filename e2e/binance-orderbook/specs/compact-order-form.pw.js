import { test, expect } from '../test.js';
import { createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario } from '../helpers/userscript-page.js';

const PANEL = '#jh-binance-close-qty-multiplier-panel';
const TAKER_OPTIONS = '#jh-binance-ladder-taker-options > button';
/** The Intel Mac's grid page gave the trade header 247px of content (2026-12-20); the fixture form adds 12px padding and 1px borders. */
const INTEL_FORM_WIDTH = 247 + 24 + 2;

function postOnlyScenario() {
  return createCancelScenario({
    ui: { openableQuantity: '10' },
    host: { orderTypeMenu: true, menuOrderType: 'POST_ONLY' },
  });
}

async function openReadyPanel(page, scenario) {
  const { errors } = await openUserscriptScenario(page, scenario);
  await expect(page.locator(TAKER_OPTIONS)).toHaveCount(4);
  return errors;
}

/** What the user can see of the tab row, the ladder title and the formula row. */
function readOrderFormFit(page) {
  return page.evaluate((panelSelector) => {
    const list = document.querySelector('.order-type-tabs [role="tablist"]');
    const listBox = list.getBoundingClientRect();
    const title = document.getElementById('jh-binance-ladder-title').getBoundingClientRect();
    const firstOption = document.querySelector('#jh-binance-ladder-taker-options > button').getBoundingClientRect();
    return {
      tabsOutOfView: Array.from(list.children)
        .filter((tab) => {
          const box = tab.getBoundingClientRect();
          return box.left < listBox.left - 0.5 || box.right > listBox.right + 0.5;
        })
        .map(tab => tab.textContent.trim() || tab.dataset.tabKey),
      titleCovered: firstOption.left < title.right - 0.5,
      cutFormulaText: Array.from(document.querySelectorAll('[data-multiplier-calculation] > span'))
        .filter(span => getComputedStyle(span).display !== 'none' && span.scrollWidth > span.clientWidth)
        .map(span => span.textContent),
      tabGap: getComputedStyle(list).columnGap,
      panelPadding: getComputedStyle(document.querySelector(panelSelector)).paddingLeft,
    };
  }, PANEL);
}

test('user on a narrow order form sees all four order types, the whole ladder title and the whole formula', async ({ page }) => {
  // Given the order form is as narrow as on the Intel Mac's grid page, with Post Only selected.
  const errors = await openReadyPanel(page, postOnlyScenario());

  // When the form takes that width.
  await page.addStyleTag({ content: `#trade-form { width: ${INTEL_FORM_WIDTH}px; }` });

  // Then no tab is scrolled out of view, the taker options leave the title readable, and no formula text is cut.
  await expect.poll(() => readOrderFormFit(page)).toEqual({
    tabsOutOfView: [],
    titleCovered: false,
    cutFormulaText: [],
    tabGap: '6px',
    panelPadding: '6px',
  });
  expect(errors).toEqual([]);
});

test('user on a wide order form keeps Binance\'s tab spacing and the panel\'s full padding', async ({ page }) => {
  // Given the default order form, wider than the compact threshold, with Post Only selected.
  const scenario = postOnlyScenario();

  // When the page loads with the userscript.
  const errors = await openReadyPanel(page, scenario);

  // Then nothing is compacted and everything still fits.
  await expect.poll(() => readOrderFormFit(page)).toEqual({
    tabsOutOfView: [],
    titleCovered: false,
    cutFormulaText: [],
    tabGap: '16px',
    panelPadding: '10px',
  });
  expect(errors).toEqual([]);
});
