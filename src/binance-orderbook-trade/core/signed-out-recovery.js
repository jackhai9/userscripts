/**
 * A tab that keeps a signed-out render of a futures page while its session cookie is present reloads once.
 * The record of that reload lives in the tab's sessionStorage, so it survives the reload, and is removed only
 * when the page renders signed in again: a second signed-out load in the same episode stays as it is instead
 * of reloading again, which is also all that happens on a real logout that left the cookie in place.
 */
export const SIGNED_OUT_RELOAD_STORAGE_KEY = 'jh-signed-out-reload-at';

/**
 * @param {string | null} raw The stored value: the reload's epoch milliseconds.
 * @returns {number | null}
 */
export function parseSignedOutReloadRecord(raw) {
  if (raw === null) return null;
  const reloadedAt = Number(raw);
  if (!Number.isSafeInteger(reloadedAt) || reloadedAt <= 0 || String(reloadedAt) !== raw) {
    throw new Error(`未登录自动刷新记录无效：${raw}`);
  }
  return reloadedAt;
}

/**
 * @param {{ now: number, signedOutSince: number | null, graceMs: number, reloadedAt: number | null }} state
 *   `now` and `signedOutSince` share one monotonic clock.
 * @returns {'wait' | 'reload' | 'exhausted'}
 */
export function decideSignedOutRecovery({ now, signedOutSince, graceMs, reloadedAt }) {
  if (signedOutSince === null || now - signedOutSince < graceMs) return 'wait';
  return reloadedAt === null ? 'reload' : 'exhausted';
}
