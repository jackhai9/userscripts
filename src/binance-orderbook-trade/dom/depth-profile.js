import { setElementText } from '../../shared/dom-text.js';
import { readBinanceThemeColor } from '../../shared/binance-theme.js';

export const DEPTH_PROFILE_ID = 'jh-binance-depth-profile';

const STYLE_ID = 'jh-binance-depth-profile-style';
const CHART_ROOT_SELECTOR = '.chart-widget-root';
const PRICE_AXIS_SELECTOR = '.chart-markup-table.price-axis-container';
const PRICE_COORDINATE_SEARCH_STEPS = 13;
const GEOMETRY_TOLERANCE_PX = 1;
const DEPTH_LABEL_MAX_WIDTH = 88;
const DEPTH_LABEL_HEIGHT = 16;
const DEPTH_LABEL_PADDING = 3;
const DEPTH_LABEL_GAP = 2;
const DEPTH_LABEL_MIN_STEP = 8;
const DEPTH_LABELS_PER_SIDE = 2;
const DEPTH_QUANTITY_FORMAT = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumSignificantDigits: 3,
  useGrouping: false,
});

function hasVisibleBox(element) {
  if (!element?.getClientRects().length) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function findDepthProfileHost(document) {
  const chartRoots = Array.from(document.querySelectorAll(CHART_ROOT_SELECTOR))
    .filter(hasVisibleBox);
  if (!chartRoots.length) return null;
  if (chartRoots.length > 1) {
    throw new Error(`Visible chart root count is invalid: ${chartRoots.length}`);
  }
  const chartRoot = chartRoots[0];
  const frames = Array.from(chartRoot.querySelectorAll('iframe')).filter(hasVisibleBox);
  if (frames.length > 1) {
    throw new Error(`Visible chart frame count is invalid: ${frames.length}`);
  }
  if (!frames.length) return null;
  const frame = frames[0];
  const host = frame.parentElement?.parentElement;
  if (!host || !chartRoot.contains(host)) {
    throw new Error('Visible chart frame host is invalid');
  }
  return { chartRoot, frame, host };
}

export function getTradingViewDepthProfileGeometry(frame) {
  // Binance embeds a same-origin TradingView build. Keep this optional adapter isolated and
  // fail closed when its runtime contract changes instead of drawing against an invented scale.
  const chart = frame?.contentWindow?.tradingViewApi?.activeChart?.();
  if (!chart) return null;
  // Binance exposes the chart API before its model; pane access requires that model.
  if (typeof chart.hasModel !== 'function' || !chart.hasModel()) return null;
  const panes = chart.getPanes?.();
  if (!Array.isArray(panes) || !panes.length) return null;
  // getAllPanesHeight() reports the stored layout, which keeps the pre-maximize
  // heights while a pane is maximized; the pane's own height is what it renders.
  const height = Number(panes[0]?.getHeight?.());
  const scale = panes[0]?.getMainSourcePriceScale?.();
  if (!(height > 0) || !scale) return null;
  if (
    typeof scale.coordinateToPrice !== 'function'
    || typeof scale.getVisiblePriceRange !== 'function'
    || typeof scale.getMode !== 'function'
    || typeof scale.isInverted !== 'function'
  ) return null;

  const viewportWidth = Number(frame.contentWindow.innerWidth);
  if (!Number.isFinite(viewportWidth) || !(viewportWidth > 0)) return null;
  const priceAxisRects = Array.from(
    frame.contentDocument.querySelectorAll(PRICE_AXIS_SELECTOR),
    (element) => element.getBoundingClientRect(),
  ).filter((rect) => (
    rect.width > 0
    && rect.height > 0
    && Math.abs(rect.top) <= GEOMETRY_TOLERANCE_PX
    && Math.abs(rect.height - height) <= GEOMETRY_TOLERANCE_PX
    && Math.abs(rect.right - viewportWidth) <= GEOMETRY_TOLERANCE_PX
  ));
  if (priceAxisRects.length !== 1) return null;
  const rightInset = Number(priceAxisRects[0].width);
  if (!Number.isFinite(rightInset) || !(rightInset > 0)) return null;

  const visibleRange = scale.getVisiblePriceRange();
  const mode = scale.getMode();
  const inverted = scale.isInverted();
  // Each synchronous render takes a fresh geometry. Reuse shared search-tree
  // samples only within that snapshot, never across zoom or scale changes.
  const coordinatePriceCache = new Map();
  function readCoordinatePrice(coordinate) {
    if (!coordinatePriceCache.has(coordinate)) {
      coordinatePriceCache.set(coordinate, Number(scale.coordinateToPrice(coordinate)));
    }
    return coordinatePriceCache.get(coordinate);
  }
  const sampledPrices = [0, height / 4, height / 2, height * 3 / 4, height]
    .map(readCoordinatePrice);
  const [topPrice, , , , bottomPrice] = sampledPrices;
  if (
    !visibleRange
    || !Number.isFinite(Number(visibleRange.from))
    || !Number.isFinite(Number(visibleRange.to))
    || !Number.isInteger(mode)
    || typeof inverted !== 'boolean'
    || !Number.isFinite(topPrice)
    || !Number.isFinite(bottomPrice)
    || topPrice === bottomPrice
  ) return null;

  const minPrice = Math.min(topPrice, bottomPrice);
  const maxPrice = Math.max(topPrice, bottomPrice);
  const descendsWithY = topPrice > bottomPrice;
  if (sampledPrices.some((price, index) => (
    !Number.isFinite(price)
    || (index > 0 && (descendsWithY
      ? price >= sampledPrices[index - 1]
      : price <= sampledPrices[index - 1]))
  ))) return null;
  return {
    top: 0,
    height,
    rightInset,
    minPrice,
    maxPrice,
    mode,
    inverted,
    priceToCoordinate(price) {
      if (!Number.isFinite(price) || price < minPrice || price > maxPrice) return null;
      if (price === topPrice) return 0;
      if (price === bottomPrice) return height;
      let low = 0;
      let high = height;
      for (let index = 0; index < PRICE_COORDINATE_SEARCH_STEPS; index += 1) {
        const middle = (low + high) / 2;
        const middlePrice = readCoordinatePrice(middle);
        if (!Number.isFinite(middlePrice)) {
          throw new Error('TradingView price coordinate is invalid');
        }
        if (descendsWithY ? middlePrice > price : middlePrice < price) low = middle;
        else high = middle;
      }
      return (low + high) / 2;
    },
  };
}

function installStyle(document) {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    #${DEPTH_PROFILE_ID} {
      --jh-depth-label-background: var(--color-BasicBg);
      --jh-depth-label-color: var(--color-SecondaryText);
      position: absolute;
      z-index: 3;
      top: 0;
      right: 0;
      bottom: auto;
      height: 0;
      width: 132px;
      overflow: visible;
      pointer-events: none;
      font-family: BinancePlex, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
    }
    #${DEPTH_PROFILE_ID} .jh-depth-profile-canvas {
      display: block;
      width: 100%;
      height: 100%;
      background: transparent;
      pointer-events: none;
    }
    #${DEPTH_PROFILE_ID}[data-expanded="false"] .jh-depth-profile-canvas {
      display: none;
    }
    #${DEPTH_PROFILE_ID} .jh-depth-profile-toggle {
      position: absolute;
      z-index: 2;
      top: 8px;
      right: 4px;
      box-sizing: border-box;
      width: 24px;
      height: 24px;
      padding: 0;
      border: 1px solid var(--color-InputLine);
      border-radius: 6px;
      background: color-mix(in srgb, var(--color-BasicBg) 88%, transparent);
      color: var(--color-SecondaryText);
      font-size: 12px;
      line-height: 22px;
      text-align: center;
      cursor: pointer;
      pointer-events: auto;
    }
    #${DEPTH_PROFILE_ID}[data-expanded="false"] {
      width: 28px;
    }
    #${DEPTH_PROFILE_ID} .jh-depth-profile-status {
      position: absolute;
      right: 4px;
      bottom: 8px;
      max-width: 124px;
      padding: 3px 6px;
      overflow: hidden;
      border-radius: 4px;
      background: color-mix(in srgb, var(--color-BasicBg) 90%, transparent);
      color: var(--color-TertiaryText);
      font-size: 10px;
      line-height: 14px;
      text-overflow: ellipsis;
      white-space: nowrap;
      pointer-events: none;
    }
    #${DEPTH_PROFILE_ID} .jh-depth-profile-status:empty,
    #${DEPTH_PROFILE_ID}[data-expanded="false"] .jh-depth-profile-status {
      display: none;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

export function ensureDepthProfileView(document, host, { onToggle }) {
  if (!(host instanceof document.defaultView.Element)) {
    throw new Error('Invalid depth profile host');
  }
  if (typeof onToggle !== 'function') throw new Error('Invalid depth profile toggle listener');
  const existing = document.getElementById(DEPTH_PROFILE_ID);
  if (existing && existing.parentElement === host) return existing;
  existing?.remove();
  installStyle(document);

  const root = document.createElement('div');
  root.id = DEPTH_PROFILE_ID;
  root.dataset.expanded = 'true';

  const canvas = document.createElement('canvas');
  canvas.className = 'jh-depth-profile-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  root.appendChild(canvas);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'jh-depth-profile-toggle';
  toggle.dataset.depthProfileToggle = 'true';
  toggle.addEventListener('click', onToggle);
  root.appendChild(toggle);

  const status = document.createElement('div');
  status.className = 'jh-depth-profile-status';
  status.setAttribute('aria-live', 'polite');
  root.appendChild(status);

  host.appendChild(root);
  return root;
}

export function setDepthProfileViewState(root, {
  expanded,
  expandedLabel,
  collapsedLabel,
  status = '',
  statusTitle = status,
}) {
  const toggle = root.querySelector('[data-depth-profile-toggle]');
  const statusElement = root.querySelector('.jh-depth-profile-status');
  const expandedValue = String(expanded);
  const toggleText = expanded ? '−' : collapsedLabel;
  const toggleTitle = expanded ? expandedLabel : collapsedLabel;
  if (root.dataset.expanded !== expandedValue) root.dataset.expanded = expandedValue;
  setElementText(toggle, toggleText);
  if (toggle.title !== toggleTitle) toggle.title = toggleTitle;
  if (toggle.getAttribute('aria-label') !== toggleTitle) {
    toggle.setAttribute('aria-label', toggleTitle);
  }
  if (toggle.getAttribute('aria-pressed') !== expandedValue) {
    toggle.setAttribute('aria-pressed', expandedValue);
  }
  setElementText(statusElement, status);
  if (statusElement.title !== statusTitle) statusElement.title = statusTitle;
}

export function setDepthProfileGeometry(root, geometry) {
  const top = `${geometry.top}px`;
  const height = `${geometry.height}px`;
  const right = `${geometry.rightInset}px`;
  if (root.style.top !== top) root.style.top = top;
  if (root.style.height !== height) root.style.height = height;
  if (root.style.right !== right) root.style.right = right;
}

function bucketVisibleLevels(levels, geometry) {
  const lastRow = Math.max(0, Math.ceil(geometry.height) - 1);
  const buckets = new Map();
  for (const level of levels) {
    const coordinate = geometry.priceToCoordinate(level.price);
    if (!Number.isFinite(coordinate)) continue;
    const y = Math.max(0, Math.min(lastRow, Math.round(coordinate)));
    const current = buckets.get(y);
    if (!current) {
      buckets.set(y, { ...level, y, minPrice: level.price, maxPrice: level.price });
      continue;
    }
    // The bar needs the outermost cumulative value, while its label needs every
    // real quantity in this pixel row, including prices hidden by the outermost one.
    current.quantity += level.quantity;
    current.minPrice = Math.min(current.minPrice, level.price);
    current.maxPrice = Math.max(current.maxPrice, level.price);
    if (level.cumulative > current.cumulative) {
      current.price = level.price;
      current.cumulative = level.cumulative;
    }
  }
  return [...buckets.values()].sort((left, right) => left.y - right.y);
}

function drawSide(context, levels, maxVisibleCumulative, width, color) {
  if (!levels.length) return;
  context.fillStyle = color;
  for (const level of levels) {
    const barWidth = (level.cumulative / maxVisibleCumulative) * width;
    context.fillRect(width - barWidth, level.y, barWidth, 1);
  }
}

function getMaxVisibleCumulative(...levelGroups) {
  let maximum = 0;
  for (const levels of levelGroups) {
    for (const level of levels) maximum = Math.max(maximum, level.cumulative);
  }
  return maximum;
}

function depthLabelBoxesOverlap(left, right) {
  return left.x < right.x + right.width + DEPTH_LABEL_GAP
    && left.x + left.width + DEPTH_LABEL_GAP > right.x
    && left.y < right.y + right.height + DEPTH_LABEL_GAP
    && left.y + left.height + DEPTH_LABEL_GAP > right.y;
}

function depthLabelObstacles(root, canvasRect) {
  const controls = [root.querySelector('[data-depth-profile-toggle]')];
  const status = root.querySelector('.jh-depth-profile-status');
  if (status.textContent) controls.push(status);
  return controls.map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0)
    .map((rect) => ({
      x: rect.left - canvasRect.left,
      y: rect.top - canvasRect.top,
      width: rect.width,
      height: rect.height,
    }));
}

/**
 * Labels describe visible price bands, not cumulative depth or changes over time.
 * Keep their paint inside the existing canvas so hints never widen the overlay or
 * create DOM mutations that schedule another chart-host synchronization.
 */
function drawDepthLabels(root, context, {
  asks, bids, maxVisibleCumulative, rect, inverted, currentPriceY,
}) {
  const candidates = [
    ...asks.map((level) => ({ ...level, side: 'ask' })),
    ...bids.map((level) => ({ ...level, side: 'bid' })),
  ].filter((level) => (
    level.quantity / maxVisibleCumulative * rect.width >= DEPTH_LABEL_MIN_STEP
  )).sort((left, right) => right.quantity - left.quantity || left.minPrice - right.minPrice);
  if (!candidates.length) return;

  const style = root.ownerDocument.defaultView.getComputedStyle(root);
  const background = style.getPropertyValue('--jh-depth-label-background').trim();
  const color = style.getPropertyValue('--jh-depth-label-color').trim();
  const occupied = depthLabelObstacles(root, rect);
  const counts = { ask: 0, bid: 0 };
  const maxWidth = Math.min(DEPTH_LABEL_MAX_WIDTH, rect.width - 2);
  context.save();
  context.font = `11px ${style.fontFamily}`;
  context.textAlign = 'left';
  context.textBaseline = 'middle';

  for (const level of candidates) {
    if (counts[level.side] === DEPTH_LABELS_PER_SIDE) continue;
    const quantity = DEPTH_QUANTITY_FORMAT.format(level.quantity);
    const price = level.minPrice === level.maxPrice
      ? String(level.minPrice)
      : `${level.minPrice}–${level.maxPrice}`;
    let text = `${price} · ${quantity}`;
    let width = Math.ceil(context.measureText(text).width) + DEPTH_LABEL_PADDING * 2;
    // A long price band uses the quantity-only layout; never truncate a price or
    // assign an entire band's quantity to one representative price.
    if (width > maxWidth) {
      text = quantity;
      width = Math.ceil(context.measureText(text).width) + DEPTH_LABEL_PADDING * 2;
    }
    if (width > maxWidth) continue;
    const above = level.side === 'ask' ? !inverted : inverted;
    const y = above
      ? level.y - DEPTH_LABEL_HEIGHT - DEPTH_LABEL_GAP
      : level.y + DEPTH_LABEL_GAP;
    if (y < 0 || y + DEPTH_LABEL_HEIGHT > rect.height) continue;
    if (Number.isFinite(currentPriceY)
      && currentPriceY >= y - DEPTH_LABEL_GAP
      && currentPriceY <= y + DEPTH_LABEL_HEIGHT + DEPTH_LABEL_GAP) continue;
    const edge = rect.width * (1 - level.cumulative / maxVisibleCumulative);
    const x = Math.max(1, Math.min(edge + DEPTH_LABEL_GAP, rect.width - width - 1));
    const box = { x, y, width, height: DEPTH_LABEL_HEIGHT };
    if (occupied.some((other) => depthLabelBoxesOverlap(box, other))) continue;

    context.fillStyle = background;
    context.fillRect(x, y, width, DEPTH_LABEL_HEIGHT);
    context.fillStyle = color;
    context.fillText(text, x + DEPTH_LABEL_PADDING, y + DEPTH_LABEL_HEIGHT / 2);
    occupied.push(box);
    counts[level.side] += 1;
  }
  context.restore();
}

export function renderDepthProfile(root, profile, geometry, currentPrice) {
  setDepthProfileGeometry(root, geometry);
  const canvas = root.querySelector('.jh-depth-profile-canvas');
  const rect = canvas.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) return false;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Depth profile canvas context is unavailable');
  const devicePixelRatio = root.ownerDocument.defaultView.devicePixelRatio || 1;
  const pixelWidth = Math.max(1, Math.round(rect.width * devicePixelRatio));
  const pixelHeight = Math.max(1, Math.round(rect.height * devicePixelRatio));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  context.clearRect(0, 0, rect.width, rect.height);
  const asks = bucketVisibleLevels(profile.asks, geometry);
  const bids = bucketVisibleLevels(profile.bids, geometry);
  const maxVisibleCumulative = getMaxVisibleCumulative(asks, bids);
  if (maxVisibleCumulative > 0) {
    drawSide(context, asks, maxVisibleCumulative, rect.width, readBinanceThemeColor(root, '--color-Sell'));
    drawSide(context, bids, maxVisibleCumulative, rect.width, readBinanceThemeColor(root, '--color-Buy'));
  }

  const currentPriceY = geometry.priceToCoordinate(currentPrice);
  if (Number.isFinite(currentPriceY)) {
    context.save();
    context.strokeStyle = readBinanceThemeColor(root, '--color-PrimaryYellow');
    context.globalAlpha = 0.85;
    context.lineWidth = 1;
    context.setLineDash([3, 3]);
    context.beginPath();
    context.moveTo(0, currentPriceY + 0.5);
    context.lineTo(rect.width, currentPriceY + 0.5);
    context.stroke();
    context.restore();
  }
  if (maxVisibleCumulative > 0) {
    drawDepthLabels(root, context, {
      asks, bids, maxVisibleCumulative, rect, inverted: geometry.inverted, currentPriceY,
    });
  }
  return true;
}

export function clearDepthProfile(root) {
  const canvas = root.querySelector('.jh-depth-profile-canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Depth profile canvas context is unavailable');
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.restore();
}

export function removeDepthProfileView(document) {
  document.getElementById(DEPTH_PROFILE_ID)?.remove();
}
