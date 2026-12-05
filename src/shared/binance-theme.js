/**
 * Theme colors for every userscript surface on Binance pages.
 *
 * Binance publishes its active theme as `--color-*` custom properties on `<body>` (inline style and
 * the `webstudio-universal-uikit-colors` stylesheet) and rewrites them when the user switches
 * between light and dark. Every userscript surface is a `<body>` descendant, so these references
 * follow the theme, and any later Binance palette change, without observing it. Binance keeps
 * `color-scheme: normal` in both themes, so `light-dark()` and `prefers-color-scheme` follow the
 * operating system, not the Binance theme.
 *
 * Every value derives from Binance tokens; no literal color is chosen here. References carry no
 * fallback: a renamed token leaves the color visibly unset instead of silently showing one theme.
 * `test/unit/binance-theme-tokens.test.js` checks every token name used under `src/` against the
 * live light and dark token sets.
 */
export const BINANCE_THEME = Object.freeze({
  surface: 'var(--color-BasicBg)',
  raised: 'var(--color-Vessel)',
  text: 'var(--color-PrimaryText)',
  textMuted: 'var(--color-SecondaryText)',
  textSubtle: 'var(--color-TertiaryText)',
  line: 'var(--color-Line)',
  controlLine: 'var(--color-InputLine)',
  control: 'var(--color-SecondaryBtn)',
  rowHighlight: 'var(--color-WidgetSecondaryBg)',
  disabledSurface: 'var(--color-Input)',
  disabledText: 'var(--color-DisableText)',
  buy: 'var(--color-Buy)',
  sell: 'var(--color-Sell)',
  yellow: 'var(--color-PrimaryYellow)',
  link: 'var(--color-TextLink)',
  /** Primary yellow is too light for text on white; mixing toward the theme text keeps it readable in both themes. */
  warningText: 'color-mix(in srgb, var(--color-PrimaryYellow) 70%, var(--color-PrimaryText))',
  warningSurface: 'color-mix(in srgb, var(--color-PrimaryYellow) 15%, var(--color-BasicBg))',
  /** Binance's modal mask, also the base for panel shadows. */
  mask: 'var(--color-Mask)',
  shadow: 'color-mix(in srgb, var(--color-Mask) 25%, transparent)',
  /** Panels floating over the chart keep a slight translucency against either theme's chart. */
  overlaySurface: 'color-mix(in srgb, var(--color-BasicBg) 95%, transparent)',
});

/** Canvas drawing cannot use `var()`; resolve the current token value from the drawing element at draw time. */
export function readBinanceThemeColor(element, token) {
  const value = element.ownerDocument.defaultView.getComputedStyle(element).getPropertyValue(token).trim();
  if (value === '') throw new Error(`Binance theme token ${token} is not defined`);
  return value;
}
