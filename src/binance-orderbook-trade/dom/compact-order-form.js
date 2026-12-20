import { ORDER_TYPE_TABS_ATTR } from './order-type-tabs.js';
import { TRADE_HEADER_ATTR } from './trade-form.js';

/** Marks the ladder title row, whose title and taker options share one line. */
export const LADDER_HEADER_ATTR = 'data-ladder-header';

/**
 * Below this trade-header content width the order form is compacted. The four order-type tabs need 250px at
 * Binance's 16px gap, which their row has from a 275px header (the row also holds an info icon). On 2026-12-20
 * the header content was 280px on the FlexLayout page of this Mac and 247px on the Intel Mac's grid page, where
 * the tab row scrolled Limit out of view, the four 34px taker options overflowed their 123px over the end of the
 * ladder title, and the panel's formula row cut its text 1px short. 280px stays at Binance's spacing.
 */
const COMPACT_BELOW_PX = 275;
const CONTAINER_NAME = 'jh-trade-header';

/**
 * Size-queried rather than measured, so it follows the form without layout reads. Only the header's inline size
 * is contained: its width comes from the form column, never from its content (both layouts checked 2026-12-20).
 */
export function buildCompactOrderFormCss({ panelId, takerOptionsId }) {
  const panel = `#${panelId}`;
  return `
    [${TRADE_HEADER_ATTR}] {
      container: ${CONTAINER_NAME} / inline-size;
    }
    @container ${CONTAINER_NAME} (width < ${COMPACT_BELOW_PX}px) {
      [${ORDER_TYPE_TABS_ATTR}] {
        gap: 6px !important;
      }
      ${panel} {
        padding-left: 6px !important;
        padding-right: 6px !important;
      }
      ${panel} [data-panel-group="ladder"] {
        margin-left: -6px !important;
        margin-right: -6px !important;
        padding-left: 6px !important;
        padding-right: 6px !important;
      }
      ${panel} [${LADDER_HEADER_ATTR}] {
        gap: 4px !important;
      }
      #${takerOptionsId} {
        gap: 2px !important;
      }
      #${takerOptionsId} > button {
        min-width: 28px !important;
        padding: 0 3px !important;
      }
    }
  `;
}
