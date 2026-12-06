import { expect } from '@playwright/test';

const SCENARIO_EPOCH = new Date('2026-09-12T12:00:00Z');

/** Install before navigation so every application timer belongs to this clock. */
export async function installScenarioClock(page) {
  await page.clock.install({ time: SCENARIO_EPOCH });
}

/**
 * Call only at controlled lifecycle gates; performance tests retain native time.
 * Clock has no atomic pause-now API. Fix Date before the pause command, then
 * restore elapsed monotonic time once timers are stopped. During the handshake,
 * Date can briefly move back to the sampled value while timers still advance.
 */
export async function pauseScenarioClock(page) {
  const sampled = await page.evaluate(() => ({ time: Date.now(), ticks: performance.now() }));
  await page.clock.setFixedTime(sampled.time);
  await page.clock.pauseAt(sampled.time);
  const pausedTicks = await page.evaluate(() => performance.now());
  await page.clock.setSystemTime(sampled.time + pausedTicks - sampled.ticks);
}

/**
 * Advance the page clock until `ready` holds, for waits that only require the state to be reached.
 * Browser locks and fetch delivery run outside that clock, and virtual time keeps moving while the
 * page waits on them, so a fixed virtual budget runs out on a slow host. Bound the wait in real time
 * and let real-time work settle between virtual steps instead. Keep a virtual-time bound where the
 * elapsed virtual time is itself the contract under test.
 */
export async function advanceClockUntil(page, ready, message, { step = 250, timeout = 10_000 } = {}) {
  await expect.poll(async () => {
    if (await ready()) return true;
    await page.clock.runFor(step);
    return false;
  }, { message, timeout, intervals: [16] }).toBe(true);
}
