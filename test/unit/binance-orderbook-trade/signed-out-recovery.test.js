import test from 'node:test';
import assert from 'node:assert/strict';

import {
  decideSignedOutRecovery,
  parseSignedOutReloadRecord,
} from '../../../src/binance-orderbook-trade/core/signed-out-recovery.js';

const GRACE = 20_000;

test('user keeps waiting while the signed-out render is younger than the grace period', () => {
  // Given a signed-out render first seen at 1000 ms and no earlier automatic reload.
  const since = 1_000;

  // When the page checks at 20999 ms and when it has not seen one at all.
  const young = decideSignedOutRecovery({ now: 20_999, signedOutSince: since, graceMs: GRACE, reloadedAt: null });
  const unseen = decideSignedOutRecovery({ now: 99_000, signedOutSince: null, graceMs: GRACE, reloadedAt: null });

  // Then nothing happens yet.
  assert.equal(young, 'wait');
  assert.equal(unseen, 'wait');
});

test('user gets one reload once the signed-out render reaches the grace period', () => {
  // Given a signed-out render first seen at 1000 ms.
  const since = 1_000;

  // When the page checks at exactly 21000 ms, with and without an earlier automatic reload in this episode.
  const first = decideSignedOutRecovery({ now: 21_000, signedOutSince: since, graceMs: GRACE, reloadedAt: null });
  const again = decideSignedOutRecovery({ now: 21_000, signedOutSince: since, graceMs: GRACE, reloadedAt: 1_797_000_000_000 });

  // Then it reloads the first time and gives up the second.
  assert.equal(first, 'reload');
  assert.equal(again, 'exhausted');
});

test('user gets the stored reload time back, and an invalid record is refused', () => {
  // Given the stored value of an earlier reload, no value, and corrupted values.
  const record = '1797000000000';

  // When each is read.
  const stored = parseSignedOutReloadRecord(record);
  const missing = parseSignedOutReloadRecord(null);

  // Then a valid time comes back, a missing one is null, and anything else throws.
  assert.equal(stored, 1_797_000_000_000);
  assert.equal(missing, null);
  for (const raw of ['', 'abc', '0', '-5', '1.5', ' 17', '1e12']) {
    assert.throws(() => parseSignedOutReloadRecord(raw), /未登录自动刷新记录无效/, raw);
  }
});
