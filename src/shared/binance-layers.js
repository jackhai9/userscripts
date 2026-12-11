/**
 * Stacking levels for every userscript surface on Binance pages.
 *
 * Measured on a live futures page on 2026-12-05: the trading layout stays below 1000, native popper
 * menus use 1100, the native modal mask (`.bn-mask.bn-modal`, which dims the page) uses 1200, and
 * notifications use 1300. Script surfaces sit between the layout and the menus, so native menus
 * open over them and a native modal dims them together with the page. Values above 1000 keep the
 * previous relative order between the script surfaces when they overlap.
 */
export const BINANCE_SCRIPT_LAYERS = Object.freeze({
  orderbookPanel: 1000,
  status: 1001,
  strategy29Summary: 1002,
  strategy27Panel: 1003,
  cmcPanel: 1004,
  tradingPanel: 1005,
  headerToolbarMenu: 1006,
});
