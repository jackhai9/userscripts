import { test, expect } from '../test.js';
import { POSITION_SETS, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';
import { installSimulatedVisibility, setSimulatedVisibility } from '../helpers/simulated-visibility.js';
import {
  DEPTH_LABEL_LEVELS,
  DEPTH_LABEL_SYMBOL,
  DEPTH_PROFILE_SELECTOR,
  emitDepthLabelUpdate,
  openDepthLabelScenario,
  readDepthDrawing,
} from '../helpers/depth-profile-fixture.js';

const PANEL = '#jh-binance-close-qty-multiplier-panel';
const INPUT = '#jh-binance-close-qty-multiplier-input';
const DEPTH_KEY = 'jh_binance_depth_profile_enabled_v1';

async function openReadyPanel(page, scenario = createCancelScenario()) {
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, scenario);
  await expect(page.locator('[data-orderbook-precision-value="0.01"]')).toBeEnabled();
  await pauseScenarioClock(page);
  return host;
}

async function expectNoFinancialActions(page) {
  expect((await readFixtureState(page)).events.filter(event => [
    'order-submitted', 'cancel-requested', 'row-cancel-requested',
  ].includes(event.type))).toEqual([]);
}

/** Track document-wide placement observers without replacing mutation delivery. */
async function observePlacementResources(page) {
  await page.evaluate(() => {
    const structural = new Set();
    const NativeMutationObserver = window.MutationObserver;
    window.MutationObserver = class extends NativeMutationObserver {
      observe(target, options) {
        super.observe(target, options);
        if (target === document.documentElement) structural.add(this);
      }
      disconnect() { super.disconnect(); structural.delete(this); }
    };
    window.__PLACEMENT_RESOURCES__ = () => ({ structural: structural.size });
  });
}

/** Whether the panel sits in the native trade header directly before the mode row. */
function panelIsInForm(page) {
  return page.evaluate(() => {
    const panel = document.querySelector('#jh-binance-close-qty-multiplier-panel');
    return panel?.parentElement?.matches('#trade-form .trade-header')
      && panel.nextElementSibling?.matches('.trade-mode-row');
  });
}

/** Takes the native trade tabs out of the page, then lets the five-second watchdog render. */
async function detachTradeTabs(page) {
  await page.evaluate(() => {
    const node = document.querySelector('#position-direction');
    window.__DETACHED_TRADE_ANCHOR__ = { node, parent: node.parentElement, next: node.nextSibling };
    node.remove();
  });
  await page.clock.runFor(5000);
}

async function publishDepthPreference(page, value) {
  await page.evaluate(({ key, value }) => {
    const oldValue = localStorage.getItem(key);
    localStorage.setItem(key, value);
    window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: value }));
  }, { key: DEPTH_KEY, value });
}

test('user sees the panel in the native form when it first mounts without waiting for the route watchdog', async ({ page }) => {
  // Given the native form finishes initialization but has not committed its page placement.
  await installScenarioClock(page);
  const scenario = createCancelScenario({ positions: POSITION_SETS.current, ui: { tradeMode: 'CLOSE' } });

  // When the generated installer observes the delayed native mount through its real startup lifecycle.
  const host = await openUserscriptScenario(page, scenario, {
    beforeOrderbook: `document.addEventListener('DOMContentLoaded', () => {
      const node = document.querySelector('#trade-form');
      window.__PENDING_NATIVE_FORM__ = { node, parent: node.parentElement, next: node.nextSibling };
      node.remove();
    }, { once: true });`,
    async afterNavigation() {
      await pauseScenarioClock(page);
      await page.clock.runFor(1000);
      await expect(page.locator(PANEL)).toBeHidden();

      // When native rendering commits the form without a synthetic resize or route event.
      await page.evaluate(() => {
        const { node, parent, next } = window.__PENDING_NATIVE_FORM__;
        parent.insertBefore(node, next);
        delete window.__PENDING_NATIVE_FORM__;
      });
      await page.clock.runFor(100);

      // Then the real installer shows one usable panel inside the form before the five-second watchdog.
      await expect(page.locator(PANEL)).toBeVisible();
      expect(await panelIsInForm(page)).toBe(true);
      await expect(page.locator(INPUT)).toHaveValue('1');
      await expectNoFinancialActions(page);
      await page.clock.resume();
    },
  });

  // Then the complete startup also finishes without an uncaught userscript error.
  expect(host.errors).toEqual([]);
});

test('user immediately regains an existing hidden panel when returning to the foreground', async ({ page }) => {
  // Given a background startup creates a hidden panel before the form and account widgets mount.
  await installScenarioClock(page);

  // When the real generated installer transitions from background startup to the foreground.
  const host = await openUserscriptScenario(page, createCancelScenario({
    positions: POSITION_SETS.current, ui: { tradeMode: 'CLOSE' },
  }), {
    beforeOrderbook: `window.__STARTUP_HIDDEN__ = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__STARTUP_HIDDEN__ });
      document.addEventListener('DOMContentLoaded', () => {
        const node = document.querySelector('#trade-form');
        window.__PENDING_NATIVE_FORM__ = { node, parent: node.parentElement, next: node.nextSibling };
        node.remove();
        document.querySelector('#account-widget').remove();
      }, { once: true });`,
    async afterNavigation() {
      await pauseScenarioClock(page);
      await page.clock.runFor(1000);
      await expect(page.locator(PANEL)).toBeHidden();

      // When the native form commits in the background and the user returns to the foreground.
      await page.evaluate(() => {
        const { node, parent, next } = window.__PENDING_NATIVE_FORM__;
        parent.insertBefore(node, next);
        delete window.__PENDING_NATIVE_FORM__;
        window.__STARTUP_HIDDEN__ = false;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.clock.runFor(100);

      // Then the existing panel is usable in the form without another five-second watchdog cycle.
      await expect(page.locator(PANEL)).toBeVisible();
      expect(await panelIsInForm(page)).toBe(true);
      await expectNoFinancialActions(page);
      await page.clock.resume();
    },
  });

  // Then the foreground lifecycle completes without an uncaught userscript error.
  expect(host.errors).toEqual([]);
});

test('user keeps the panel hidden until the native form restores its missing placement anchor', async ({ page }) => {
  // Given the rendered panel retains a user multiplier in the native form.
  const host = await openReadyPanel(page);
  await page.locator(INPUT).fill('4');
  await page.locator(INPUT).blur();
  const panel = await page.locator(PANEL).elementHandle();

  // When native reconciliation detaches the trade tabs and the watchdog renders.
  await detachTradeTabs(page);

  // Then the same panel is parked hidden outside the form.
  await expect(page.locator(PANEL)).toBeHidden();
  expect(await panel.evaluate(node => node.parentElement === document.body
    && node === document.querySelector('#jh-binance-close-qty-multiplier-panel'))).toBe(true);

  // When the same native tabs mount again.
  await page.evaluate(() => {
    const { node, parent, next } = window.__DETACHED_TRADE_ANCHOR__;
    parent.insertBefore(node, next);
    delete window.__DETACHED_TRADE_ANCHOR__;
  });
  await page.clock.runFor(100);

  // Then the one panel is back in the form with the user's setting.
  await expect(page.locator(PANEL)).toBeVisible();
  expect(await panelIsInForm(page)).toBe(true);
  await expect(page.locator(INPUT)).toHaveValue('4');
  expect(await panel.evaluate(node => node === document.querySelector('#jh-binance-close-qty-multiplier-panel'))).toBe(true);
  await panel.dispose();
  await expectNoFinancialActions(page);
  expect(host.errors).toEqual([]);
});

test('user sees the panel hide and return with its native form without placement work', async ({ page }) => {
  // Given the panel is placed in the native order form.
  const host = await openReadyPanel(page);
  await observePlacementResources(page);

  // When the native page hides its form column during a layout transition.
  await page.locator('#trade-form').evaluate(node => { node.style.display = 'none'; });
  await page.evaluate(() => {
    const records = [];
    const observer = new MutationObserver(batch => records.push(...batch));
    observer.observe(document.querySelector('#jh-binance-close-qty-multiplier-panel'),
      { subtree: true, childList: true, characterData: true, attributes: true });
    window.__HIDDEN_FORM_MUTATIONS__ = { observer, records };
  });
  await page.clock.runFor(200);

  // Then the panel is hidden with its form, and neither waits on the document nor rewrites itself.
  await expect(page.locator(PANEL)).toBeHidden();
  expect(await page.evaluate(() => window.__PLACEMENT_RESOURCES__())).toEqual({ structural: 0 });
  expect(await page.evaluate(() => {
    const { observer, records } = window.__HIDDEN_FORM_MUTATIONS__;
    records.push(...observer.takeRecords());
    observer.disconnect();
    delete window.__HIDDEN_FORM_MUTATIONS__;
    return records.map(record => ({ type: record.type, attribute: record.attributeName }));
  })).toEqual([]);

  // When the native form becomes visible again.
  await page.locator('#trade-form').evaluate(node => node.style.removeProperty('display'));

  // Then the panel is available in the form without a new render.
  await expect(page.locator(PANEL)).toBeVisible();
  expect(await panelIsInForm(page)).toBe(true);
  await expect(page.locator(INPUT)).toHaveValue('1');
  await expectNoFinancialActions(page);
  expect(host.errors).toEqual([]);
});

for (const transition of ['hidden', 'route exit', 'pagehide']) {
  test(`user releases pending placement observers on ${transition}`, async ({ page }) => {
    // Given the panel is waiting for native trade tabs that left the form.
    const host = await openReadyPanel(page, createCancelScenario({
      positions: POSITION_SETS.current, ui: { tradeMode: 'CLOSE' },
    }));
    await installSimulatedVisibility(page);
    await observePlacementResources(page);
    await detachTradeTabs(page);
    await expect(page.locator(PANEL)).toBeHidden();
    expect(await page.evaluate(() => window.__PLACEMENT_RESOURCES__())).toEqual({ structural: 1 });

    // When the page lifecycle no longer permits placement observation.
    if (transition === 'hidden') await setSimulatedVisibility(page, true);
    else if (transition === 'route exit') await page.evaluate(() => history.pushState({}, '', '/zh-CN/markets'));
    else await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));

    // Then the document observer disconnects before any later host publication.
    expect(await page.evaluate(() => window.__PLACEMENT_RESOURCES__())).toEqual({ structural: 0 });

    // When the inactive native form later regains its tabs.
    await page.evaluate(() => {
      const { node, parent, next } = window.__DETACHED_TRADE_ANCHOR__;
      parent.insertBefore(node, next);
    });
    await page.clock.runFor(100);

    // Then inactive observation stays released and never performs a financial action.
    expect(await page.evaluate(() => window.__PLACEMENT_RESOURCES__())).toEqual({ structural: 0 });
    await expectNoFinancialActions(page);
    expect(host.errors).toEqual([]);
  });
}

test('user keeps one panel in the form after the host moves it into another container', async ({ page }) => {
  // Given a ready panel in the native form.
  const host = await openReadyPanel(page);
  const panel = await page.locator(PANEL).elementHandle();

  // When the page reparents that panel into a temporary layout container.
  await page.evaluate(() => {
    const temporary = document.createElement('div');
    temporary.id = 'native-temporary-layout';
    document.body.append(temporary);
    temporary.append(document.querySelector('#jh-binance-close-qty-multiplier-panel'));
  });
  await page.clock.runFor(100);

  // Then the original panel returns to the form and the temporary container is empty.
  expect(await panel.evaluate(node => node === document.querySelector('#jh-binance-close-qty-multiplier-panel'))).toBe(true);
  expect(await panelIsInForm(page)).toBe(true);
  await expect(page.locator(PANEL)).toHaveCount(1);
  await expect(page.locator('#native-temporary-layout > *')).toHaveCount(0);
  await panel.dispose();
  await expectNoFinancialActions(page);
  expect(host.errors).toEqual([]);
});

test('user keeps the same panel and multiplier when React replaces the whole order form', async ({ page }) => {
  // Given the panel in the form holds a multiplier the user is still editing.
  const host = await openReadyPanel(page);
  await page.locator(INPUT).fill('6');
  const panel = await page.locator(PANEL).elementHandle();

  // When React unmounts the form, taking the panel with it, and mounts a fresh copy.
  await page.evaluate(() => {
    const form = document.querySelector('#trade-form');
    const next = form.cloneNode(true);
    next.querySelector('#jh-binance-close-qty-multiplier-panel').remove();
    form.replaceWith(next);
  });
  await page.clock.runFor(100);

  // Then the same panel element is back in the new form with the typed multiplier.
  expect(await panel.evaluate(node => node === document.querySelector('#jh-binance-close-qty-multiplier-panel'))).toBe(true);
  expect(await panelIsInForm(page)).toBe(true);
  await expect(page.locator(PANEL)).toHaveCount(1);
  await expect(page.locator(INPUT)).toHaveValue('6');
  await panel.dispose();
  await expectNoFinancialActions(page);
  expect(host.errors).toEqual([]);
});

test('user sees the whole order form in the FlexLayout sidebar and the panel scroll with the page', async ({ page }) => {
  // Given Binance's FlexLayout page, whose sidebar box caps the order form below its content and scrolls it.
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, createCancelScenario(), {
    beforeOrderbook: `document.addEventListener('DOMContentLoaded', () => {
      const form = document.querySelector('#trade-form');
      const layout = document.createElement('div');
      layout.className = 'flexlayout__layout';
      const box = document.createElement('div');
      box.id = 'fixture-form-box';
      box.style.cssText = 'height:420px;max-height:420px';
      box.innerHTML = '<div style="grid-area: orderform; height:100%"><div id="fixture-form-scroller" style="height:100%;overflow-y:auto"></div></div>';
      form.before(layout, box);
      box.querySelector('#fixture-form-scroller').append(form);
      document.body.style.minHeight = '3000px';
    }, { once: true });`,
  });
  await expect(page.locator('[data-orderbook-precision-value="0.01"]')).toBeEnabled();
  await pauseScenarioClock(page);

  // When the panel is placed in the form.
  await expect(page.locator(PANEL)).toBeVisible();

  // Then the box fits the form with the panel, so nothing scrolls inside it.
  await expect(page.locator('#fixture-form-box')).toHaveAttribute('data-jh-order-form-fit', '');
  const box = await page.locator('#fixture-form-scroller').evaluate(node => ({
    scrollHeight: node.scrollHeight, clientHeight: node.clientHeight,
    boxHeight: node.closest('#fixture-form-box').getBoundingClientRect().height,
  }));
  expect(box.scrollHeight).toBe(box.clientHeight);
  expect(box.boxHeight).toBeGreaterThan(420);

  // When the user scrolls the page.
  const offsets = await page.evaluate(() => {
    const top = selector => document.querySelector(selector).getBoundingClientRect().top;
    const before = { panel: top('#jh-binance-close-qty-multiplier-panel'), form: top('#trade-form') };
    window.scrollBy(0, 300);
    return { before, after: { panel: top('#jh-binance-close-qty-multiplier-panel'), form: top('#trade-form') }, scrolled: window.scrollY };
  });

  // Then the panel moves up with the form by the scrolled distance.
  expect(offsets.scrolled).toBe(300);
  expect(offsets.after.panel).toBe(offsets.before.panel - 300);
  expect(offsets.after.form).toBe(offsets.before.form - 300);
  await expectNoFinancialActions(page);
  expect(host.errors).toEqual([]);
});

test('user page leaves the grid layout order form untouched', async ({ page }) => {
  // Given the grid page, which has no FlexLayout.
  const host = await openReadyPanel(page);

  // When the panel is placed in the form.
  await expect(page.locator(PANEL)).toBeVisible();

  // Then no element is fitted and the alert stays hidden.
  await expect(page.locator('[data-jh-order-form-fit]')).toHaveCount(0);
  await expect(page.locator('#jh-binance-dependency-alert')).toBeHidden();
  expect(host.errors).toEqual([]);
});

test('user synchronizes depth visibility from another browser context without opening another depth stream', async ({ page }) => {
  // Given a real native depth snapshot is rendered through the complete userscript entrypoint.
  const host = await openDepthLabelScenario(page);
  const root = page.locator(DEPTH_PROFILE_SELECTOR);
  const expectedLabels = ['1.3 · 620K', '1.8 · 3.8M', '2 · 2.4M'];
  await expect.poll(async () => (await readDepthDrawing(page)).texts.map(({ text }) => text).sort())
    .toEqual(expectedLabels);

  // When another browser context disables the depth profile through its shared preference.
  await publishDepthPreference(page, '0');

  // Then the canvas is collapsed without disconnecting or replacing the page-owned stream.
  await expect(root).toHaveAttribute('data-expanded', 'false');
  await expect(root.locator('canvas')).toBeHidden();
  await expect.poll(async () => (await readDepthDrawing(page)).texts).toEqual([]);
  expect(await page.evaluate(() => window.__DEPTH_LABEL_FIXTURE__.socketCount)).toBe(1);

  // When that browser context enables the preference again.
  await publishDepthPreference(page, '1');

  // Then the cached native snapshot is rendered again without a second snapshot or stream.
  await expect(root).toHaveAttribute('data-expanded', 'true');
  await expect.poll(async () => (await readDepthDrawing(page)).texts.map(({ text }) => text).sort())
    .toEqual(expectedLabels);
  expect(host.snapshotRequests).toHaveLength(1);
  expect(await page.evaluate(() => window.__DEPTH_LABEL_FIXTURE__.socketCount)).toBe(1);
  await expectNoFinancialActions(page);
  expect(host.errors).toEqual([]);
});

test('user sees invalid native depth clear the canvas and recovers only from valid native data', async ({ page }) => {
  // Given the depth profile is showing current native quantities.
  const host = await openDepthLabelScenario(page);
  const root = page.locator(DEPTH_PROFILE_SELECTOR);
  await expect.poll(async () => (await readDepthDrawing(page)).texts.length).toBeGreaterThan(0);

  // When the native stream publishes an invalid negative quantity.
  await emitDepthLabelUpdate(page, { asks: [['1.8', '-1']], bids: [] });

  // Then the native failure is visible and no stale or negative quantity remains painted.
  await expect(root.locator('.jh-depth-profile-status')).toHaveText('深度数据不可用');
  await expect(root.locator('.jh-depth-profile-status')).toHaveAttribute('title', /Invalid depth profile .* quantity/);
  await expect.poll(async () => (await readDepthDrawing(page)).texts).toEqual([]);
  expect(await root.locator('canvas').evaluate(canvas => (
    canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.every(value => value === 0)
  ))).toBe(true);

  // When the user disables and enables the view before the native stream recovers.
  await publishDepthPreference(page, '0');
  await expect(root).toHaveAttribute('data-expanded', 'false');
  await publishDepthPreference(page, '1');
  await expect(root).toHaveAttribute('data-expanded', 'true');

  // Then enabling alone cannot replace the native error with invented depth.
  await expect(root.locator('.jh-depth-profile-status')).toHaveText('深度数据不可用');
  await expect.poll(async () => (await readDepthDrawing(page)).texts).toEqual([]);

  // When the next valid native update follows the rejected sequence number.
  await emitDepthLabelUpdate(page, { asks: DEPTH_LABEL_LEVELS.asks, bids: [] });

  // Then the missing accepted sequence requires a fresh native snapshot instead of invented continuity.
  await expect(root.locator('.jh-depth-profile-status')).toHaveText('重新同步深度');
  await expect(root.locator('.jh-depth-profile-status')).toHaveAttribute('title',
    '重新同步深度: Depth update sequence gap: expected pu 102, received 103');
  await expect.poll(async () => (await readDepthDrawing(page)).texts).toEqual([]);
  expect(host.snapshotRequests).toHaveLength(1);

  // When the native page fetches a fresh snapshot with an overlapping stream update.
  const recoveryRequests = [];
  await page.route('https://www.binance.com/fapi/v1/rpiDepth**', async route => {
    const url = new URL(route.request().url());
    recoveryRequests.push({ symbol: url.searchParams.get('symbol'), limit: url.searchParams.get('limit') });
    await route.fulfill({ json: { lastUpdateId: 105, ...DEPTH_LABEL_LEVELS } });
  });
  await page.evaluate(async symbol => {
    const state = window.__DEPTH_LABEL_FIXTURE__;
    const snapshot = fetch(`/fapi/v1/rpiDepth?${new URLSearchParams({ symbol, limit: '1000' })}`);
    state.updateId = 105;
    state.socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({
      stream: `${symbol.toLowerCase()}@rpiDepth@500ms`,
      data: { e: 'depthUpdate', s: symbol, st: 1, U: 105, u: 105, pu: 104, b: [], a: [] },
    }) }));
    await (await snapshot).json();
  }, DEPTH_LABEL_SYMBOL);

  // Then only validated depth returns through the original stream and the error text is cleared.
  await expect(root.locator('.jh-depth-profile-status')).toHaveText('');
  await expect.poll(async () => (await readDepthDrawing(page)).texts.map(({ text }) => text).sort())
    .toEqual(['1.3 · 620K', '1.8 · 3.8M', '2 · 2.4M']);
  expect(host.snapshotRequests).toHaveLength(1);
  expect(recoveryRequests).toEqual([{ symbol: DEPTH_LABEL_SYMBOL, limit: '1000' }]);
  expect(await page.evaluate(() => window.__DEPTH_LABEL_FIXTURE__.socketCount)).toBe(1);
  await expectNoFinancialActions(page);
  expect(host.errors).toEqual([]);
});
