import { BINANCE_THEME_STYLE_ID, binanceThemeRule } from '../../e2e/binance-orderbook/fixtures/binance-theme.js';

/** Installs the live Binance theme token rule and body class, as the native page provides them. */
export function installBinanceTheme(document, theme = 'light') {
  const style = document.createElement('style');
  style.id = BINANCE_THEME_STYLE_ID;
  style.textContent = binanceThemeRule(theme);
  document.head.append(style);
  document.body.classList.add('theme-root', theme);
}
