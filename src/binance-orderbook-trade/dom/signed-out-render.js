/**
 * After a slow load Binance can render a futures page signed out although its session is valid: on 2026-12-20
 * its own auth check answered 200 only after 37 s and the page never re-rendered (NVDAUSDT; also XPINUSDT on
 * 2026-12-19). Such a page has no Open/Close mode tabs (`#position-direction`) and shows sign-in links whose
 * whole text is the sign-in label. A signed-in hedge-mode page always has the mode tabs; a one-way-mode page
 * lacks them but shows no sign-in link.
 */

const MODE_TABS_ID = 'position-direction';

/** A page showing the Open/Close mode tabs is rendered signed in. */
export function isSignedInRender(root) {
  return root.getElementById(MODE_TABS_ID) !== null;
}

/**
 * @param {Document} root
 * @param {{ signInLabels: readonly string[], isVisible: (element: Element) => boolean, exclude: Element | null }} options
 *   `exclude` is the script's own panel, whose text never counts as Binance's.
 */
export function isSignedOutRender(root, { signInLabels, isVisible, exclude }) {
  if (isSignedInRender(root)) return false;
  return Array.from(root.querySelectorAll('a, button')).some((element) => (
    signInLabels.includes(element.textContent.trim())
    && !exclude?.contains(element)
    && isVisible(element)
  ));
}
