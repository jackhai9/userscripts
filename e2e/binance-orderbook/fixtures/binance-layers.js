/**
 * Native Binance stacking measured on a live USD-M futures page on 2026-12-05: popper menus are
 * fixed containers at 1100, an open dialog's `.bn-trans.data-show.bn-mask.bn-modal` mask is fixed
 * over the viewport at 1200 with `rgba(0, 0, 0, 0.3)`, and `.bn-layer-notifies` sits at 1300.
 */
export const BINANCE_NATIVE_LAYERS = Object.freeze({
  popperMenu: 1100,
  modalMask: 1200,
  notifications: 1300,
});

/** Opens a mask with the native modal classes, layer and dimming, as Binance does for a dialog. */
export async function showNativeModalMask(page) {
  await page.evaluate((zIndex) => {
    const mask = document.createElement('div');
    mask.className = 'bn-trans data-show bn-mask bn-modal';
    mask.dataset.fixtureNativeMask = 'true';
    mask.style.cssText = `position:fixed;inset:0;z-index:${zIndex};background:rgba(0, 0, 0, 0.3)`;
    document.body.append(mask);
  }, BINANCE_NATIVE_LAYERS.modalMask);
}

/** Returns, for each selector, what the user hits at the center of that script surface. */
export async function hitTargetsAtSurfaceCenters(page, selectors) {
  return page.evaluate((list) => Object.fromEntries(list.map((selector) => {
    const surface = document.querySelector(selector);
    if (!surface) throw new Error(`Missing script surface ${selector}`);
    const rect = surface.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(rect.height / 2, 12));
    if (surface.contains(hit)) return [selector, 'script-surface'];
    if (hit?.dataset.fixtureNativeMask === 'true') return [selector, 'native-mask'];
    return [selector, `other:${hit?.tagName}`];
  })), selectors);
}
