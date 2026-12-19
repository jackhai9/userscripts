import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  md5Hex,
  readBinanceCsrfToken,
  readBinanceSessionCookie,
} from '../../../src/binance-orderbook-trade/core/binance-csrf-token.js';

test('user requests are signed with digests matching the RFC 1321 MD5 test suite', () => {
  // Given the RFC 1321 appendix A.5 inputs, which cross the 56-byte and 64-byte padding boundaries
  const vectors = {
    '': 'd41d8cd98f00b204e9800998ecf8427e',
    a: '0cc175b9c0f1b6a831c399e269772661',
    abc: '900150983cd24fb0d6963f7d28e17f72',
    'message digest': 'f96b697d7cb7938d525a2f31aaf161d0',
    abcdefghijklmnopqrstuvwxyz: 'c3fcd3d76192e4007dfb496cca67e13b',
    ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789: 'd174ab98d277d9f5a5611c2c9f419d9f',
    '12345678901234567890123456789012345678901234567890123456789012345678901234567890': '57edf4a22be3c955ac49da2e2107b67a',
  };

  // When each input is digested
  const digests = Object.fromEntries(Object.keys(vectors).map(input => [input, md5Hex(input)]));

  // Then every digest equals the published value
  assert.deepEqual(digests, vectors);
});

test('user requests are signed with digests matching Node crypto for every padding length and non-ASCII text', () => {
  // Given inputs of 0-130 ASCII bytes and a multi-byte UTF-8 string
  const inputs = [...Array.from({ length: 131 }, (_, length) => 'x'.repeat(length)), '币安会话-ü'];

  // When each input is digested by the script and by Node crypto
  const mismatches = inputs.filter(input => md5Hex(input) !== createHash('md5').update(input, 'utf8').digest('hex'));

  // Then none differ
  assert.deepEqual(mismatches, []);
});

test('user session is read from the cr00 cookie among other cookies', () => {
  // Given cookie strings where cr00 is first, last, has a look-alike name, or is absent
  const cookies = [
    'cr00=first-session; bnc-uuid=u1',
    'lang=zh-cn; xcr00=decoy; cr00=last=part',
    'bnc-uuid=u1; lang=en',
  ];

  // When the session cookie is read from each
  const sessions = cookies.map(readBinanceSessionCookie);

  // Then only the exact cr00 value is returned, including an '=' inside it
  assert.deepEqual(sessions, ['first-session', 'last=part', null]);
});

test('user with two cr00 cookies is refused instead of signed for either session', () => {
  // Given a parent-domain and a host cr00 cookie with different sessions
  const cookies = 'cr00=parent-session; lang=en; cr00=host-session';

  // When the session cookie is read
  const read = () => readBinanceSessionCookie(cookies);

  // Then the ambiguity fails by name instead of choosing either session
  assert.throws(read, { message: '币安会话 cookie cr00 出现 2 个，无法确定当前会话' });
});

test('user gets a csrftoken for the current session and a named failure when signed out', () => {
  // Given a page with a session cookie and a page without one
  const signedIn = 'lang=en; cr00=session-a';
  const signedOut = 'lang=en';

  // When the csrftoken is derived for each
  const token = readBinanceCsrfToken(signedIn);

  // Then the signed-in page gets the MD5 of its session and the signed-out page fails by name
  assert.equal(token, createHash('md5').update('session-a').digest('hex'));
  assert.throws(() => readBinanceCsrfToken(signedOut), { message: '币安未登录：缺少 cr00 cookie' });
});
