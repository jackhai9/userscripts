import { createHash } from 'node:crypto';

/**
 * The fixture's Binance web session. Binance signs private requests with `csrftoken` = hex MD5 of the
 * `cr00` cookie (observed 2026-12-19) and answers a stale or missing token with 401. The fixture derives
 * the token with Node's own MD5 so the userscript's implementation is checked independently.
 */
export const FIXTURE_SESSION = 'fixture-session';

export function csrfTokenFor(session) {
  return createHash('md5').update(session).digest('hex');
}

export const FIXTURE_CSRF_TOKEN = csrfTokenFor(FIXTURE_SESSION);

/** The cookie a Playwright context needs for the page to hold `session`. */
export function sessionCookie(session) {
  return { name: 'cr00', value: session, domain: '.binance.com', path: '/', secure: true };
}

/**
 * Whether request headers carry a token for the session in their `cookie` header, as Binance checks.
 * @param {Record<string, string>} headers Playwright `allHeaders()`, which include `cookie`.
 */
export function isSignedForCurrentSession(headers) {
  const session = (headers.cookie ?? '').split(';').map(pair => pair.trim()).find(pair => pair.startsWith('cr00='));
  return session !== undefined && headers.csrftoken === csrfTokenFor(session.slice('cr00='.length));
}
