/**
 * Binance theme tokens captured from live USD-M futures pages on 2026-12-05: the light set from a
 * `body.theme-root.light` page and the dark set from a `body.theme-root.dark` page. Binance writes
 * these `--color-*` properties into `<style id="webstudio-universal-uikit-colors">` as one `body`
 * rule (and mirrors them as `body` inline style), then rewrites them when the user switches theme.
 * Its `color-scheme` stays `normal` in both themes.
 */
export const BINANCE_THEME_TOKENS = Object.freeze({
  light: Object.freeze({
    BasicBg: '#FFFFFF',
    SecondaryBg: '#FAFAFA',
    Input: '#F5F5F5',
    InputLine: '#DDDDDD',
    CardBg: '#FFFFFF',
    Vessel: '#FAFAFA',
    Line: '#EDEDED',
    DisableBtn: '#DDDDDD',
    DisableText: '#BFBFBF',
    TertiaryText: '#9C9C9C',
    SecondaryText: '#757575',
    PrimaryText: '#000000',
    RedGreenBgText: '#FFFFFF',
    EmphasizeText: '#FF693D',
    TextOnGray: '#EDEDED',
    TextOnYellow: '#000000',
    IconNormal: '#9C9C9C',
    LiteBg1: '#FFFFFF',
    LiteBg2: '#FAFAFA',
    TwoColorIcon: '#4F4F4F',
    TradeBg: '#F5F5F5',
    BadgeBg: 'rgba(240,185,11,0.1)',
    BtnBg: '#FCD535',
    PrimaryYellow: '#F0B90B',
    TextLink: '#D89F00',
    TextToast: '#F0B90B',
    DepthSellBg: '#FEF1F2',
    SellHover: '#F6465D',
    Sell: '#F6465D',
    TextSell: '#F6465D',
    DepthBuyBg: '#E6FFF1',
    BuyHover: '#2EBD85',
    Buy: '#2EBD85',
    TextBuy: '#2EBD85',
    ErrorBg: 'rgba(246, 70, 93, 0.1)',
    Error: '#F6465D',
    SuccessBg: '#E6FFF1',
    Success: '#2EBD85',
    TagBg: '#EDEDED',
    Grid: '#EDEDED',
    Placeholder: '#BFBFBF',
    ToastBg: '#4F4F4F',
    Popup: '#FFFFFF',
    SecondaryBtn: '#E6E6E6',
    Mask: 'rgba(0, 0, 0, 0.6)',
    WidgetSecondaryBg: 'rgba(0, 0, 0, 0.04)',
    WidgetSurface: 'rgba(0, 0, 0, 0.04)',
    WidgetSurface2: '#FFFFFF',
    ContainerBg: '#FAFAFA',
    YellowAlpha01: 'rgba(252, 213, 53, 0.1)',
    YellowAlpha02: 'rgba(252, 213, 53, 0.2)',
    RedAlpha01: 'rgba(246, 70, 93, 0.1)',
    RedAlpha02: 'rgba(246, 70, 93, 0.2)',
    GreenAlpha01: 'rgba(46, 189, 133, 0.1)',
    GreenAlpha02: 'rgba(46, 189, 133, 0.2)',
    ChatBg: '#F3F3F3',
    LineAlpha: 'rgba(0, 0, 0, 0.08)',
    WidgetPrimaryBg: '#FFFFFF',
    ChatBubble: '#FFFFFF',
    ChatBubble2: '#E1E1E1',
    ChatInput: 'rgba(255, 255, 255, 0.95)',
    ChatName: '#D89F00',
    ChatSysMsg: '#EDEDED',
    ChatCard: '#F5F5F5',
    ChatCard2: '#FFFFFF',
    ChatRed: '#F3E2E4',
    ParagraphText: '#282828',
    CheckboxFillDefault: '#262626',
    CheckboxBorder: 'rgba(0, 0, 0, 0.2)',
    CardSurface: '#FAFAFA',
    BasicBg2: '#F5F5F5',
    TabBg: '#F5F5F5',
    MacroInsightTagFill: 'rgba(0, 0, 0, 0.04)',
    CardFill: 'rgba(0, 0, 0, 0.04)',
    CardInnerShadow: 'rgba(0, 0, 0, 0.04)',
  }),
  dark: Object.freeze({
    BasicBg: '#181A20',
    SecondaryBg: '#0B0E11',
    Input: '#29313D',
    InputLine: '#434C5A',
    CardBg: '#202630',
    Vessel: '#29313D',
    Line: '#333B47',
    DisableBtn: '#29313D',
    DisableText: '#4F5867',
    TertiaryText: '#707A8A',
    SecondaryText: '#929AA5',
    PrimaryText: '#EAECEF',
    RedGreenBgText: '#FFFFFF',
    EmphasizeText: '#FF693D',
    TextOnGray: '#EAECEF',
    TextOnYellow: '#202630',
    IconNormal: '#707A8A',
    LiteBg1: '#202630',
    LiteBg2: '#191A1F',
    TwoColorIcon: '#CACED3',
    TradeBg: '#0B0E11',
    BadgeBg: 'rgba(240,185,11,0.1)',
    BtnBg: '#FCD535',
    PrimaryYellow: '#F0B90B',
    TextLink: '#F0B90B',
    TextToast: '#F0B90B',
    DepthSellBg: '#35141D',
    SellHover: '#F6465D',
    Sell: '#F6465D',
    TextSell: '#F6465D',
    DepthBuyBg: '#102821',
    BuyHover: '#2EBD85',
    Buy: '#2EBD85',
    TextBuy: '#2EBD85',
    ErrorBg: 'rgba(246, 70, 93, 0.1)',
    Error: '#F6465D',
    SuccessBg: '#102821',
    Success: '#2EBD85',
    TagBg: '#434C5A',
    Grid: '#333B47',
    Placeholder: '#434C5A',
    ToastBg: '#4F5867',
    Popup: '#333B47',
    SecondaryBtn: '#333B47',
    Mask: 'rgba(11, 14, 17, 0.6)',
    WidgetSecondaryBg: 'rgba(195, 207, 240, 0.08)',
    WidgetSurface: 'rgba(195, 207, 240, 0.06)',
    WidgetSurface2: 'rgba(122, 148, 178, 0.12)',
    ContainerBg: '#29313D',
    YellowAlpha01: 'rgba(252, 213, 53, 0.1)',
    YellowAlpha02: 'rgba(252, 213, 53, 0.2)',
    RedAlpha01: 'rgba(246, 70, 93, 0.1)',
    RedAlpha02: 'rgba(246, 70, 93, 0.2)',
    GreenAlpha01: 'rgba(46, 189, 133, 0.1)',
    GreenAlpha02: 'rgba(46, 189, 133, 0.2)',
    ChatBg: '#1A1E25',
    LineAlpha: 'rgba(193, 204, 219, 0.08)',
    WidgetPrimaryBg: 'rgba(122, 148, 178, 0.08)',
    ChatBubble: '#29313D',
    ChatBubble2: '#2D3E59',
    ChatInput: 'rgba(41, 49, 61, 0.95)',
    ChatName: '#F0B90B',
    ChatSysMsg: '#1C2229',
    ChatCard: '#212731',
    ChatCard2: '#243042',
    ChatRed: '#30222B',
    ParagraphText: '#EAECEF',
    CheckboxFillDefault: '#DFDFDF',
    CheckboxBorder: 'rgba(255, 255, 255, 0.3)',
    CardSurface: '#252C37',
    BasicBg2: '#202630',
    TabBg: '#29313D',
    MacroInsightTagFill: 'rgba(122, 148, 178, 0.08)',
    CardFill: 'rgba(122, 148, 178, 0.08)',
    CardInnerShadow: 'rgba(255, 255, 255, 0.12)',
  }),
});

export const BINANCE_THEME_STYLE_ID = 'webstudio-universal-uikit-colors';

export function binanceThemeRule(theme) {
  const tokens = BINANCE_THEME_TOKENS[theme];
  if (!tokens) throw new Error(`Unknown Binance theme: ${theme}`);
  const declarations = Object.entries(tokens).map(([name, value]) => `--color-${name}: ${value};`).join(' ');
  return `body { ${declarations} background-color: var(--color-BasicBg); color: var(--color-PrimaryText); }`;
}

/** Head markup for a host page that starts in `theme`; place it before host styles that override `body`. */
export function renderBinanceThemeStyle(theme) {
  return `<style id="${BINANCE_THEME_STYLE_ID}">${binanceThemeRule(theme)}</style>`;
}

/** Mirrors the native theme switch: rewrite the token rule and the `theme-root` body class. */
export async function switchBinanceTheme(page, theme) {
  await page.evaluate(({ id, rule, theme: next }) => {
    const style = document.getElementById(id);
    if (!style) throw new Error('Binance theme stylesheet is missing');
    style.textContent = rule;
    document.body.classList.remove('light', 'dark');
    document.body.classList.add('theme-root', next);
  }, { id: BINANCE_THEME_STYLE_ID, rule: binanceThemeRule(theme), theme });
}

/** Computed-style form (`rgb(r, g, b)`) of an opaque hex token, for exact color assertions. */
export function binanceThemeRgb(theme, name) {
  const value = BINANCE_THEME_TOKENS[theme]?.[name];
  const match = /^#([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})$/i.exec(value ?? '');
  if (!match) throw new Error(`Binance ${theme} token ${name} is not an opaque hex color: ${value}`);
  return `rgb(${match.slice(1).map((hex) => Number.parseInt(hex, 16)).join(', ')})`;
}
