/**
 * Stacking levels for every userscript surface on Binance pages.
 *
 * Measured on live futures pages: the visible trading layout stays at or below 100 (the fixed bottom
 * status bar and the layout tab stamps, 2026-12-13); the settings drawer opened from the header
 * (`.bn-mask.bn-drawer`, "交易偏好" / "界面设置") is a fixed mask at 1000 (2026-12-13); native popper
 * menus use 1100, the native modal mask (`.bn-mask.bn-modal`, which dims the page) uses 1200, and
 * notifications use 1300 (2026-12-05). Script surfaces sit between the layout and the drawer, so a
 * native drawer, menu or modal covers them. The values keep the previous relative order between the
 * script surfaces when they overlap.
 */
export const BINANCE_SCRIPT_LAYERS = Object.freeze({
  orderbookPanel: 900,
  status: 901,
  strategy29Summary: 902,
  strategy27Panel: 903,
  cmcPanel: 904,
  tradingPanel: 905,
  headerToolbarMenu: 906,
});
