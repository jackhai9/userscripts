import { test, expect } from '../test.js';
import { createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario } from '../helpers/userscript-page.js';
import { advanceClockUntil, installScenarioClock } from '../helpers/scenario-clock.js';

/** The route watchdog checks every 5 s; the signed-out render must last 20 s before the one reload. */
const BEYOND_GRACE_MS = 30_000;

async function openPage(page, { signedOut, session = true }) {
  await installScenarioClock(page);
  return openUserscriptScenario(page, createCancelScenario({ ui: { signedOut } }), { session });
}

function scriptLoaded(page) {
  return page.waitForFunction(() => Boolean(window.__TM_CLOSE_LONG_DEBUG__));
}

test('user sees a page rendered signed out with a live session reload once by itself, and not again', async ({ page }) => {
  // Given a page rendered signed out while the session cookie is present.
  const { documentLoads, errors } = await openPage(page, { signedOut: true });

  // When 15 s pass, the page is still waiting out its grace period.
  await page.clock.runFor(15_000);
  expect(documentLoads()).toBe(1);

  // When the signed-out render outlasts the grace period.
  await advanceClockUntil(page, async () => documentLoads() === 2, 'the page reloads once', { timeout: 20_000 });
  await scriptLoaded(page);

  // Then the reloaded page, still signed out, does not reload again.
  await page.clock.runFor(60_000);
  expect(documentLoads()).toBe(2);
  expect(await page.evaluate(() => sessionStorage.getItem('jh-signed-out-reload-at'))).toMatch(/^\d+$/);
  expect(errors).toEqual([]);
});

test('user sees a signed-out page without a session cookie stay as it is', async ({ page }) => {
  // Given a page rendered signed out with no session cookie, as after a real logout.
  const { documentLoads, errors } = await openPage(page, { signedOut: true, session: false });

  // When well over the grace period passes.
  await page.clock.runFor(60_000);

  // Then the page is not reloaded.
  expect(documentLoads()).toBe(1);
  expect(errors).toEqual([]);
});

test('user sees a page that renders signed in within the grace period stay as it is', async ({ page }) => {
  // Given a page rendered signed out while the session cookie is present.
  const { documentLoads, errors } = await openPage(page, { signedOut: true });

  // When Binance re-renders it signed in after 10 s and time passes well beyond the grace period.
  await page.clock.runFor(10_000);
  await page.evaluate(() => window.__BINANCE_FIXTURE__.signIn());
  await page.clock.runFor(BEYOND_GRACE_MS + 30_000);

  // Then the page is not reloaded.
  expect(documentLoads()).toBe(1);
  expect(errors).toEqual([]);
});

test('user sees a signed-in page never reload by itself', async ({ page }) => {
  // Given an ordinary signed-in page.
  const { documentLoads, errors } = await openPage(page, { signedOut: false });

  // When a minute passes.
  await page.clock.runFor(60_000);

  // Then the page is not reloaded.
  expect(documentLoads()).toBe(1);
  expect(errors).toEqual([]);
});
