const ACCOUNT_LOCK = 'userscripts:usdt-account-operation:v1';

/**
 * Web Locks grants the callback in a later task over browser IPC, so a click and the work it starts
 * are separated by real time the page can spend switching contracts. Hold the next account-lock grant
 * at the start of its callback to give that window a controlled length.
 */
export async function holdNextAccountLockGrant(page) {
  await page.evaluate((lockName) => {
    const request = navigator.locks.request.bind(navigator.locks);
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const grant = { armed: true, granted: false, release };
    window.__HELD_ACCOUNT_LOCK_GRANT__ = grant;
    navigator.locks.request = (name, options, callback) => {
      if (name !== lockName || !grant.armed) return request(name, options, callback);
      grant.armed = false;
      return request(name, options, async (lock) => {
        grant.granted = true;
        await gate;
        return callback(lock);
      });
    };
  }, ACCOUNT_LOCK);
  return {
    granted: () => page.evaluate(() => window.__HELD_ACCOUNT_LOCK_GRANT__.granted),
    release: () => page.evaluate(() => window.__HELD_ACCOUNT_LOCK_GRANT__.release()),
  };
}
