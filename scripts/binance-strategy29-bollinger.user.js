// ==UserScript==
// @name         【自写】Binance Strategy 29 布林带信号
// @namespace    binance.strategy29.bollinger
// @icon         data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2214%22%20fill%3D%22%23f0b90b%22%2F%3E%3Ctext%20x%3D%2232%22%20y%3D%2249%22%20text-anchor%3D%22middle%22%20font-family%3D%22Arial%2C%20sans-serif%22%20font-size%3D%2242%22%20font-weight%3D%22800%22%20fill%3D%22%23111827%22%3EJ%3C%2Ftext%3E%3C%2Fsvg%3E
// @icon64       data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2214%22%20fill%3D%22%23f0b90b%22%2F%3E%3Ctext%20x%3D%2232%22%20y%3D%2249%22%20text-anchor%3D%22middle%22%20font-family%3D%22Arial%2C%20sans-serif%22%20font-size%3D%2242%22%20font-weight%3D%22800%22%20fill%3D%22%23111827%22%3EJ%3C%2Ftext%3E%3C%2Fsvg%3E
// @version      0.5.24
// @author       jackhai9
// @description  Bollinger/SMA60 overlay markers and the default read-only cross-timeframe summary
// @match        https://www.binance.com/*/futures/*
// @match        https://www.binance.com/futures/*
// @exclude      https://www.binance.com/*/my/wallet/futures/*
// @exclude      https://www.binance.com/my/wallet/futures/*
// @updateURL    https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-strategy29-bollinger.user.js
// @downloadURL  https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-strategy29-bollinger.user.js
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// ==/UserScript==
(() => {
  // src/binance-strategy29-bollinger/core/bearish-bollinger-pattern.js
  var BOLLINGER_PATTERN = Object.freeze({
    bollingerPeriod: 20,
    bollingerStdDev: 2,
    maPeriod: 60,
    preCrossBars: 8,
    minPreCrossChannelCloses: 4,
    maxPreCrossAboveMiddleCloses: 1,
    maxPreCrossBelowLowerCloses: 3,
    trendLookbackBars: 3,
    minMiddleDeclineBandFraction: 0.01,
    postCrossBars: 20,
    middleApproachBandFraction: 0.12,
    maxPostCrossCloseAboveMiddleBandFraction: 0.05,
    lowerTouchBandFraction: 0.05,
    reversalFollowBars: 60
  });
  var BEARISH_BOLLINGER_PATTERN = BOLLINGER_PATTERN;
  var TradingViewBarSnapshotInconsistentError = class extends Error {
    constructor(message) {
      super(message);
      this.name = "TradingViewBarSnapshotInconsistentError";
    }
  };
  function isTradingViewBarSnapshotInconsistentError(error) {
    return error instanceof TradingViewBarSnapshotInconsistentError;
  }
  function applyBollingerAlertTaskFailure(context, error) {
    if (!context || typeof context !== "object" || typeof context.failed !== "boolean" || typeof context.cleanupPending !== "boolean") {
      throw new Error("Bollinger alert task context is invalid");
    }
    if (isTradingViewBarSnapshotInconsistentError(error)) return "retry";
    context.failed = true;
    context.cleanupPending = true;
    return "fatal";
  }
  function assertFiniteNumber(value, label) {
    if (!Number.isFinite(value)) throw new Error(`${label} is invalid`);
  }
  function assertBars(bars, directionLabel) {
    if (!Array.isArray(bars)) throw new Error(`${directionLabel} Bollinger bars must be an array`);
    let previousTime = -Infinity;
    for (const [index, bar] of bars.entries()) {
      if (!bar || typeof bar !== "object") {
        throw new Error(`${directionLabel} Bollinger bar ${index} is invalid`);
      }
      if (!Number.isInteger(bar.time)) {
        throw new Error(`${directionLabel} Bollinger bar time ${index} is invalid`);
      }
      if (bar.time <= previousTime) {
        throw new TradingViewBarSnapshotInconsistentError(
          `${directionLabel} Bollinger bar time ${index} is invalid`
        );
      }
      for (const field of ["open", "high", "low", "close"]) {
        assertFiniteNumber(bar[field], `${directionLabel} Bollinger bar ${index} ${field}`);
      }
      if (bar.high < bar.low || bar.high < Math.max(bar.open, bar.close) || bar.low > Math.min(bar.open, bar.close)) {
        throw new TradingViewBarSnapshotInconsistentError(
          `${directionLabel} Bollinger bar ${index} OHLC range is invalid`
        );
      }
      previousTime = bar.time;
    }
  }
  function assertIndicatorBars(indicatorBars, directionLabel) {
    if (!Array.isArray(indicatorBars)) {
      throw new Error(`${directionLabel} Bollinger indicator bars must be an array`);
    }
    assertBars(indicatorBars, directionLabel);
    for (const [index, bar] of indicatorBars.entries()) {
      const fields = ["middle", "upper", "lower", "ma60"];
      const nullFields = fields.filter((field) => bar[field] === null);
      if (nullFields.length !== 0 && nullFields.length !== fields.length) {
        throw new Error(`${directionLabel} Bollinger indicator bar ${index} is incomplete`);
      }
      for (const field of fields) {
        if (bar[field] !== null) {
          assertFiniteNumber(
            bar[field],
            `${directionLabel} Bollinger indicator bar ${index} ${field}`
          );
        }
      }
    }
  }
  function calculateBollingerIndicatorBars(bars, directionLabel) {
    assertBars(bars, directionLabel);
    const config = BOLLINGER_PATTERN;
    return bars.map((bar, index) => {
      if (index < config.maPeriod - 1) {
        return { ...bar, middle: null, upper: null, lower: null, ma60: null };
      }
      const start = index - config.bollingerPeriod + 1;
      let closeSum = 0;
      for (let cursor = start; cursor <= index; cursor += 1) closeSum += bars[cursor].close;
      const middle = closeSum / config.bollingerPeriod;
      let squaredDeviationSum = 0;
      for (let cursor = start; cursor <= index; cursor += 1) {
        squaredDeviationSum += (bars[cursor].close - middle) ** 2;
      }
      const deviation = Math.sqrt(squaredDeviationSum / config.bollingerPeriod) * config.bollingerStdDev;
      let maSum = 0;
      for (let cursor = index - config.maPeriod + 1; cursor <= index; cursor += 1) maSum += bars[cursor].close;
      return {
        ...bar,
        middle,
        upper: middle + deviation,
        lower: middle - deviation,
        ma60: maSum / config.maPeriod
      };
    });
  }
  function calculateBearishBollingerIndicatorBars(bars) {
    return calculateBollingerIndicatorBars(bars, "Bearish");
  }
  function bandWidth(bar) {
    const width = bar.upper - bar.lower;
    if (!(width > 0)) throw new Error(`Bollinger band width is invalid at ${bar.time}`);
    return width;
  }
  function hasDownwardBandCenter(indicatorBars, index) {
    const { trendLookbackBars, minMiddleDeclineBandFraction } = BOLLINGER_PATTERN;
    const current = indicatorBars[index];
    const earlier = indicatorBars[index - trendLookbackBars];
    const averageWidth = (bandWidth(current) + bandWidth(earlier)) / 2;
    return (earlier.middle - current.middle) / averageWidth >= minMiddleDeclineBandFraction;
  }
  function isRejectedAboveMiddleClose(indicatorBars, index) {
    const next = indicatorBars[index + 1];
    return next.close < next.middle && next.close < next.open;
  }
  function matchesPreCrossCompression(indicatorBars, crossIndex) {
    const config = BOLLINGER_PATTERN;
    const start = crossIndex - config.preCrossBars;
    const preCross = indicatorBars.slice(start, crossIndex);
    const channelCloses = preCross.filter(
      (bar) => bar.close >= bar.lower && bar.close <= bar.middle
    ).length;
    const aboveMiddleIndexes = [];
    let belowLowerCloses = 0;
    for (let offset = 0; offset < preCross.length; offset += 1) {
      const bar = preCross[offset];
      if (bar.close > bar.middle) aboveMiddleIndexes.push(start + offset);
      if (bar.close < bar.lower) belowLowerCloses += 1;
    }
    return channelCloses >= config.minPreCrossChannelCloses && aboveMiddleIndexes.length <= config.maxPreCrossAboveMiddleCloses && belowLowerCloses <= config.maxPreCrossBelowLowerCloses && aboveMiddleIndexes.every((index) => isRejectedAboveMiddleClose(indicatorBars, index));
  }
  function isDownwardCross(previous, current) {
    return previous.middle >= previous.ma60 && current.middle < current.ma60;
  }
  function buildSignal(type, setup, bar) {
    const width = bandWidth(bar);
    const markerGapFraction = type === "warning" ? 0.06 : 0.1;
    return Object.freeze({
      id: `${setup.time}:${type}`,
      type,
      setupTime: setup.time,
      time: bar.time,
      markerPrice: type === "reversal" ? bar.low - width * markerGapFraction : bar.high + width * markerGapFraction
    });
  }
  function detectReversalSignal(indicatorBars, setup, warningIndex) {
    const { reversalFollowBars } = BOLLINGER_PATTERN;
    const warning = indicatorBars[warningIndex];
    const endIndex = Math.min(
      indicatorBars.length - 1,
      warningIndex + reversalFollowBars
    );
    for (let index = warningIndex + 1; index <= endIndex; index += 1) {
      const bar = indicatorBars[index];
      if (bar.close > warning.high) return buildSignal("reversal", setup, bar);
    }
    return null;
  }
  function detectSetupSignals(indicatorBars, crossIndex) {
    const config = BOLLINGER_PATTERN;
    const setup = indicatorBars[crossIndex];
    const signals = [];
    let warningIndex = null;
    let pendingMiddleRejection = false;
    let aboveMiddleCloseCount = 0;
    const endIndex = Math.min(
      indicatorBars.length - 1,
      crossIndex + config.postCrossBars
    );
    for (let index = crossIndex + 1; index <= endIndex; index += 1) {
      const bar = indicatorBars[index];
      const width = bandWidth(bar);
      if (pendingMiddleRejection) {
        if (!(bar.close < bar.middle && bar.close < bar.open)) break;
        pendingMiddleRejection = false;
      }
      if (bar.close > bar.middle) {
        aboveMiddleCloseCount += 1;
        if (aboveMiddleCloseCount > 1 || bar.close > bar.middle + width * config.maxPostCrossCloseAboveMiddleBandFraction || bar.close > bar.upper) break;
        pendingMiddleRejection = true;
        continue;
      }
      const bandStillDown = bar.middle < setup.middle && hasDownwardBandCenter(indicatorBars, index);
      if (!bandStillDown) continue;
      if (warningIndex === null && bar.high >= bar.middle - width * config.middleApproachBandFraction) {
        warningIndex = index;
        signals.push(buildSignal("warning", setup, bar));
        continue;
      }
      if (warningIndex !== null && index > warningIndex && bar.close < bar.open && bar.low <= bar.lower + width * config.lowerTouchBandFraction) {
        signals.push(buildSignal("confirmed", setup, bar));
        break;
      }
    }
    if (warningIndex !== null) {
      const reversal = detectReversalSignal(indicatorBars, setup, warningIndex);
      if (reversal) signals.push(reversal);
    }
    return signals;
  }
  function appendSetupSignals(signals, setupSignals) {
    for (const signal of setupSignals) {
      if (signal.type !== "reversal") {
        signals.push(signal);
        continue;
      }
      const duplicateIndex = signals.findIndex(
        (existing) => existing.type === "reversal" && existing.time === signal.time
      );
      if (duplicateIndex === -1) {
        signals.push(signal);
        continue;
      }
      if (signal.setupTime > signals[duplicateIndex].setupTime) {
        signals[duplicateIndex] = signal;
      }
    }
  }
  function detectBearishBollingerSignalsFromIndicatorBarsInternal(indicatorBars) {
    const config = BOLLINGER_PATTERN;
    const firstCrossIndex = Math.max(
      config.maPeriod,
      config.maPeriod - 1 + config.preCrossBars,
      config.trendLookbackBars
    );
    const signals = [];
    for (let index = firstCrossIndex; index < indicatorBars.length; index += 1) {
      const previous = indicatorBars[index - 1];
      const current = indicatorBars[index];
      if (!isDownwardCross(previous, current)) continue;
      if (!hasDownwardBandCenter(indicatorBars, index)) continue;
      if (!matchesPreCrossCompression(indicatorBars, index)) continue;
      appendSetupSignals(signals, detectSetupSignals(indicatorBars, index));
    }
    const typeOrder = { warning: 0, confirmed: 1, reversal: 2 };
    return signals.sort(
      (left, right) => left.time - right.time || typeOrder[left.type] - typeOrder[right.type]
    );
  }
  function mirrorIndicatorBar(bar) {
    return {
      ...bar,
      open: -bar.open,
      high: -bar.low,
      low: -bar.high,
      close: -bar.close,
      middle: bar.middle === null ? null : -bar.middle,
      upper: bar.upper === null ? null : -bar.lower,
      lower: bar.lower === null ? null : -bar.upper,
      ma60: bar.ma60 === null ? null : -bar.ma60
    };
  }
  function mapMirroredBullishSignal(signal) {
    return Object.freeze({
      ...signal,
      id: `${signal.setupTime}:bullish:${signal.type}`,
      direction: "bullish",
      markerPrice: -signal.markerPrice
    });
  }
  function detectBullishBollingerSignalsFromIndicatorBarsInternal(indicatorBars) {
    return detectBearishBollingerSignalsFromIndicatorBarsInternal(
      indicatorBars.map(mirrorIndicatorBar)
    ).map(mapMirroredBullishSignal);
  }
  function compareBollingerSignals(left, right) {
    const directionOrder = { bearish: 0, bullish: 1 };
    const typeOrder = { warning: 0, confirmed: 1, reversal: 2 };
    const leftDirectionOrder = directionOrder[left.direction];
    const rightDirectionOrder = directionOrder[right.direction];
    if (leftDirectionOrder === void 0 || rightDirectionOrder === void 0) {
      throw new Error("Bollinger signal direction is invalid");
    }
    return left.time - right.time || leftDirectionOrder - rightDirectionOrder || typeOrder[left.type] - typeOrder[right.type];
  }
  function detectBollingerSignalsFromIndicatorBars(indicatorBars) {
    assertIndicatorBars(indicatorBars, "Bollinger");
    const bearishSignals = detectBearishBollingerSignalsFromIndicatorBarsInternal(indicatorBars).map((signal) => Object.freeze({ ...signal, direction: "bearish" }));
    const bullishSignals = detectBullishBollingerSignalsFromIndicatorBarsInternal(indicatorBars);
    return [...bearishSignals, ...bullishSignals].sort(compareBollingerSignals);
  }
  function detectBollingerSignals(bars) {
    return detectBollingerSignalsFromIndicatorBars(
      calculateBollingerIndicatorBars(bars, "Bollinger")
    );
  }

  // src/binance-strategy29-bollinger/core/incremental-bollinger-signals.js
  var PATTERN = BEARISH_BOLLINGER_PATTERN;
  var FIRST_SETUP_INDEX = Math.max(
    PATTERN.maPeriod,
    PATTERN.maPeriod - 1 + PATTERN.preCrossBars,
    PATTERN.trendLookbackBars
  );
  var SETUP_SIGNAL_SPAN = PATTERN.postCrossBars + PATTERN.reversalFollowBars;
  var INDICATOR_LOOKBACK = PATTERN.maPeriod - 1;
  var BAR_FIELDS = ["time", "open", "high", "low", "close"];
  var FIELD_COUNT = BAR_FIELDS.length;
  function writeBarSnapshot(snapshot, bars, fromIndex) {
    let { values } = snapshot;
    if (values.length < bars.length * FIELD_COUNT) {
      const grown = new Float64Array(Math.max(bars.length * FIELD_COUNT, values.length * 2));
      grown.set(values.subarray(0, fromIndex * FIELD_COUNT));
      values = grown;
    }
    for (let index = fromIndex; index < bars.length; index += 1) {
      for (let field = 0; field < FIELD_COUNT; field += 1) {
        values[index * FIELD_COUNT + field] = bars[index][BAR_FIELDS[field]];
      }
    }
    return { values, length: bars.length };
  }
  function firstChangedBarIndex(snapshot, bars) {
    const sharedLength = Math.min(bars.length, snapshot.length);
    const { values } = snapshot;
    for (let index = 0; index < sharedLength; index += 1) {
      const bar = bars[index];
      if (!bar || typeof bar !== "object") return index;
      for (let field = 0; field < FIELD_COUNT; field += 1) {
        if (!Object.is(values[index * FIELD_COUNT + field], bar[BAR_FIELDS[field]])) return index;
      }
    }
    return sharedLength;
  }
  function createIncrementalBollingerSignalDetector() {
    let previous = null;
    let lastAnalyzedBarCount = null;
    function detect(bars) {
      if (!Array.isArray(bars)) throw new Error("Bollinger bars must be an array");
      const changedIndex = previous ? firstChangedBarIndex(previous.snapshot, bars) : 0;
      let signals;
      let analyzedBarCount;
      if (previous && changedIndex === bars.length && previous.snapshot.length === bars.length) {
        signals = previous.signals;
        analyzedBarCount = 0;
      } else {
        const windowStart = changedIndex >= bars.length ? 0 : Math.max(0, changedIndex - SETUP_SIGNAL_SPAN - FIRST_SETUP_INDEX);
        if (windowStart === 0) {
          signals = detectBollingerSignals(bars);
          analyzedBarCount = bars.length;
        } else {
          const indicatorStart = Math.max(0, windowStart - INDICATOR_LOOKBACK);
          const indicatorBars = calculateBearishBollingerIndicatorBars(bars.slice(indicatorStart));
          const windowSignals = detectBollingerSignalsFromIndicatorBars(indicatorBars.slice(windowStart - indicatorStart));
          const boundaryTime = bars[changedIndex].time;
          signals = [
            ...previous.signals.filter((signal) => signal.time < boundaryTime),
            ...windowSignals.filter((signal) => signal.time >= boundaryTime)
          ];
          analyzedBarCount = bars.length - indicatorStart;
        }
      }
      const snapshot = writeBarSnapshot(
        previous?.snapshot || { values: new Float64Array(0), length: 0 },
        bars,
        Math.min(changedIndex, bars.length)
      );
      previous = { snapshot, signals };
      lastAnalyzedBarCount = analyzedBarCount;
      return signals;
    }
    return Object.freeze({
      detect,
      get lastAnalyzedBarCount() {
        return lastAnalyzedBarCount;
      }
    });
  }

  // src/shared/tradingview-target.js
  var CHART_ROOT_SELECTOR = ".chart-widget-root";
  function hasVisibleBox(element2) {
    if (!element2?.getClientRects().length) return false;
    const rect = element2.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }
  function findBinanceTradingViewTarget(document) {
    const chartRoots = Array.from(document.querySelectorAll(CHART_ROOT_SELECTOR)).filter(hasVisibleBox);
    if (!chartRoots.length) return null;
    if (chartRoots.length > 1) {
      throw new Error(`可见图表区域数量异常：${chartRoots.length}`);
    }
    const chartRoot = chartRoots[0];
    const tradingViewApis = Array.from(chartRoot.querySelectorAll("iframe")).map((frame) => frame.contentWindow?.tradingViewApi).filter(Boolean);
    if (!tradingViewApis.length) return null;
    if (tradingViewApis.length > 1) {
      throw new Error(`图表接口数量异常：${tradingViewApis.length}`);
    }
    return { chartRoot, tradingViewApi: tradingViewApis[0] };
  }
  var IGNORE_DATA_LOADED = () => {
  };
  function isTradingViewChartDataLoaded(chart) {
    const loaded = chart.dataReady(IGNORE_DATA_LOADED);
    if (typeof loaded !== "boolean") {
      throw new Error(`TradingView dataReady(callback) returned ${typeof loaded}, not a boolean`);
    }
    return loaded;
  }

  // src/shared/chart-marker-overlay.js
  function createChartMarkerOverlay(target, {
    maxMarkers,
    canMutate = () => true,
    onRenderError
  } = {}) {
    if (!Number.isSafeInteger(maxMarkers) || maxMarkers < 1) throw new Error("TradingView overlay marker limit is invalid");
    const { chart } = target;
    const document = target.chartRoot.ownerDocument;
    const owner = {};
    const subscriptions = [];
    const nodes = /* @__PURE__ */ new Map();
    let svg = null, host = null, frame = null, frameView = null, observer = null, projection = null;
    let signals = [], validateCurrent = null, invalidated = false;
    let projectionDirty = true, renderedWidth = null, renderedHeight = null;
    let renderedFrames = 0, visibleMarkers = 0, generation = 0;
    function hide() {
      if (svg && svg.style.visibility !== "hidden") svg.style.visibility = "hidden";
      visibleMarkers = 0;
    }
    function cancelFrame() {
      if (frame !== null) frameView.cancelAnimationFrame(frame);
      frame = null;
      frameView = null;
    }
    function clear() {
      generation += 1;
      hide();
      cancelFrame();
      observer?.disconnect();
      observer = null;
      for (const [event, callback] of subscriptions) event.unsubscribe(owner, callback);
      subscriptions.length = 0;
      document.removeEventListener("visibilitychange", visibilityChanged);
      svg?.remove();
      svg = null;
      host = null;
      projection = null;
      signals = [];
      nodes.clear();
      validateCurrent = null;
      invalidated = false;
      projectionDirty = true;
      renderedWidth = null;
      renderedHeight = null;
      return true;
    }
    function readProjection() {
      const widget = chart._chartWidget;
      const model = widget.model().model();
      const series = model.mainSeries();
      const time = model.timeScale();
      const price = series.priceScale();
      const pane = widget.paneByState(model.paneForSource(series));
      const container = pane.canvasElement().parentElement;
      if (!container || !container.classList.contains("chart-gui-wrapper")) {
        throw new Error("TradingView marker main-pane container is unavailable");
      }
      return { model, series, time, price, pane, container };
    }
    function current() {
      return !invalidated && validateCurrent() && !document.hidden && target.chartRoot.isConnected && chart.hasModel() && isTradingViewChartDataLoaded(chart) && target.tradingViewApi.activeChart() === chart && chart.resolution() === target.resolution && String(chart.symbol()).split("@", 1)[0] === target.routeSymbol;
    }
    function draw() {
      if (!current() || !canMutate()) {
        hide();
        return false;
      }
      const next = readProjection();
      for (const key of ["model", "series", "time", "price", "pane", "container"]) {
        if (next[key] !== projection[key]) {
          throw new Error(`TradingView marker projection changed: ${key}`);
        }
      }
      if (!host.isConnected) throw new Error("TradingView marker pane is detached");
      const { width, height } = host.getBoundingClientRect();
      if (!Number.isFinite(width) || !Number.isFinite(height)) {
        throw new Error("TradingView marker pane dimensions are invalid");
      }
      if (!projectionDirty && svg.style.visibility === "visible" && width === renderedWidth && height === renderedHeight) return true;
      projectionDirty = false;
      const projected = [];
      const visibleIds = /* @__PURE__ */ new Set();
      const { series, time, price } = projection;
      const data = chart.getSeries().data();
      let firstValue, firstValueRead = false;
      for (const signal of signals) {
        const index = time.timePointToIndex(signal.time, 0);
        if (index === null) continue;
        if (!Number.isFinite(index)) throw new Error("TradingView marker bar index is invalid");
        const row = data.valueAt(index);
        if (!row || row[0] !== signal.time) continue;
        const x = time.indexToCoordinate(index);
        if (!Number.isFinite(x)) throw new Error("TradingView marker coordinates are invalid");
        if (width <= 0 || height <= 0 || x < 0 || x > width) continue;
        if (!firstValueRead) {
          firstValue = series.firstValue();
          firstValueRead = true;
        }
        const y = price.priceToCoordinate(signal.price, firstValue);
        if (!Number.isFinite(y)) {
          throw new Error("TradingView marker coordinates are invalid");
        }
        if (y < 0 || y > height) continue;
        projected.push({ signal, x, y });
        visibleIds.add(signal.id);
      }
      function setAttribute(node, name, value) {
        if (node.getAttribute(name) !== value) node.setAttribute(name, value);
      }
      setAttribute(svg, "width", String(width));
      setAttribute(svg, "height", String(height));
      setAttribute(svg, "viewBox", `0 0 ${width} ${height}`);
      for (const [id, node] of nodes) {
        if (!visibleIds.has(id)) {
          node.remove();
          nodes.delete(id);
        }
      }
      for (const { signal, x, y } of projected) {
        const tag = signal.shape === "circle" ? "circle" : signal.shape === "text" ? "text" : "path";
        let node = nodes.get(signal.id);
        if (node && node.localName !== tag) {
          node.remove();
          nodes.delete(signal.id);
          node = null;
        }
        if (!node) {
          node = host.ownerDocument.createElementNS("http://www.w3.org/2000/svg", tag);
          nodes.set(signal.id, node);
          svg.append(node);
        }
        setAttribute(node, "data-marker-id", signal.id);
        setAttribute(node, "data-marker-type", signal.type);
        setAttribute(node, "data-marker-direction", signal.direction);
        setAttribute(node, "transform", `translate(${x} ${y})`);
        setAttribute(node, "fill", signal.color);
        if (signal.shape === "circle") setAttribute(node, "r", String(signal.size / 2));
        else if (signal.shape === "text") {
          setAttribute(node, "font-size", String(signal.size));
          setAttribute(node, "font-weight", "700");
          setAttribute(node, "font-family", "Arial, sans-serif");
          setAttribute(node, "text-anchor", "middle");
          setAttribute(node, "dominant-baseline", "hanging");
          if (node.textContent !== signal.text) node.textContent = signal.text;
        } else {
          setAttribute(node, "d", signal.pathData);
        }
      }
      if (svg.style.visibility !== "visible") svg.style.visibility = "visible";
      visibleMarkers = projected.length;
      renderedWidth = width;
      renderedHeight = height;
      renderedFrames += 1;
      return true;
    }
    function schedule() {
      projectionDirty = true;
      if (!svg || frame !== null || invalidated || document.hidden) return;
      const scheduledGeneration = generation;
      frameView = host.ownerDocument.defaultView;
      frame = frameView.requestAnimationFrame(() => {
        if (!svg || scheduledGeneration !== generation) return;
        frame = null;
        frameView = null;
        try {
          draw();
        } catch (error) {
          clear();
          if (onRenderError) onRenderError(error);
          else throw error;
        }
      });
    }
    function invalidate() {
      invalidated = true;
      hide();
      cancelFrame();
    }
    function dataChanged() {
      hide();
      schedule();
    }
    function visibilityChanged() {
      if (document.hidden) {
        hide();
        cancelFrame();
      } else schedule();
    }
    function subscribe(event, callback) {
      event.subscribe(owner, callback);
      subscriptions.push([event, callback]);
    }
    function install() {
      projection = readProjection();
      host = projection.container;
      svg = host.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("data-strategy-marker-overlay", "");
      svg.setAttribute("aria-hidden", "true");
      svg.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden;visibility:hidden";
      host.append(svg);
      const { series, time, price } = projection;
      for (const event of [
        time.logicalRangeChanged(),
        time.barSpacingChanged(),
        time.rightOffsetChanged(),
        price.priceRangeChanged(),
        price.modeChanged(),
        price.internalHeightChanged()
      ]) {
        subscribe(event, schedule);
      }
      subscribe(series.dataUpdated(), dataChanged);
      subscribe(chart.onIntervalChanged(), invalidate);
      subscribe(chart.onDataLoaded(), dataChanged);
      observer = new host.ownerDocument.defaultView.ResizeObserver(schedule);
      observer.observe(host);
      document.addEventListener("visibilitychange", visibilityChanged);
    }
    return Object.freeze({
      render(nextSignals, { isCurrent }) {
        try {
          if (!Array.isArray(nextSignals) || nextSignals.length > maxMarkers) {
            throw new Error("TradingView overlay marker collection is invalid");
          }
          if (typeof isCurrent !== "function") throw new Error("TradingView overlay current-target validator is unavailable");
          const ids = /* @__PURE__ */ new Set();
          for (const marker of nextSignals) {
            if (!marker || typeof marker.id !== "string" || !marker.id || ids.has(marker.id) || !Number.isInteger(marker.time) || !Number.isFinite(marker.price) || !["circle", "arrow_up", "arrow_down", "text"].includes(marker.shape) || typeof marker.color !== "string" || !/^#[0-9a-f]{6}$/i.test(marker.color) || !Number.isFinite(marker.size) || marker.size <= 0 || typeof marker.type !== "string" || !marker.type || !["bearish", "bullish"].includes(marker.direction)) {
              throw new Error("TradingView overlay marker contract is invalid");
            }
            if (marker.shape === "text" ? marker.anchor !== "top" || typeof marker.text !== "string" || !marker.text : marker.shape === "circle" ? marker.anchor !== "center" : !["tip", "center"].includes(marker.anchor)) {
              throw new Error("TradingView overlay marker style is invalid");
            }
            ids.add(marker.id);
          }
          validateCurrent = isCurrent;
          if (!current() || !canMutate()) {
            hide();
            return false;
          }
          if (!svg) install();
          signals = nextSignals.map((marker) => {
            if (marker.shape !== "arrow_up" && marker.shape !== "arrow_down") return { ...marker };
            const sign = marker.shape === "arrow_up" ? 1 : -1;
            const scale = marker.size / 18;
            const centerShift = marker.anchor === "center" ? -sign * marker.size / 2 : 0;
            const points = [[0, 0], [-6, 8], [-2, 8], [-2, 18], [2, 18], [2, 8], [6, 8]];
            const path = points.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x * scale} ${sign * y * scale + centerShift}`).join(" ");
            return { ...marker, pathData: `${path} Z` };
          });
          projectionDirty = true;
          return draw();
        } catch (error) {
          clear();
          throw error;
        }
      },
      /** Rechecks the retained snapshot; changed caller inputs must go through render. */
      reconcile({ isCurrent }) {
        try {
          if (typeof isCurrent !== "function") throw new Error("TradingView overlay current-target validator is unavailable");
          validateCurrent = isCurrent;
          return svg ? draw() : false;
        } catch (error) {
          clear();
          throw error;
        }
      },
      clear,
      updateText(id, text) {
        if (typeof id !== "string" || typeof text !== "string" || !text) throw new Error("TradingView overlay text update is invalid");
        const marker = signals.find((candidate) => candidate.id === id);
        if (!marker) return false;
        if (marker.shape !== "text") throw new Error("TradingView overlay text target is invalid");
        marker.text = text;
        const node = nodes.get(id);
        if (node && node.textContent !== text) node.textContent = text;
        return true;
      },
      remove(ids) {
        if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) throw new Error("TradingView overlay removal IDs are invalid");
        const removed = new Set(ids);
        signals = signals.filter((signal) => !removed.has(signal.id));
        for (const id of removed) {
          nodes.get(id)?.remove();
          nodes.delete(id);
        }
        visibleMarkers = svg?.style.visibility === "visible" ? nodes.size : 0;
      },
      get size() {
        return signals.length;
      },
      get overlayStats() {
        return {
          renderedFrames,
          visibleMarkers,
          signalCount: signals.length,
          attached: svg !== null,
          pendingFrame: frame !== null,
          subscriptions: subscriptions.length
        };
      }
    });
  }

  // src/binance-strategy29-bollinger/dom/tradingview-bearish-alerts.js
  var MAX_BOLLINGER_MARKERS_PER_DIRECTION = 1e3;
  var MAX_BOLLINGER_MARKERS = MAX_BOLLINGER_MARKERS_PER_DIRECTION * 2;
  function routeSymbolFromChartSymbol(value) {
    return String(value || "").split("@", 1)[0];
  }
  function assertChartContract(chart) {
    for (const method of [
      "dataReady",
      "exportData",
      "hasModel",
      "onDataLoaded",
      "onIntervalChanged",
      "resolution",
      "symbol"
    ]) {
      if (typeof chart?.[method] !== "function") {
        throw new Error(`TradingView Bollinger alert method is unavailable: ${method}`);
      }
    }
  }
  function tradingViewResolutionToSeconds(resolution) {
    const value = String(resolution || "").toUpperCase();
    const units = [
      { pattern: /^(\d+)S$/, seconds: 1 },
      { pattern: /^(\d+)$/, seconds: 60 },
      { pattern: /^(\d+)H$/, seconds: 60 * 60 },
      { pattern: /^(\d+)D$/, seconds: 24 * 60 * 60 },
      { pattern: /^(\d+)W$/, seconds: 7 * 24 * 60 * 60 }
    ];
    for (const { pattern, seconds } of units) {
      const match = value.match(pattern);
      if (!match) continue;
      const count = Number(match[1]);
      if (Number.isSafeInteger(count) && count > 0) return count * seconds;
    }
    throw new Error(`TradingView Bollinger alert resolution is unsupported: ${resolution}`);
  }
  function createBollingerIntervalSession(chart) {
    const intervalChanged = chart.onIntervalChanged();
    const dataLoaded = chart.onDataLoaded();
    for (const subscription of [intervalChanged, dataLoaded]) {
      if (typeof subscription?.subscribe !== "function" || typeof subscription.unsubscribe !== "function") {
        throw new Error("TradingView Bollinger interval subscription is unavailable");
      }
    }
    let revision = 0;
    let disposed = false;
    let awaitingData = !isTradingViewChartDataLoaded(chart);
    const owner = {};
    function invalidate() {
      revision += 1;
      awaitingData = true;
    }
    function complete() {
      awaitingData = false;
    }
    intervalChanged.subscribe(owner, invalidate);
    dataLoaded.subscribe(owner, complete);
    return Object.freeze({
      get revision() {
        return revision;
      },
      isCurrent(candidate) {
        return !disposed && !awaitingData && candidate === revision && isTradingViewChartDataLoaded(chart);
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        revision += 1;
        intervalChanged.unsubscribe(owner, invalidate);
        dataLoaded.unsubscribe(owner, complete);
      }
    });
  }
  function findBearishBollingerChartTarget(document, expectedRouteSymbol) {
    const baseTarget = findBinanceTradingViewTarget(document);
    if (!baseTarget) return null;
    const chart = baseTarget.tradingViewApi.activeChart?.();
    if (!chart) return null;
    assertChartContract(chart);
    if (!chart.hasModel()) return null;
    const resolution = chart.resolution();
    const resolutionSeconds = tradingViewResolutionToSeconds(resolution);
    const routeSymbol = routeSymbolFromChartSymbol(chart.symbol());
    if (routeSymbol !== expectedRouteSymbol) {
      throw new Error(
        `TradingView Bollinger alert symbol mismatch: expected ${expectedRouteSymbol}, received ${routeSymbol}`
      );
    }
    return {
      ...baseTarget,
      chart,
      resolution,
      resolutionSeconds,
      routeSymbol
    };
  }
  function isBearishBollingerChartTargetCurrent(document, target) {
    const baseTarget = findBinanceTradingViewTarget(document);
    if (!baseTarget) return false;
    const chart = baseTarget.tradingViewApi.activeChart?.();
    if (!chart) return false;
    assertChartContract(chart);
    if (!chart.hasModel()) return false;
    return baseTarget.chartRoot === target.chartRoot && baseTarget.tradingViewApi === target.tradingViewApi && chart === target.chart && chart.resolution() === target.resolution && routeSymbolFromChartSymbol(chart.symbol()) === target.routeSymbol;
  }
  function assertExportSchema(schema) {
    if (!Array.isArray(schema)) throw new Error("TradingView Bollinger alert export schema is invalid");
    const fields = schema.map((column) => column.plotTitle || column.type);
    const expected = ["time", "open", "high", "low", "close"];
    if (fields.length !== expected.length || fields.some((field, index) => field !== expected[index])) {
      throw new Error(`TradingView Bollinger alert export schema mismatch: ${fields.join(",")}`);
    }
  }
  function parseExportRow(row, index) {
    if (!row || typeof row !== "object") {
      throw new Error(`TradingView Bollinger alert export row ${index} is invalid`);
    }
    const bar = {
      time: row[0],
      open: row[1],
      high: row[2],
      low: row[3],
      close: row[4]
    };
    if (!Number.isInteger(bar.time)) {
      throw new Error(`TradingView Bollinger alert export time ${index} is invalid`);
    }
    for (const field of ["open", "high", "low", "close"]) {
      if (!Number.isFinite(bar[field])) {
        throw new Error(`TradingView Bollinger alert export ${field} ${index} is invalid`);
      }
    }
    return bar;
  }
  function parseClosedTradingViewBars(exported, { resolutionSeconds, observedAtSeconds, resolution }) {
    if (!Number.isSafeInteger(resolutionSeconds) || resolutionSeconds < 1) {
      throw new Error("TradingView Bollinger alert resolution seconds are invalid");
    }
    if (!Number.isFinite(observedAtSeconds)) {
      throw new Error("TradingView Bollinger alert observation time is invalid");
    }
    assertExportSchema(exported?.schema);
    if (!Array.isArray(exported.data)) {
      throw new Error("TradingView Bollinger alert export data is invalid");
    }
    const bars = exported.data.map(parseExportRow);
    const gridSeconds = Math.min(resolutionSeconds, 86400);
    for (const [index, bar] of bars.entries()) {
      if (bar.time % gridSeconds !== 0 || String(resolution).toUpperCase().endsWith("W") && new Date(bar.time * 1e3).getUTCDay() !== 1) {
        throw new TradingViewBarSnapshotInconsistentError(
          `TradingView Bollinger alert export interval grid is invalid at ${index}`
        );
      }
    }
    for (let index = 1; index < bars.length; index += 1) {
      if (bars[index].time <= bars[index - 1].time) {
        throw new TradingViewBarSnapshotInconsistentError(
          `TradingView Bollinger alert export order is invalid at ${index}`
        );
      }
      if ((bars[index].time - bars[index - 1].time) % resolutionSeconds !== 0) {
        throw new TradingViewBarSnapshotInconsistentError(
          `TradingView Bollinger alert export interval spacing is invalid at ${index}`
        );
      }
    }
    return bars.filter((bar) => bar.time + resolutionSeconds <= observedAtSeconds);
  }
  function buildClosedBarsWindowKey(bars) {
    if (!Array.isArray(bars) || bars.length === 0) {
      throw new Error("TradingView Bollinger alert closed-bar window is empty");
    }
    return `${bars.length}:${bars[0].time}:${bars.at(-1).time}`;
  }
  function writeClosedBarToSnapshot(values, offset, bar, index) {
    if (!bar || typeof bar !== "object") {
      throw new Error(`TradingView Bollinger closed bar ${index} is invalid`);
    }
    if (!Number.isInteger(bar.time)) {
      throw new Error(`TradingView Bollinger closed bar time ${index} is invalid`);
    }
    const fields = ["open", "high", "low", "close"];
    for (const field of fields) {
      if (!Number.isFinite(bar[field])) {
        throw new Error(`TradingView Bollinger closed bar ${field} ${index} is invalid`);
      }
    }
    values[offset] = bar.time;
    values[offset + 1] = bar.open;
    values[offset + 2] = bar.high;
    values[offset + 3] = bar.low;
    values[offset + 4] = bar.close;
  }
  function buildClosedBarsContentSnapshot(bars) {
    const windowKey = buildClosedBarsWindowKey(bars);
    const values = new Float64Array(bars.length * 5);
    for (let index = 0; index < bars.length; index += 1) {
      writeClosedBarToSnapshot(values, index * 5, bars[index], index);
    }
    return { windowKey, values };
  }
  function matchesClosedBarsContentSnapshot(bars, snapshot) {
    if (!snapshot || typeof snapshot !== "object" || typeof snapshot.windowKey !== "string" || !(snapshot.values instanceof Float64Array)) {
      throw new Error("TradingView Bollinger closed-bar snapshot is invalid");
    }
    if (buildClosedBarsWindowKey(bars) !== snapshot.windowKey) return false;
    if (snapshot.values.length !== bars.length * 5) return false;
    const candidate = new Float64Array(5);
    for (let index = 0; index < bars.length; index += 1) {
      writeClosedBarToSnapshot(candidate, 0, bars[index], index);
      const offset = index * 5;
      for (let fieldIndex = 0; fieldIndex < candidate.length; fieldIndex += 1) {
        if (!Object.is(snapshot.values[offset + fieldIndex], candidate[fieldIndex])) return false;
      }
    }
    return true;
  }
  async function reconcileBearishBollingerAlertWindow({
    bars,
    cachedWindowKey,
    cachedContentSnapshot = null,
    cachedSignals,
    detectSignals,
    renderSignals
  }) {
    if (typeof detectSignals !== "function") {
      throw new Error("TradingView Bollinger alert detector is unavailable");
    }
    if (typeof renderSignals !== "function") {
      throw new Error("TradingView Bollinger alert renderer is unavailable");
    }
    const closedBarsWindowKey = buildClosedBarsWindowKey(bars);
    const contentUnchanged = closedBarsWindowKey === cachedWindowKey && cachedContentSnapshot !== null && matchesClosedBarsContentSnapshot(bars, cachedContentSnapshot);
    const signals = contentUnchanged ? cachedSignals : detectSignals(bars);
    if (!Array.isArray(signals)) {
      throw new Error("Bollinger signal cache is invalid");
    }
    const rendered = await renderSignals(signals, { contentUnchanged });
    if (typeof rendered !== "boolean") {
      throw new Error("TradingView Bollinger alert render result is invalid");
    }
    return {
      rendered,
      closedBarsWindowKey,
      closedBarsContentSnapshot: contentUnchanged ? cachedContentSnapshot : buildClosedBarsContentSnapshot(bars),
      signals
    };
  }
  async function exportClosedTradingViewBars(target, session, observedAtMs = Date.now()) {
    const revision = session.revision;
    const isCurrent = () => session.isCurrent(revision) && target.chart.resolution() === target.resolution && routeSymbolFromChartSymbol(target.chart.symbol()) === target.routeSymbol;
    if (!isCurrent()) return null;
    const exported = await target.chart.exportData({ includedStudies: [] });
    if (!isCurrent()) return null;
    return parseClosedTradingViewBars(exported, {
      resolutionSeconds: target.resolutionSeconds,
      resolution: target.resolution,
      observedAtSeconds: observedAtMs / 1e3
    });
  }
  function normalizeSignal(signal, index, defaultDirection) {
    if (!signal || typeof signal !== "object") {
      throw new Error(`TradingView Bollinger alert signal ${index} is invalid`);
    }
    if (typeof signal.id !== "string" || signal.id.length === 0) {
      throw new Error(`TradingView Bollinger alert signal ${index} id is invalid`);
    }
    const direction = signal.direction === void 0 ? defaultDirection : signal.direction;
    if (direction !== "bearish" && direction !== "bullish") {
      throw new Error(`TradingView Bollinger alert signal ${index} direction is invalid: ${direction}`);
    }
    return signal.direction === direction ? signal : { ...signal, direction };
  }
  function createMarkerLayer(target, defaultDirection, options) {
    const overlay = createChartMarkerOverlay(target, { ...options, maxMarkers: MAX_BOLLINGER_MARKERS });
    return Object.freeze({
      async render(nextSignals, { isCurrent }) {
        try {
          if (!Array.isArray(nextSignals)) throw new Error("TradingView Bollinger alert signals are invalid");
          if (nextSignals.length > MAX_BOLLINGER_MARKERS) {
            throw new Error(`TradingView Bollinger alert marker limit exceeded: ${nextSignals.length}`);
          }
          if (typeof isCurrent !== "function") {
            throw new Error("TradingView Bollinger alert current-target validator is unavailable");
          }
          const normalized = nextSignals.map((signal, index) => normalizeSignal(signal, index, defaultDirection));
          const counts = { bearish: 0, bullish: 0 }, ids = /* @__PURE__ */ new Set();
          for (const signal of normalized) {
            if (!Number.isInteger(signal.time) || !Number.isFinite(signal.markerPrice)) {
              throw new Error("TradingView Bollinger alert signal point is invalid");
            }
            if (!["warning", "confirmed", "reversal"].includes(signal.type)) {
              throw new Error(`TradingView Bollinger alert signal type is invalid: ${signal.type}`);
            }
            if (ids.has(signal.id)) throw new Error(`TradingView Bollinger alert duplicate signal id: ${signal.id}`);
            ids.add(signal.id);
            counts[signal.direction] += 1;
            if (counts[signal.direction] > MAX_BOLLINGER_MARKERS_PER_DIRECTION) {
              throw new Error(`TradingView Bollinger alert ${signal.direction} marker limit exceeded: ${counts[signal.direction]}`);
            }
          }
          const markers = normalized.map((signal) => {
            const bullish = signal.direction === "bullish";
            const up = signal.type === "reversal" ? !bullish : bullish;
            const circle = signal.type === "warning";
            return {
              id: signal.id,
              time: signal.time,
              price: signal.markerPrice,
              shape: circle ? "circle" : up ? "arrow_up" : "arrow_down",
              color: (circle ? bullish : up) ? "#0ECB81" : "#F6465D",
              size: circle ? 10 : 18,
              anchor: circle ? "center" : "tip",
              type: signal.type,
              direction: signal.direction
            };
          });
          return overlay.render(markers, { isCurrent });
        } catch (error) {
          overlay.clear();
          throw error;
        }
      },
      reconcile: overlay.reconcile,
      clear: overlay.clear,
      get size() {
        return overlay.size;
      },
      get overlayStats() {
        return overlay.overlayStats;
      }
    });
  }
  function createBollingerMarkerLayer(target, options) {
    return createMarkerLayer(target, void 0, options);
  }

  // src/binance-strategy29-bollinger/monitor.js
  function createBollingerMonitor({
    document,
    getCurrentSymbol,
    isFuturesTradingPage,
    isTradingViewDrawingMutationBusy,
    err,
    warn
  }) {
    let bearishBollingerAlertTask = null;
    let bearishBollingerAlertContext = null;
    let bollingerIntervalSession = null;
    let lastLocalFailure = null;
    const retiredBollingerLayers = /* @__PURE__ */ new Set();
    function clearBearishBollingerAlertContext() {
      if (bearishBollingerAlertContext) {
        retiredBollingerLayers.add(bearishBollingerAlertContext.layer);
        bearishBollingerAlertContext = null;
      }
      return clearRetiredBollingerLayers();
    }
    function clearRetiredBollingerLayers() {
      for (const layer of retiredBollingerLayers) {
        if (layer.clear()) retiredBollingerLayers.delete(layer);
      }
      return retiredBollingerLayers.size === 0;
    }
    function disposeBollingerIntervalSession() {
      if (bollingerIntervalSession) {
        bollingerIntervalSession.session.dispose();
        bollingerIntervalSession = null;
      }
    }
    function isBearishBollingerAlertContextCurrent(context) {
      return bearishBollingerAlertContext === context && !context.failed && context.intervalSession === bollingerIntervalSession?.session && context.intervalSession.isCurrent(context.intervalRevision) && !document.hidden && isFuturesTradingPage() && !isTradingViewDrawingMutationBusy() && getCurrentSymbol() === context.routeSymbol && isBearishBollingerChartTargetCurrent(document, context.target);
    }
    async function synchronizeBearishBollingerAlerts() {
      if (document.hidden || !isFuturesTradingPage()) return;
      const routeSymbol = getCurrentSymbol();
      if (!routeSymbol) return;
      let target;
      try {
        target = findBearishBollingerChartTarget(document, routeSymbol);
      } catch (error) {
        disposeBollingerIntervalSession();
        clearBearishBollingerAlertContext();
        err("Bollinger chart lookup failed for this sample:", error);
        return;
      }
      if (!target) {
        disposeBollingerIntervalSession();
        clearBearishBollingerAlertContext();
        return;
      }
      if (!bollingerIntervalSession || bollingerIntervalSession.chart !== target.chart || bollingerIntervalSession.routeSymbol !== routeSymbol) {
        disposeBollingerIntervalSession();
        bollingerIntervalSession = {
          chart: target.chart,
          routeSymbol,
          session: createBollingerIntervalSession(target.chart)
        };
      }
      const intervalSession = bollingerIntervalSession.session;
      const contextMatches = bearishBollingerAlertContext && bearishBollingerAlertContext.target.chart === target.chart && bearishBollingerAlertContext.target.chartRoot === target.chartRoot && bearishBollingerAlertContext.target.tradingViewApi === target.tradingViewApi && bearishBollingerAlertContext.routeSymbol === routeSymbol && bearishBollingerAlertContext.resolution === target.resolution && bearishBollingerAlertContext.intervalSession === intervalSession && bearishBollingerAlertContext.intervalRevision === intervalSession.revision;
      if (!contextMatches) {
        if (!clearBearishBollingerAlertContext()) return;
        if (!intervalSession.isCurrent(intervalSession.revision) || isTradingViewDrawingMutationBusy()) return;
        const nextContext = {
          routeSymbol,
          resolution: target.resolution,
          intervalSession,
          intervalRevision: intervalSession.revision,
          target,
          layer: createBollingerMarkerLayer(target, {
            canMutate: () => !isTradingViewDrawingMutationBusy(),
            onRenderError: (error) => handleFailure(nextContext, error, "render")
          }),
          detector: createIncrementalBollingerSignalDetector(),
          failed: false,
          failureMessage: null,
          cleanupPending: false,
          lastProcessedClosedBarsWindowKey: null,
          lastProcessedClosedBarsContentSnapshot: null,
          lastProcessedSignals: null,
          layerMatchesCachedSignals: false
        };
        bearishBollingerAlertContext = nextContext;
      }
      if (isTradingViewDrawingMutationBusy() || !clearRetiredBollingerLayers()) return;
      const context = bearishBollingerAlertContext;
      if (context.cleanupPending) {
        context.layer.clear();
        context.cleanupPending = false;
      }
      if (context.failed || bearishBollingerAlertTask) return;
      let stage = "export";
      const task = (async () => {
        const bars = await exportClosedTradingViewBars(context.target, context.intervalSession);
        if (!bars || !isBearishBollingerAlertContextCurrent(context)) return;
        if (bars.length === 0) return;
        stage = "reconcile";
        const result = await reconcileBearishBollingerAlertWindow({
          bars,
          cachedWindowKey: context.lastProcessedClosedBarsWindowKey,
          cachedContentSnapshot: context.lastProcessedClosedBarsContentSnapshot,
          cachedSignals: context.lastProcessedSignals,
          detectSignals: (bars2) => {
            stage = "detect";
            const signals = context.detector.detect(bars2);
            stage = "reconcile";
            return signals;
          },
          renderSignals: async (signals, { contentUnchanged }) => {
            stage = "render";
            const options = {
              isCurrent: () => isBearishBollingerAlertContextCurrent(context)
            };
            const canReconcile = contentUnchanged && context.layerMatchesCachedSignals;
            context.layerMatchesCachedSignals = false;
            const rendered = await (canReconcile ? context.layer.reconcile(options) : context.layer.render(signals, options));
            stage = "reconcile";
            return rendered;
          }
        });
        if (result.rendered && isBearishBollingerAlertContextCurrent(context)) {
          context.lastProcessedClosedBarsWindowKey = result.closedBarsWindowKey;
          context.lastProcessedClosedBarsContentSnapshot = result.closedBarsContentSnapshot;
          context.lastProcessedSignals = result.signals;
          context.layerMatchesCachedSignals = true;
        }
      })();
      bearishBollingerAlertTask = task;
      task.catch((error) => handleFailure(context, error, stage)).finally(() => {
        if (bearishBollingerAlertTask === task) bearishBollingerAlertTask = null;
      });
    }
    function handleFailure(context, error, stage) {
      if (bearishBollingerAlertContext !== context || context.intervalSession !== bollingerIntervalSession?.session || context.intervalRevision !== context.intervalSession.revision) return;
      let failureKind;
      let classificationFailed = false;
      try {
        failureKind = applyBollingerAlertTaskFailure(context, error);
      } catch {
        classificationFailed = true;
        context.failed = true;
        context.cleanupPending = true;
        failureKind = "fatal";
      }
      if (failureKind === "retry") {
        warn("布林带形态预警本轮快照不一致，保留现有标记并等待下一次采样:", error);
        return;
      }
      const details = { name: null, message: null };
      const unreadableFields = [];
      for (const [key, limit] of [["name", 64], ["message", 512]]) {
        try {
          const value = key === "message" && typeof error === "string" ? error : error?.[key];
          details[key] = typeof value === "string" ? value.slice(0, limit) : null;
        } catch {
          unreadableFields.push(key);
        }
      }
      context.failureMessage = details.message ?? details.name ?? (error === null ? "null" : typeof error);
      lastLocalFailure = Object.freeze({
        thrownType: error === null ? "null" : typeof error,
        classificationFailed,
        ...details,
        unreadableFields: Object.freeze(unreadableFields),
        stage,
        routeSymbol: context.routeSymbol,
        resolution: context.resolution,
        cachedSignalCount: context.lastProcessedSignals === null ? null : context.lastProcessedSignals.length,
        layerSizeBeforeCleanup: context.layer.size,
        sessionRevision: context.intervalSession.revision,
        contextIntervalRevision: context.intervalRevision
      });
      context.layer.clear();
      context.cleanupPending = false;
      err("布林带形态预警已停止:", error);
    }
    function stopBearishBollingerAlertMonitor() {
      disposeBollingerIntervalSession();
      clearBearishBollingerAlertContext();
    }
    function getBollingerAlertDiagnostics() {
      const context = bearishBollingerAlertContext;
      const session = bollingerIntervalSession?.session || null;
      const chart = bollingerIntervalSession?.chart || context?.target.chart || null;
      const nativeModelReady = chart ? chart.hasModel() : null;
      return {
        taskPending: bearishBollingerAlertTask !== null,
        contextPresent: context !== null,
        failed: context ? context.failed : null,
        lastLocalFailure,
        cleanupPending: context ? context.cleanupPending : null,
        cachedSignalCount: context?.lastProcessedSignals === null || !context ? null : context.lastProcessedSignals.length,
        layerSize: context ? context.layer.size : null,
        lastAnalyzedBarCount: context ? context.detector.lastAnalyzedBarCount : null,
        markerOverlayStats: context ? context.layer.overlayStats : null,
        retiredCount: retiredBollingerLayers.size,
        sessionPresent: session !== null,
        sessionRevision: session ? session.revision : null,
        contextIntervalRevision: context ? context.intervalRevision : null,
        sessionMatchesContext: context && session ? context.intervalSession === session : null,
        sessionCurrent: session && nativeModelReady ? session.isCurrent(session.revision) : null,
        nativeModelReady,
        nativeDataReady: nativeModelReady ? isTradingViewChartDataLoaded(chart) : null,
        mutationBlocked: isTradingViewDrawingMutationBusy()
      };
    }
    return Object.freeze({
      tick: synchronizeBearishBollingerAlerts,
      stop: stopBearishBollingerAlertMonitor,
      get diagnostics() {
        return getBollingerAlertDiagnostics();
      },
      /** Why the current chart context stopped, or null while it is running or absent. */
      get chartFailure() {
        return bearishBollingerAlertContext?.failureMessage ?? null;
      }
    });
  }

  // src/shared/chart-mutation-owners.js
  var OWNER_SLOT = Symbol.for("jh-userscripts.chart-mutation-owners");
  var VERSION = 1;
  function existingOwners(view) {
    const record = view[OWNER_SLOT];
    if (record === void 0) return null;
    if (typeof view?.Map !== "function" || record.version !== VERSION || !(record.predicates instanceof view.Map)) {
      throw new Error("Incompatible chart mutation protocol; update both scripts and reload");
    }
    return record.predicates;
  }
  function isChartMutationBlocked(view) {
    const registry = existingOwners(view);
    if (registry === null) return false;
    for (const predicate of registry.values()) {
      const blocked = predicate();
      if (typeof blocked !== "boolean") throw new Error("Chart mutation owner must return a boolean");
      if (blocked) return true;
    }
    return false;
  }

  // src/shared/binance-symbol.js
  var BINANCE_SYMBOL_CHARACTERS = "\\p{L}\\p{N}_";
  var SYMBOL_PATTERN = new RegExp(`^[${BINANCE_SYMBOL_CHARACTERS}]+$`, "u");

  // src/shared/binance-futures-route.js
  var FUTURES_TRADING_PATH_RE = /^\/(?:[a-z]{2}(?:-[A-Za-z]{2})?\/)?futures\/([^/]+)\/?$/;
  var TRADING_SYMBOL_RE = new RegExp(`^[${BINANCE_SYMBOL_CHARACTERS}]+(?:USDT|USDC)$`, "iu");
  function parseFuturesTradingSymbolFromPathname(pathname) {
    const normalized = String(pathname || "").split(/[?#]/, 1)[0];
    const match = normalized.match(FUTURES_TRADING_PATH_RE);
    if (!match || match[0] !== normalized) return null;
    let symbol;
    try {
      symbol = decodeURIComponent(match[1]);
    } catch (error) {
      if (error instanceof URIError) return null;
      throw error;
    }
    const symbolMatch = symbol.match(TRADING_SYMBOL_RE);
    return symbolMatch && symbolMatch[0] === symbol ? symbol.toUpperCase() : null;
  }
  function isFuturesTradingPathname(pathname) {
    return Boolean(parseFuturesTradingSymbolFromPathname(pathname));
  }

  // src/shared/spa-route-change.js
  var ROUTE_CHANGE_EVENT = "jh-userscripts:spa-route-change";
  var ROUTE_PATCH_MARKER = Symbol.for("jh-userscripts.spa-route-change-patched");
  var ROUTE_DISPATCH_STATE = Symbol.for("jh-userscripts.spa-route-change-dispatch");
  function dispatchRouteChange(view) {
    const href = view.location.href;
    if (view[ROUTE_DISPATCH_STATE]?.href === href) return;
    const state = { href };
    view[ROUTE_DISPATCH_STATE] = state;
    view.dispatchEvent(new view.Event(ROUTE_CHANGE_EVENT));
    view.queueMicrotask(() => {
      if (view[ROUTE_DISPATCH_STATE] === state) delete view[ROUTE_DISPATCH_STATE];
    });
  }
  function patchHistoryMethod(view, methodName) {
    const current = view.history[methodName];
    if (current[ROUTE_PATCH_MARKER]) return;
    function routeAwareHistoryMethod(...args) {
      const previousHref = view.location.href;
      const result = Reflect.apply(current, this, args);
      if (view.location.href !== previousHref) dispatchRouteChange(view);
      return result;
    }
    Object.defineProperty(routeAwareHistoryMethod, ROUTE_PATCH_MARKER, { value: true });
    view.history[methodName] = routeAwareHistoryMethod;
  }
  function ensureSpaRouteChangePatched(view) {
    if (!view?.history) throw new Error("SPA route patch requires a window");
    patchHistoryMethod(view, "pushState");
    patchHistoryMethod(view, "replaceState");
  }
  function installSpaRouteChangeListener(view, listener) {
    if (!view?.history || typeof listener !== "function") {
      throw new Error("SPA route listener requires a window and callback");
    }
    ensureSpaRouteChangePatched(view);
    view.addEventListener(ROUTE_CHANGE_EVENT, listener);
    view.addEventListener("popstate", listener);
    view.addEventListener("hashchange", listener);
    return () => {
      view.removeEventListener(ROUTE_CHANGE_EVENT, listener);
      view.removeEventListener("popstate", listener);
      view.removeEventListener("hashchange", listener);
    };
  }

  // src/shared/canonical-symbol.js
  var CANONICAL_SYMBOL_PATTERN = /^([\p{L}\p{N}]+)\/USDT:USDT$/u;
  var ROUTE_SYMBOL_PATTERN = /^([\p{L}\p{N}]+)USDT$/u;
  function isCanonicalUsdtSymbol(value) {
    if (typeof value !== "string") return false;
    const match = value.match(CANONICAL_SYMBOL_PATTERN);
    return Boolean(match && match[0] === value && match[1] === match[1].toUpperCase());
  }
  function usdtRouteToCanonical(value) {
    const match = typeof value === "string" && value.match(ROUTE_SYMBOL_PATTERN);
    if (!match || match[0] !== value || match[1] !== match[1].toUpperCase()) {
      throw new TypeError("Invalid Binance futures route symbol");
    }
    return `${match[1]}/USDT:USDT`;
  }

  // src/binance-strategy29-bollinger/core/remote-summary-contract.js
  var STRATEGY29_SCHEMA_VERSION = 1;
  var STRATEGY29_API_SPEC_VERSION = "29_2_spec_v4";
  var STRATEGY29_EVENT_SPEC_VERSION = "29_2_spec_v2";
  var STRATEGY29_REFERENCE_SHA256 = "eece8cf16e58340910587962f3bfbb19acb72155c09a52b4b6c0570cc979ef8d";
  var STRATEGY29_TIMEFRAMES = Object.freeze(["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "8h", "12h", "1d", "1w"]);
  var STRATEGY29_RECENT_EVENTS_PER_TIMEFRAME = 3;
  var TIMEFRAMES = new Set(STRATEGY29_TIMEFRAMES);
  function compareStrategy29Timeframes(left, right) {
    const leftIndex = STRATEGY29_TIMEFRAMES.indexOf(left);
    const rightIndex = STRATEGY29_TIMEFRAMES.indexOf(right);
    if (leftIndex < 0 || rightIndex < 0) throw new TypeError("Strategy29 timeframe is invalid");
    return leftIndex - rightIndex;
  }
  var UNIT_STATUSES = /* @__PURE__ */ new Set(["warming", "ready", "stale", "insufficient_history", "data_gap", "failed"]);
  var DIRECTIONS = /* @__PURE__ */ new Set(["bearish", "bullish"]);
  var SIGNAL_TYPES = /* @__PURE__ */ new Set(["warning", "confirmed", "reversal"]);
  var SIGNAL_SIDES = /* @__PURE__ */ new Set(["short", "long"]);
  var ORIGINS = /* @__PURE__ */ new Set(["historical", "catch_up", "live"]);
  var DELIVERY_STATES = /* @__PURE__ */ new Set(["pending", "sending", "sent", "unknown", "expired", "failed"]);
  var DELIVERY_COUNT_KEYS = ["pending", "sending", "sent", "unknown", "expired", "failed"];
  var STATUS_KEYS = ["schema_version", "spec_version", "observed_at_ms", "universe", "units", "delivery_counts"];
  var UNIVERSE_KEYS = [
    "source_monitor",
    "generation",
    "refresh_status",
    "reason",
    "selected_markets",
    "configured_timeframes",
    "selected_unit_count",
    "ready_unit_count",
    "pending_unit_count",
    "refreshed_at_ms",
    "last_successful_refreshed_at_ms",
    "last_success_age_seconds",
    "last_refresh_error_at_ms",
    "selection_expires_at_ms"
  ];
  var UNIVERSE_STATES = /* @__PURE__ */ new Set(["fresh", "stale_if_error", "fail_closed"]);
  var UNIVERSE_REASONS = {
    fresh: /* @__PURE__ */ new Set(["current"]),
    stale_if_error: /* @__PURE__ */ new Set(["using_stale_selection_after_refresh_error"]),
    fail_closed: /* @__PURE__ */ new Set([
      "selection_fail_closed",
      "selection_expired_or_unusable",
      "missing_current_universe_facts",
      "incompatible_current_universe_facts"
    ])
  };
  var UNIT_KEYS = [
    "symbol",
    "timeframe",
    "status",
    "reason",
    "last_processed_open_ms",
    "last_data_at_ms",
    "last_event_id"
  ];
  var EVENTS_KEYS = ["schema_version", "spec_version", "observed_at_ms", "next_cursor", "has_more", "events"];
  var EVENT_KEYS = [
    "sequence",
    "event_id",
    "schema_version",
    "strategy_id",
    "spec_version",
    "symbol",
    "timeframe",
    "setup_direction",
    "signal_type",
    "signal_side",
    "setup_open_ms",
    "bar_open_ms",
    "bar_close_ms",
    "detected_at_ms",
    "close_price",
    "marker_price",
    "warning_open_ms",
    "warning_high",
    "warning_low",
    "origin",
    "delivery_state",
    "delivery_failure_reason"
  ];
  var EVENT_ID_PATTERN = /^[0-9a-f]{64}$/;
  function assertObject(value, name) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(`${name} must be an object`);
  }
  function assertExactKeys(value, keys, name) {
    assertObject(value, name);
    const actual = Object.keys(value).sort();
    const expected = [...keys].sort();
    if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
      throw new TypeError(`${name} must contain exact keys: ${expected.join(", ")}`);
    }
  }
  function assertInteger(value, name, { nullable = false, minimum = 0 } = {}) {
    if (nullable && value === null) return;
    if (!Number.isSafeInteger(value) || value < minimum) throw new TypeError(`${name} must be an integer >= ${minimum}`);
  }
  function assertString(value, name, { nullable = false, maximumLength = 256 } = {}) {
    if (nullable && value === null) return;
    if (typeof value !== "string" || value.length === 0) throw new TypeError(`${name} must be a non-empty string`);
    if (value.length > maximumLength) throw new TypeError(`${name} exceeds ${maximumLength} characters`);
  }
  function assertEnum(value, allowed, name, { nullable = false } = {}) {
    if (nullable && value === null) return;
    if (!allowed.has(value)) throw new TypeError(`${name} is invalid`);
  }
  function assertFiniteNumber2(value, name) {
    if (!Number.isFinite(value)) throw new TypeError(`${name} must be a finite number`);
  }
  function assertSchema(value, name) {
    if (value !== STRATEGY29_SCHEMA_VERSION) throw new TypeError(`${name} must equal ${STRATEGY29_SCHEMA_VERSION}`);
  }
  function assertCanonicalSymbol(value, name) {
    if (!isCanonicalUsdtSymbol(value)) {
      throw new TypeError(`${name} must use canonical symbol format`);
    }
  }
  function routeSymbolToCanonical(value) {
    return usdtRouteToCanonical(value);
  }
  function validateUnit(value, index) {
    const name = `status.units[${index}]`;
    assertExactKeys(value, UNIT_KEYS, name);
    assertCanonicalSymbol(value.symbol, `${name}.symbol`);
    assertEnum(value.timeframe, TIMEFRAMES, `${name}.timeframe`);
    assertEnum(value.status, UNIT_STATUSES, `${name}.status`);
    assertString(value.reason, `${name}.reason`);
    assertInteger(value.last_processed_open_ms, `${name}.last_processed_open_ms`, { nullable: true });
    assertInteger(value.last_data_at_ms, `${name}.last_data_at_ms`, { nullable: true });
    if (value.last_event_id !== null && (typeof value.last_event_id !== "string" || !EVENT_ID_PATTERN.test(value.last_event_id))) {
      throw new TypeError(`${name}.last_event_id must be null or a lowercase hexadecimal event id`);
    }
  }
  function validateUniverse(value) {
    assertExactKeys(value, UNIVERSE_KEYS, "status.universe");
    if (value.source_monitor !== "monitor29_bollinger_ma60") throw new TypeError("status.universe.source_monitor is invalid");
    assertInteger(value.generation, "status.universe.generation", { nullable: true, minimum: 1 });
    assertEnum(value.refresh_status, UNIVERSE_STATES, "status.universe.refresh_status");
    assertEnum(value.reason, UNIVERSE_REASONS[value.refresh_status], "status.universe.reason");
    for (const key of ["selected_markets", "configured_timeframes"]) {
      if (!Array.isArray(value[key]) || value[key].length > 128 || new Set(value[key]).size !== value[key].length) {
        throw new TypeError(`status.universe.${key} must be a bounded unique array`);
      }
    }
    value.selected_markets.forEach((symbol) => assertCanonicalSymbol(symbol, "status.universe.selected_markets"));
    value.configured_timeframes.forEach((timeframe) => assertEnum(timeframe, TIMEFRAMES, "status.universe.configured_timeframes"));
    for (const key of ["selected_unit_count", "ready_unit_count", "pending_unit_count"]) {
      assertInteger(value[key], `status.universe.${key}`);
      if (value[key] > 128) throw new TypeError(`status.universe.${key} exceeds the unit bound`);
    }
    if (value.ready_unit_count + value.pending_unit_count !== value.selected_unit_count || value.selected_markets.length > value.selected_unit_count) throw new TypeError("status.universe counts are inconsistent");
    if (value.refresh_status === "fail_closed" && value.selected_unit_count !== 0) throw new TypeError("status.universe unavailable selection must be empty");
    for (const key of ["refreshed_at_ms", "last_successful_refreshed_at_ms", "last_refresh_error_at_ms", "selection_expires_at_ms"]) {
      assertInteger(value[key], `status.universe.${key}`, { nullable: true });
    }
    if (value.last_success_age_seconds !== null) {
      assertFiniteNumber2(value.last_success_age_seconds, "status.universe.last_success_age_seconds");
      if (value.last_success_age_seconds < 0) throw new TypeError("status.universe last success age must be non-negative");
    }
    if (value.last_successful_refreshed_at_ms === null !== (value.last_success_age_seconds === null)) {
      throw new TypeError("status.universe last success fields are inconsistent");
    }
    const successMissing = value.last_successful_refreshed_at_ms === null;
    if (successMissing !== (value.selection_expires_at_ms === null)) {
      throw new TypeError("status.universe successful selection requires its expiry");
    }
    const absentFacts = value.reason === "missing_current_universe_facts" || value.reason === "incompatible_current_universe_facts";
    if (absentFacts) {
      if ([
        value.generation,
        value.refreshed_at_ms,
        value.last_successful_refreshed_at_ms,
        value.last_success_age_seconds,
        value.last_refresh_error_at_ms,
        value.selection_expires_at_ms
      ].some((item) => item !== null)) {
        throw new TypeError("status.universe unavailable facts must have null refresh metadata");
      }
    } else {
      if (value.generation === null || value.refreshed_at_ms === null) {
        throw new TypeError("status.universe current facts require generation and refresh time");
      }
      if (value.reason !== "selection_fail_closed" && successMissing) {
        throw new TypeError("status.universe successful selection metadata is required");
      }
      if (value.refresh_status === "fresh" && value.last_refresh_error_at_ms !== null) {
        throw new TypeError("status.universe fresh selection cannot report a refresh error");
      }
      if ((value.refresh_status === "stale_if_error" || value.reason === "selection_fail_closed") && value.last_refresh_error_at_ms === null) {
        throw new TypeError("status.universe failed refresh requires its error time");
      }
    }
  }
  function validateStrategy29StatusResponse(value, httpStatus) {
    if (httpStatus !== 200) throw new TypeError(`status response requires HTTP 200, received ${httpStatus}`);
    assertObject(value, "status response");
    assertSchema(value.schema_version, "status.schema_version");
    assertString(value.spec_version, "status.spec_version");
    assertInteger(value.observed_at_ms, "status.observed_at_ms");
    if (value.spec_version !== STRATEGY29_API_SPEC_VERSION) return {
      schema_version: value.schema_version,
      spec_version: value.spec_version,
      observed_at_ms: value.observed_at_ms
    };
    assertExactKeys(value, STATUS_KEYS, "status response");
    validateUniverse(value.universe);
    if (!Array.isArray(value.units)) throw new TypeError("status.units must be an array");
    if (value.units.length > 128) throw new TypeError("status.units exceeds the 128-unit bound");
    value.units.forEach(validateUnit);
    assertExactKeys(value.delivery_counts, DELIVERY_COUNT_KEYS, "status.delivery_counts");
    for (const key of DELIVERY_COUNT_KEYS) {
      assertInteger(value.delivery_counts[key], `status.delivery_counts.${key}`);
    }
    return value;
  }
  function expectedSignalSide(direction, signalType) {
    if (signalType === "reversal") return direction === "bearish" ? "long" : "short";
    return direction === "bearish" ? "short" : "long";
  }
  function validateEvent(value, index) {
    const name = `events.events[${index}]`;
    assertExactKeys(value, EVENT_KEYS, name);
    assertInteger(value.sequence, `${name}.sequence`, { minimum: 1 });
    if (typeof value.event_id !== "string" || !EVENT_ID_PATTERN.test(value.event_id)) {
      throw new TypeError(`${name}.event_id must be a lowercase hexadecimal event id`);
    }
    assertSchema(value.schema_version, `${name}.schema_version`);
    if (value.strategy_id !== "29") throw new TypeError(`${name}.strategy_id must equal 29`);
    if (value.spec_version !== STRATEGY29_EVENT_SPEC_VERSION) {
      throw new TypeError(`${name}.spec_version must equal ${STRATEGY29_EVENT_SPEC_VERSION}`);
    }
    assertCanonicalSymbol(value.symbol, `${name}.symbol`);
    assertEnum(value.timeframe, TIMEFRAMES, `${name}.timeframe`);
    assertEnum(value.setup_direction, DIRECTIONS, `${name}.setup_direction`);
    assertEnum(value.signal_type, SIGNAL_TYPES, `${name}.signal_type`);
    assertEnum(value.signal_side, SIGNAL_SIDES, `${name}.signal_side`);
    if (value.signal_side !== expectedSignalSide(value.setup_direction, value.signal_type)) {
      throw new TypeError(`${name}.signal_side does not match direction and signal type`);
    }
    for (const field of ["setup_open_ms", "bar_open_ms", "bar_close_ms", "detected_at_ms", "warning_open_ms"]) {
      assertInteger(value[field], `${name}.${field}`);
    }
    if (value.bar_close_ms <= value.bar_open_ms) throw new TypeError(`${name}.bar_close_ms must follow bar_open_ms`);
    for (const field of ["close_price", "marker_price", "warning_high", "warning_low"]) {
      assertFiniteNumber2(value[field], `${name}.${field}`);
    }
    if (value.warning_high < value.warning_low) throw new TypeError(`${name}.warning_high must not be below warning_low`);
    assertEnum(value.origin, ORIGINS, `${name}.origin`);
    assertEnum(value.delivery_state, DELIVERY_STATES, `${name}.delivery_state`, { nullable: true });
    assertString(value.delivery_failure_reason, `${name}.delivery_failure_reason`, { nullable: true, maximumLength: 512 });
  }
  function validateStrategy29EventsResponse(value, httpStatus) {
    if (httpStatus !== 200) throw new TypeError(`events response requires HTTP 200, received ${httpStatus}`);
    assertExactKeys(value, EVENTS_KEYS, "events response");
    assertSchema(value.schema_version, "events.schema_version");
    if (value.spec_version !== STRATEGY29_API_SPEC_VERSION) {
      throw new TypeError(`events.spec_version must equal ${STRATEGY29_API_SPEC_VERSION}`);
    }
    assertInteger(value.observed_at_ms, "events.observed_at_ms");
    assertInteger(value.next_cursor, "events.next_cursor");
    if (typeof value.has_more !== "boolean") throw new TypeError("events.has_more must be boolean");
    if (!Array.isArray(value.events)) throw new TypeError("events.events must be an array");
    if (value.events.length > 200) throw new TypeError("events.events exceeds the 200-event page bound");
    value.events.forEach(validateEvent);
    return value;
  }
  function validateStrategy29GatewayError(value, httpStatus) {
    if (httpStatus === 503 && (value.error === "module_disabled" || value.error === "gateway_unavailable")) {
      assertExactKeys(value, value.error === "module_disabled" ? ["schema_version", "error", "strategy_id", "status"] : ["schema_version", "error", "strategy_id"], "gateway error");
      assertSchema(value.schema_version, "gateway error.schema_version");
      if (value.strategy_id !== "29" || value.error === "module_disabled" && value.status !== "disabled") {
        throw new TypeError("Strategy29 gateway module identity is invalid");
      }
      return value;
    }
    if (httpStatus === 409) {
      assertExactKeys(value, ["schema_version", "error", "oldest_cursor"], "gateway error");
      assertSchema(value.schema_version, "gateway error.schema_version");
      if (value.error !== "cursor_expired") throw new TypeError("gateway error.error must equal cursor_expired");
      assertInteger(value.oldest_cursor, "gateway error.oldest_cursor");
      return value;
    }
    const expected = /* @__PURE__ */ new Map([[400, "invalid_request"], [401, "unauthorized"], [503, "database_unavailable"]]);
    if (!expected.has(httpStatus)) throw new TypeError(`unsupported gateway HTTP status ${httpStatus}`);
    assertExactKeys(value, ["schema_version", "error"], "gateway error");
    assertSchema(value.schema_version, "gateway error.schema_version");
    if (value.error !== expected.get(httpStatus)) {
      throw new TypeError(`gateway error.error must equal ${expected.get(httpStatus)}`);
    }
    return value;
  }

  // src/binance-strategy29-bollinger/core/remote-summary-client.js
  var Strategy29GatewayTransportError = class extends Error {
    constructor(message) {
      super(message);
      this.name = "Strategy29GatewayTransportError";
    }
  };
  function parseJsonResponse(response, label) {
    if (!response || !Number.isInteger(response.status) || typeof response.responseText !== "string") {
      throw new Strategy29GatewayTransportError(`${label} returned an invalid transport response`);
    }
    try {
      return JSON.parse(response.responseText);
    } catch {
      throw new TypeError(`${label} returned invalid JSON`);
    }
  }
  function assertConfiguration({ request, canonicalSymbol, maxPagesPerPoll, onStatus, onEvents, onCursorReset }) {
    if (typeof request !== "function") throw new TypeError("request must be a function");
    if (!isCanonicalUsdtSymbol(canonicalSymbol)) {
      throw new TypeError("canonicalSymbol must use canonical symbol format");
    }
    if (!Number.isInteger(maxPagesPerPoll) || maxPagesPerPoll < 1 || maxPagesPerPoll > 10) {
      throw new TypeError("maxPagesPerPoll must be between 1 and 10");
    }
    for (const [name, callback] of Object.entries({ onStatus, onEvents, onCursorReset })) {
      if (typeof callback !== "function") throw new TypeError(`${name} must be a function`);
    }
  }
  function buildEventsPath(canonicalSymbol, cursor) {
    const url = new URL("/v1/strategy29/events", "https://gateway.invalid");
    url.searchParams.set("symbol", canonicalSymbol);
    if (cursor === null) {
      url.searchParams.set("mode", "latest_per_timeframe");
      url.searchParams.set("limit", String(STRATEGY29_RECENT_EVENTS_PER_TIMEFRAME));
    } else url.searchParams.set("cursor", String(cursor));
    return url.pathname + url.search;
  }
  function createStrategy29SummaryClient({
    request,
    canonicalSymbol,
    maxPagesPerPoll = 2,
    onStatus,
    onEvents,
    onCursorReset
  }) {
    assertConfiguration({ request, canonicalSymbol, maxPagesPerPoll, onStatus, onEvents, onCursorReset });
    let cursor = null;
    let configuredTimeframesKey = null;
    async function perform(path, signal) {
      if (!signal || typeof signal.aborted !== "boolean" || typeof signal.addEventListener !== "function") {
        throw new TypeError("poll requires an AbortSignal");
      }
      if (signal.aborted) throw signal.reason;
      return request({ path, signal });
    }
    async function poll(signal) {
      const statusResponse = await perform("/v1/strategy29/status", signal);
      if (signal.aborted) throw signal.reason;
      const statusBody = parseJsonResponse(statusResponse, "Strategy29 status");
      if (statusResponse.status === 503) {
        const error = validateStrategy29GatewayError(statusBody, 503);
        return { state: error.error === "database_unavailable" ? "unavailable" : error.error, pages: 0, hasMore: false };
      }
      if (statusResponse.status !== 200) {
        validateStrategy29GatewayError(statusBody, statusResponse.status);
        throw new Error(`Strategy29 status request failed with HTTP ${statusResponse.status}`);
      }
      const status = validateStrategy29StatusResponse(statusBody, 200);
      onStatus(status);
      if (status.spec_version !== STRATEGY29_API_SPEC_VERSION) {
        return { state: "incompatible", pages: 0, hasMore: false };
      }
      if (status.universe.configured_timeframes.length > 0) {
        const nextKey = [...status.universe.configured_timeframes].sort(compareStrategy29Timeframes).join(",");
        if (nextKey !== configuredTimeframesKey && cursor !== null) {
          cursor = null;
          onCursorReset(null);
        }
        configuredTimeframesKey = nextKey;
      }
      let pages = 0;
      let hasMore = false;
      while (pages < maxPagesPerPoll) {
        const requestedCursor = cursor;
        const eventsResponse = await perform(buildEventsPath(canonicalSymbol, cursor), signal);
        if (signal.aborted) throw signal.reason;
        const eventsBody = parseJsonResponse(eventsResponse, "Strategy29 events");
        pages += 1;
        if (eventsResponse.status === 409) {
          const error = validateStrategy29GatewayError(eventsBody, 409);
          cursor = null;
          onCursorReset(error.oldest_cursor);
          hasMore = true;
          continue;
        }
        if (eventsResponse.status === 503) {
          const error = validateStrategy29GatewayError(eventsBody, 503);
          return { state: error.error === "database_unavailable" ? "unavailable" : error.error, pages, hasMore: false };
        }
        if (eventsResponse.status !== 200) {
          validateStrategy29GatewayError(eventsBody, eventsResponse.status);
          throw new Error(`Strategy29 events request failed with HTTP ${eventsResponse.status}`);
        }
        const page = validateStrategy29EventsResponse(eventsBody, 200);
        if (requestedCursor === null && (page.has_more || page.events.length > STRATEGY29_TIMEFRAMES.length * STRATEGY29_RECENT_EVENTS_PER_TIMEFRAME)) {
          throw new TypeError("Strategy29 latest snapshot must be complete and bounded by timeframe");
        }
        if (requestedCursor !== null && page.next_cursor < requestedCursor) {
          throw new TypeError("Strategy29 event cursor moved backwards");
        }
        if (page.has_more && (requestedCursor === null ? page.next_cursor <= 0 : page.next_cursor <= requestedCursor)) {
          throw new TypeError("Strategy29 event cursor did not advance while has_more is true");
        }
        let previousSequence = requestedCursor;
        const snapshotCounts = /* @__PURE__ */ new Map();
        for (const event of page.events) {
          if (requestedCursor === null) {
            const count = (snapshotCounts.get(event.timeframe) ?? 0) + 1;
            if (count > STRATEGY29_RECENT_EVENTS_PER_TIMEFRAME) throw new TypeError("Strategy29 latest snapshot must be complete and bounded to 3 events per timeframe");
            snapshotCounts.set(event.timeframe, count);
          }
          if (event.symbol !== canonicalSymbol) throw new TypeError("Strategy29 event symbol does not match the requested symbol");
          if (previousSequence !== null && event.sequence <= previousSequence) {
            throw new TypeError("Strategy29 event sequences must advance strictly");
          }
          if (event.sequence > page.next_cursor) throw new TypeError("Strategy29 event sequence exceeds next_cursor");
          previousSequence = event.sequence;
        }
        onEvents(page.events, page.observed_at_ms);
        cursor = page.next_cursor;
        hasMore = page.has_more;
        if (!hasMore) break;
      }
      return { state: "connected", pages, hasMore };
    }
    return Object.freeze({
      poll,
      get diagnostics() {
        return Object.freeze({ cursor });
      }
    });
  }

  // src/shared/ui-locale.js
  var UI_LOCALE_ZH_CN = "zh-CN";
  var UI_LOCALE_EN = "en";
  var SUPPORTED_UI_LOCALES = Object.freeze([
    UI_LOCALE_ZH_CN,
    UI_LOCALE_EN
  ]);
  function localizedText(zhCN, en) {
    if (typeof zhCN !== "string" || zhCN === "" || typeof en !== "string" || en === "") {
      throw new Error("Localized UI text requires non-empty Chinese and English values");
    }
    return Object.freeze({ zhCN, en });
  }
  function isLocalizedText(value) {
    return Boolean(
      value && typeof value === "object" && typeof value.zhCN === "string" && typeof value.en === "string"
    );
  }
  function formatLocalizedText(value, locale) {
    if (typeof value === "string") return value;
    if (!isLocalizedText(value)) throw new Error("Invalid localized UI text");
    if (locale === UI_LOCALE_ZH_CN) return value.zhCN;
    if (locale === UI_LOCALE_EN) return value.en;
    throw new Error(`Unsupported UI locale: ${locale}`);
  }
  function resolveUiLocaleFromPathname(pathname) {
    const firstSegment = String(pathname || "").split(/[?#]/, 1)[0].split("/").filter(Boolean)[0];
    return firstSegment?.toLowerCase() === "zh-cn" ? UI_LOCALE_ZH_CN : UI_LOCALE_EN;
  }

  // src/binance-strategy29-bollinger/ui-copy.js
  var pair = localizedText;
  var SUMMARY_COPY = Object.freeze({
    statusBadge: pair("策略29 ⚠", "S29 ⚠"),
    upgradeClient: pair("策略 29 本地信号已加载。跨周期汇总需要更新或安装策略 27 信号客户端，并刷新页面。", "Strategy 29 local signals are loaded. Update or install the Strategy 27 signal client and reload for the cross-timeframe summary."),
    moduleDisabled: pair("服务端尚未启用策略 29 监控汇总", "Strategy 29 monitoring summary is not enabled on the server"),
    gatewayUnavailable: pair("策略 29 后端暂不可用，等待恢复", "Strategy 29 backend is unavailable; waiting for recovery"),
    noLiveStatus: pair("当前监控状态不可用；下方仅保留历史信号。", "Current monitoring status is unavailable; only retained signals are shown below."),
    title: pair("策略 29 汇总", "Strategy 29 Summary"),
    drag: pair("拖动面板", "Drag panel"),
    collapse: pair("收起", "Collapse"),
    expand: pair("展开", "Expand"),
    waiting: pair("等待中", "Waiting"),
    observerSpec: (value) => pair(`观察器规格 ${value}`, `Observer spec ${value}`),
    reference: (value) => pair(`本地检测代码指纹 ${value}`, `Local detector fingerprint ${value}`),
    diagnostics: pair("诊断详情", "Diagnostics"),
    selected: pair("当前币种已纳入监测", "Symbol is selected for monitoring"),
    updateRequired: pair("服务端与客户端不兼容，请更新信号客户端和策略 29 脚本。", "Server and client are incompatible. Update the signal client and Strategy 29 script."),
    historicalOnly: pair("当前无法确认实时监测状态；下方为保留的历史信号。", "Live monitoring cannot currently be confirmed; retained signals below are historical."),
    globalPending: (count) => pair(`服务端有 ${count} 个监测单元尚未就绪`, `${count} server monitoring units are not ready`),
    missingSignals: (value) => pair(`当前保留范围内暂无信号：${value}`, `No retained signals: ${value}`),
    waitingSignals: pair("等待最近信号", "Waiting for recent signals"),
    perTimeframe: (count) => pair(`每周期最多 ${count} 条 · 按收盘时间排序`, `Up to ${count} per timeframe · Ordered by signal close`),
    noStatus: pair("尚未收到状态", "Status not received"),
    noEventsCheck: pair("尚未检查事件", "Events not checked"),
    processing: pair("最近处理状态", "Last processing status"),
    processingHint: pair("已保存的处理状态不代表当前实时数据已就绪。", "Stored processing status does not confirm current live readiness."),
    waitingDelivery: pair("全局通知 — 等待中", "Global delivery — waiting"),
    recent: pair("最近跨周期信号", "Recent cross-timeframe signals"),
    noEvents: pair("当前保留范围内暂无信号", "No signals in retained history"),
    close: (value) => pair(`收盘 ${value}`, `Close ${value}`),
    matched: (value) => pair(`规格版本一致 · ${value}`, `Spec version matched · ${value}`),
    mismatch: (local, server) => pair(`规格不一致 · 本地 ${local} · 服务端 ${server}`, `Spec mismatch · local ${local} · server ${server}`),
    statusAt: (value) => pair(`状态更新 ${value}`, `Status ${value}`),
    eventsAt: (value) => pair(`事件检查 ${value}`, `Events checked ${value}`),
    incompatibleSelection: pair("选币不可用：观察器规格不一致", "Selection unavailable: observer specs are incompatible"),
    incompatibleDelivery: pair("全局通知状态不可用：观察器规格不一致", "Global delivery unavailable: observer specs are incompatible"),
    pending: pair("等待中", "pending"),
    generation: (value) => pair(`批次 ${value}`, `Generation ${value}`),
    markets: (value) => pair(`${value} 个币种`, `${value} markets`),
    ready: (ready, total) => pair(`${ready}/${total} 个实时监测单元已就绪`, `${ready}/${total} live units ready`),
    intervals: (value) => pair(`周期 ${value}`, `Intervals ${value}`),
    noSuccess: pair("尚无成功选币记录", "No successful selection has been observed"),
    lastSuccess: (clock, age) => pair(`上次成功选币 ${clock} · ${age} 秒前`, `Last successful selection ${clock} · ${age}s ago`),
    unavailableSelection: pair("服务端选币不可用", "Server selection is unavailable"),
    awaitingUnits: pair("币种已入选，等待监测单元状态", "Symbol is selected; waiting for unit status"),
    notSelected: pair("当前服务端选币未监听此币种", "Symbol is not watched by the current server selection"),
    delivery: (c) => pair(`全局通知 · 待发送 ${c.pending} · 发送中 ${c.sending} · 已发送 ${c.sent} · 结果未知 ${c.unknown} · 已过期 ${c.expired} · 失败 ${c.failed}`, `Global delivery · Pending ${c.pending} · Sending ${c.sending} · Sent ${c.sent} · Unknown ${c.unknown} · Expired ${c.expired} · Failed ${c.failed}`),
    configuration: pair("尚未配置网关密钥", "Gateway secret is not configured"),
    connecting: pair("正在连接策略 29 网关", "Connecting to Strategy 29 gateway"),
    connected: pair("已连接", "Connected"),
    moreHistory: pair("已连接 · 仍有历史记录待加载", "Connected · more history pending"),
    unavailable: pair("网关数据库暂不可用", "Gateway database unavailable"),
    incompatible: pair("服务端与本地规格不一致", "Server and local specs are incompatible"),
    disconnected: pair("网关连接失败，将在下次定时检查时重试", "Gateway connection failed; next scheduled poll will retry"),
    stopped: (detail) => pair(`远程汇总已停止。技术详情：${detail}`, `Remote summary stopped: ${detail}`),
    chartStopped: (detail) => pair(`策略 29 在当前图表已停止标注，切换周期或刷新页面后会重新开始。技术详情：${detail}`, `Strategy 29 stopped marking this chart. Change the interval or reload the page to restart it. Details: ${detail}`),
    localStopped: (detail) => pair(`策略 29 已停止。技术详情：${detail}`, `Strategy 29 stopped: ${detail}`)
  });
  var SELECTION_REASONS = Object.freeze({
    current: pair("当前选币有效", "Selection is current"),
    using_stale_selection_after_refresh_error: pair("刷新失败，暂沿用上次选币直至过期", "Refresh failed; using the previous selection until expiry"),
    selection_fail_closed: pair("刷新失败，选币不可用", "Selection unavailable after refresh failure"),
    selection_expired_or_unusable: pair("选币已过期，等待成功刷新", "Selection expired; waiting for a successful refresh"),
    missing_current_universe_facts: pair("等待服务端初始化选币", "Waiting for server selection to initialize"),
    incompatible_current_universe_facts: pair("服务端选币规格不兼容", "Server selection has an incompatible specification")
  });
  var STATUS_LABELS = Object.freeze({
    ready: pair("已处理", "Processed"),
    warming: pair("预热中", "Warming"),
    stale: pair("已过期", "Stale"),
    insufficient_history: pair("历史不足", "Insufficient history"),
    data_gap: pair("数据缺口", "Data gap"),
    failed: pair("失败", "Failed")
  });
  var SIGNAL_LABELS = Object.freeze({
    "bearish:warning": pair("看跌预警", "Bearish warning"),
    "bearish:confirmed": pair("看跌确认", "Bearish confirmed"),
    "bearish:reversal": pair("多头反转", "Long reversal"),
    "bullish:warning": pair("看涨预警", "Bullish warning"),
    "bullish:confirmed": pair("看涨确认", "Bullish confirmed"),
    "bullish:reversal": pair("空头反转", "Short reversal")
  });
  var PROCESSING_REASONS = Object.freeze({
    current: pair("进度已更新", "Progress current"),
    awaiting_producer_generation: pair("等待当前批次行情就绪", "Awaiting producer generation"),
    awaiting_initial_baseline: pair("等待建立初始历史基线", "Awaiting initial baseline"),
    awaiting_reentry_baseline: pair("等待重新入选的历史基线", "Awaiting re-entry baseline"),
    latest_closed_candle_missing: pair("缺少最新已收盘 K 线", "Latest closed candle missing"),
    observer_progress_stale: pair("观察器进度已过期", "Observer progress stale")
  });
  function processingReason(reason, locale) {
    if (Object.hasOwn(PROCESSING_REASONS, reason)) return formatLocalizedText(PROCESSING_REASONS[reason], locale);
    const required = /^requires_(\d+)_closed_candles$/.exec(reason);
    if (required) return formatLocalizedText(pair(`需要 ${required[1]} 根已收盘 K 线`, `Requires ${required[1]} closed candles`), locale);
    return formatLocalizedText(pair(`技术详情：${reason}`, `Details: ${reason}`), locale);
  }

  // src/shared/panel-position.js
  function installPanelPosition(document, panel, header, { initialPosition, savePosition }) {
    const view = document.defaultView;
    if (!view) throw new Error("Panel window is unavailable");
    if (!initialPosition || !Number.isFinite(initialPosition.left) || !Number.isFinite(initialPosition.top)) {
      throw new TypeError("Panel initial position is invalid");
    }
    let position = { ...initialPosition };
    let drag = null;
    function apply(next) {
      const rect = panel.getBoundingClientRect();
      position = {
        left: Math.max(0, Math.min(next.left, Math.max(0, view.innerWidth - rect.width))),
        top: Math.max(0, Math.min(next.top, Math.max(0, view.innerHeight - rect.height)))
      };
      panel.style.left = `${position.left}px`;
      panel.style.top = `${position.top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
    }
    function clamp() {
      apply(position);
    }
    function onDown(event) {
      if (drag || !event.isPrimary || event.button !== 0 || event.buttons !== 1 || event.target.closest("button,a")) return;
      const rect = panel.getBoundingClientRect();
      header.setPointerCapture(event.pointerId);
      drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      event.preventDefault();
    }
    function onMove(event) {
      if (!drag || event.pointerId !== drag.pointerId) return;
      apply({ left: drag.left + event.clientX - drag.x, top: drag.top + event.clientY - drag.y });
    }
    function release() {
      const { pointerId } = drag;
      drag = null;
      if (header.hasPointerCapture(pointerId)) header.releasePointerCapture(pointerId);
    }
    function finish() {
      if (!drag) return;
      release();
      clamp();
      savePosition({ ...position });
    }
    function onEnd(event) {
      if (drag && event.pointerId === drag.pointerId) finish();
    }
    clamp();
    header.style.cursor = "move";
    header.style.touchAction = "none";
    header.addEventListener("pointerdown", onDown);
    header.addEventListener("pointermove", onMove);
    header.addEventListener("pointerup", onEnd);
    header.addEventListener("pointercancel", onEnd);
    header.addEventListener("lostpointercapture", onEnd);
    view.addEventListener("blur", finish);
    view.addEventListener("resize", clamp);
    return Object.freeze({
      clamp,
      get position() {
        return { ...position };
      },
      destroy() {
        if (drag) release();
        header.removeEventListener("pointerdown", onDown);
        header.removeEventListener("pointermove", onMove);
        header.removeEventListener("pointerup", onEnd);
        header.removeEventListener("pointercancel", onEnd);
        header.removeEventListener("lostpointercapture", onEnd);
        view.removeEventListener("blur", finish);
        view.removeEventListener("resize", clamp);
      }
    });
  }

  // src/shared/dom-text.js
  function setElementText(element2, text) {
    const node = element2.firstChild;
    if (node !== null && node === element2.lastChild && node.nodeType === node.TEXT_NODE) {
      if (node.data !== text) node.data = text;
      return;
    }
    if (element2.textContent !== text) element2.textContent = text;
  }

  // src/shared/binance-theme.js
  var BINANCE_THEME = Object.freeze({
    surface: "var(--color-BasicBg)",
    raised: "var(--color-Vessel)",
    text: "var(--color-PrimaryText)",
    textMuted: "var(--color-SecondaryText)",
    textSubtle: "var(--color-TertiaryText)",
    line: "var(--color-Line)",
    controlLine: "var(--color-InputLine)",
    control: "var(--color-SecondaryBtn)",
    rowHighlight: "var(--color-WidgetSecondaryBg)",
    disabledSurface: "var(--color-Input)",
    disabledText: "var(--color-DisableText)",
    buy: "var(--color-Buy)",
    sell: "var(--color-Sell)",
    yellow: "var(--color-PrimaryYellow)",
    link: "var(--color-TextLink)",
    /** Primary yellow is too light for text on white; mixing toward the theme text keeps it readable in both themes. */
    warningText: "color-mix(in srgb, var(--color-PrimaryYellow) 70%, var(--color-PrimaryText))",
    warningSurface: "color-mix(in srgb, var(--color-PrimaryYellow) 15%, var(--color-BasicBg))",
    /** Binance's modal mask, also the base for panel shadows. */
    mask: "var(--color-Mask)",
    shadow: "color-mix(in srgb, var(--color-Mask) 25%, transparent)",
    /** Panels floating over the chart keep a slight translucency against either theme's chart. */
    overlaySurface: "color-mix(in srgb, var(--color-BasicBg) 95%, transparent)"
  });

  // src/shared/binance-layers.js
  var BINANCE_SCRIPT_LAYERS = Object.freeze({
    orderbookPanel: 900,
    status: 901,
    strategy29Summary: 902,
    strategy27Panel: 903,
    cmcPanel: 904,
    tradingPanel: 905,
    headerToolbarMenu: 906
  });

  // src/binance-strategy29-bollinger/dom/strategy29-summary-panel.js
  var PANEL_ID = "jh-strategy29-summary-panel";
  function newestSignalFirst(left, right) {
    return right.bar_close_ms - left.bar_close_ms || right.sequence - left.sequence;
  }
  var STATE_COLORS = Object.freeze({
    disabled: BINANCE_THEME.textMuted,
    module_disabled: BINANCE_THEME.textMuted,
    gateway_unavailable: BINANCE_THEME.warningText,
    connected: BINANCE_THEME.buy,
    connecting: BINANCE_THEME.warningText,
    unavailable: BINANCE_THEME.warningText,
    disconnected: BINANCE_THEME.sell,
    stopped: BINANCE_THEME.sell,
    incompatible: BINANCE_THEME.sell,
    configuration_required: BINANCE_THEME.warningText
  });
  var STATUS_COLORS = Object.freeze({
    ready: BINANCE_THEME.textMuted,
    warming: BINANCE_THEME.warningText,
    stale: BINANCE_THEME.sell,
    insufficient_history: BINANCE_THEME.warningText,
    data_gap: BINANCE_THEME.sell,
    failed: BINANCE_THEME.sell
  });
  var CLOCK_FORMATTER = new Intl.DateTimeFormat("en-GB", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Shanghai"
  });
  function element(document, tagName, { text = "", role = null, styles = null } = {}) {
    const node = document.createElement(tagName);
    node.textContent = text;
    if (role) node.dataset.role = role;
    if (styles) Object.assign(node.style, styles);
    return node;
  }
  function formatClock(timestampMs) {
    const date = new Date(timestampMs);
    const parts = CLOCK_FORMATTER.formatToParts(date);
    const part = (name) => parts.find((item) => item.type === name)?.value;
    return `${part("month")}-${part("day")} ${part("hour")}:${part("minute")}:${part("second")} UTC+08`;
  }
  function createStrategy29SummaryPanel(document, canonicalSymbol, {
    locale = resolveUiLocaleFromPathname(document.location.pathname),
    loadPosition,
    savePosition,
    loadCollapsed,
    saveCollapsed
  } = {}) {
    if (!document?.body) throw new Error("Strategy 29 summary panel requires document.body");
    if (typeof canonicalSymbol !== "string" || canonicalSymbol.length === 0) throw new Error("Strategy 29 panel symbol is invalid");
    const text = (value) => formatLocalizedText(value, locale);
    text(SUMMARY_COPY.waiting);
    if (typeof loadPosition !== "function" || typeof savePosition !== "function") throw new TypeError("Strategy 29 panel position adapters are required");
    if (typeof loadCollapsed !== "function" || typeof saveCollapsed !== "function") throw new TypeError("Strategy 29 panel collapsed adapters are required");
    let collapsed = loadCollapsed();
    if (typeof collapsed !== "boolean") throw new TypeError("Strategy 29 panel collapsed preference is invalid");
    const stored = loadPosition();
    if (stored !== null && (!stored || typeof stored !== "object" || !Number.isFinite(stored.left) || !Number.isFinite(stored.top))) throw new TypeError("Strategy 29 panel position is invalid");
    const view = document.defaultView;
    if (!view) throw new Error("Strategy 29 panel window is unavailable");
    document.getElementById(PANEL_ID)?.remove();
    const panel = element(document, "section", {
      styles: {
        position: "fixed",
        zIndex: String(BINANCE_SCRIPT_LAYERS.strategy29Summary),
        left: "0",
        top: "0",
        width: "340px",
        boxSizing: "border-box",
        maxWidth: "calc(100vw - 112px)",
        maxHeight: "calc(100vh - 92px)",
        overflow: "hidden",
        border: `1px solid ${BINANCE_THEME.line}`,
        borderRadius: "9px",
        background: BINANCE_THEME.overlaySurface,
        boxShadow: `0 5px 18px ${BINANCE_THEME.shadow}`,
        color: BINANCE_THEME.text,
        font: "12px/17px BinancePlex,ui-sans-serif,system-ui,sans-serif",
        pointerEvents: "auto",
        userSelect: "none"
      }
    });
    panel.id = PANEL_ID;
    const header = element(document, "header", {
      styles: { display: "flex", alignItems: "center", gap: "7px", padding: "8px 10px", borderBottom: `1px solid ${BINANCE_THEME.line}` }
    });
    const heading = element(document, "strong", { text: text(SUMMARY_COPY.title), styles: { flex: "1", fontSize: "13px" } });
    header.appendChild(element(document, "span", { text: "☰", styles: { color: BINANCE_THEME.textMuted } }));
    header.appendChild(heading);
    header.title = text(SUMMARY_COPY.drag);
    const collapse = element(document, "button", {
      text: text(SUMMARY_COPY.collapse),
      role: "collapse",
      styles: { border: "0", borderRadius: "5px", padding: "2px 7px", background: BINANCE_THEME.control, color: BINANCE_THEME.text, cursor: "pointer" }
    });
    collapse.type = "button";
    header.appendChild(collapse);
    const body = element(document, "div", { role: "body", styles: { maxHeight: "calc(100vh - 150px)", overflow: "auto" } });
    const overview = element(document, "div", { styles: { display: "grid", gap: "4px", padding: "9px 10px" } });
    overview.appendChild(element(document, "div", { text: canonicalSymbol, role: "symbol", styles: { fontWeight: "700" } }));
    const connection = element(document, "div", { text: text(SUMMARY_COPY.waiting), role: "connection", styles: { color: BINANCE_THEME.textMuted, fontSize: "11px" } });
    const spec = element(document, "div", { text: text(SUMMARY_COPY.observerSpec(STRATEGY29_API_SPEC_VERSION)), role: "spec", styles: { color: BINANCE_THEME.textMuted, fontSize: "11px" } });
    const reference = element(document, "div", { text: text(SUMMARY_COPY.reference(STRATEGY29_REFERENCE_SHA256)), role: "reference", styles: { color: BINANCE_THEME.textMuted, fontSize: "10px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", userSelect: "text" } });
    const statusFreshness = element(document, "div", { text: text(SUMMARY_COPY.noStatus), role: "status-freshness", styles: { color: BINANCE_THEME.textMuted, fontSize: "11px" } });
    const eventsFreshness = element(document, "div", { text: text(SUMMARY_COPY.noEventsCheck), role: "events-freshness", styles: { color: BINANCE_THEME.textMuted, fontSize: "11px" } });
    const selection = element(document, "div", { role: "selection", styles: { color: BINANCE_THEME.text, fontSize: "11px" } });
    const timeframeSummary = element(document, "div", { role: "timeframes", styles: { color: BINANCE_THEME.textMuted, fontSize: "11px" } });
    const notices = element(document, "div", { role: "notices", styles: { color: BINANCE_THEME.warningText, fontSize: "11px", whiteSpace: "pre-line" } });
    notices.setAttribute("aria-live", "polite");
    const selectionDetails = element(document, "div", { role: "selection-details", styles: { color: BINANCE_THEME.textMuted, fontSize: "11px" } });
    const selectionRefresh = element(document, "div", { role: "selection-refresh", styles: { color: BINANCE_THEME.textMuted, fontSize: "11px" } });
    overview.append(connection, selection, timeframeSummary, eventsFreshness, notices);
    const unitsTitle = element(document, "div", { text: text(SUMMARY_COPY.processing), styles: { padding: "7px 10px 4px", borderTop: `1px solid ${BINANCE_THEME.line}`, color: BINANCE_THEME.textMuted, fontWeight: "600" } });
    const processingHint = element(document, "div", {
      text: text(SUMMARY_COPY.processingHint),
      styles: { fontSize: "11px", fontWeight: "400" }
    });
    unitsTitle.appendChild(processingHint);
    const units = element(document, "div", { role: "units", styles: { display: "grid", gap: "3px", padding: "0 7px 8px" } });
    const delivery = element(document, "div", { text: text(SUMMARY_COPY.waitingDelivery), role: "delivery", styles: { padding: "7px 10px", borderTop: `1px solid ${BINANCE_THEME.line}`, color: BINANCE_THEME.textMuted, fontSize: "11px" } });
    const eventsTitle = element(document, "div", { text: text(SUMMARY_COPY.recent), styles: { padding: "7px 10px 4px", borderTop: `1px solid ${BINANCE_THEME.line}`, color: BINANCE_THEME.textMuted, fontWeight: "600" } });
    const eventsHint = element(document, "div", { text: text(SUMMARY_COPY.perTimeframe(STRATEGY29_RECENT_EVENTS_PER_TIMEFRAME)), styles: { padding: "0 10px 5px", color: BINANCE_THEME.textMuted, fontSize: "11px" } });
    const events = element(document, "div", { role: "events", styles: { display: "grid", gap: "3px", padding: "0 7px 8px" } });
    const missingSignals = element(document, "div", { role: "missing-signals", styles: { padding: "0 10px 8px", color: BINANCE_THEME.textMuted, fontSize: "11px" } });
    const diagnostics = element(document, "details", { role: "diagnostics", styles: { borderTop: `1px solid ${BINANCE_THEME.line}` } });
    const diagnosticsTitle = element(document, "summary", { text: text(SUMMARY_COPY.diagnostics), styles: { padding: "8px 10px", color: BINANCE_THEME.textMuted, cursor: "pointer" } });
    const diagnosticOverview = element(document, "div", { styles: { display: "grid", gap: "4px", padding: "0 10px 8px" } });
    diagnosticOverview.append(spec, reference, statusFreshness, selectionDetails, selectionRefresh);
    diagnostics.append(diagnosticsTitle, diagnosticOverview, unitsTitle, units, delivery);
    body.append(overview, eventsTitle, eventsHint, events, missingSignals, diagnostics);
    function renderCollapsed() {
      body.style.display = collapsed ? "none" : "block";
      setElementText(collapse, text(collapsed ? SUMMARY_COPY.expand : SUMMARY_COPY.collapse));
      collapse.setAttribute("aria-expanded", String(!collapsed));
    }
    renderCollapsed();
    panel.append(header, body);
    document.body.appendChild(panel);
    const eventRecords = /* @__PURE__ */ new Map();
    let configuredTimeframes = null;
    let statusMessages = [];
    let connectionState = null;
    let statusUnreliable = true;
    let lastStatus = null;
    function clearCurrentStatus() {
      lastStatus = null;
      spec.dataset.state = "unavailable";
      spec.style.color = BINANCE_THEME.textMuted;
      setElementText(spec, text(SUMMARY_COPY.observerSpec(STRATEGY29_API_SPEC_VERSION)));
      setElementText(statusFreshness, text(SUMMARY_COPY.noStatus));
      selection.dataset.state = "unavailable";
      selection.style.color = BINANCE_THEME.textMuted;
      setElementText(selection, text(SUMMARY_COPY.noLiveStatus));
      setElementText(selectionDetails, "");
      setElementText(selectionRefresh, "");
      statusMessages = [];
      statusUnreliable = true;
      replaceList(units, NO_UNITS, () => []);
      setElementText(delivery, text(SUMMARY_COPY.waitingDelivery));
      renderNotices();
    }
    let lastEventsAt = null;
    let connectionCopy = SUMMARY_COPY.waiting;
    let destroyed = false;
    function assertLive() {
      if (destroyed) throw new Error("Strategy 29 summary panel is destroyed");
    }
    const renderedLists = /* @__PURE__ */ new WeakMap();
    function replaceList(container, content, build) {
      const key = JSON.stringify(content);
      if (renderedLists.get(container) === key) return;
      container.replaceChildren(...build());
      renderedLists.set(container, key);
    }
    const NO_UNITS = Object.freeze({ rows: [], placeholder: null });
    function renderNotices() {
      const messages = [...statusMessages];
      if (eventRecords.size > 0 && (statusUnreliable || ["disabled", "module_disabled", "gateway_unavailable", "unavailable", "disconnected", "stopped", "incompatible"].includes(connectionState))) {
        messages.unshift(text(SUMMARY_COPY.historicalOnly));
      }
      const message = messages.join("\n");
      setElementText(notices, message);
      notices.hidden = messages.length === 0;
    }
    function renderMissingSignals() {
      const present = new Set([...eventRecords.values()].map((event) => event.timeframe));
      const missing = lastEventsAt === null || configuredTimeframes === null ? [] : configuredTimeframes.filter((timeframe) => !present.has(timeframe));
      const message = missing.length === 0 ? "" : text(SUMMARY_COPY.missingSignals(missing.join(", ")));
      setElementText(missingSignals, message);
      missingSignals.hidden = missing.length === 0;
    }
    function renderEvents(ordered) {
      const rows = ordered.map((event) => ({
        id: event.event_id,
        timeframe: event.timeframe,
        label: text(SIGNAL_LABELS[`${event.setup_direction}:${event.signal_type}`]),
        color: event.signal_side === "long" ? BINANCE_THEME.buy : BINANCE_THEME.sell,
        close: text(SUMMARY_COPY.close(formatClock(event.bar_close_ms)))
      }));
      const placeholder = rows.length === 0 ? text(lastEventsAt === null ? SUMMARY_COPY.waitingSignals : SUMMARY_COPY.noEvents) : null;
      replaceList(events, { rows, placeholder }, () => {
        const nodes = rows.map((item) => {
          const row = element(document, "div", {
            role: "remote-event",
            styles: { display: "grid", gridTemplateColumns: "36px minmax(0,1fr) 116px", gap: "6px", alignItems: "center", padding: "5px 6px", borderRadius: "5px", background: BINANCE_THEME.rowHighlight }
          });
          row.dataset.eventId = item.id;
          row.appendChild(element(document, "strong", { text: item.timeframe, styles: { color: BINANCE_THEME.warningText } }));
          row.appendChild(element(document, "span", {
            text: item.label,
            styles: { color: item.color, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }
          }));
          row.appendChild(element(document, "span", { text: item.close, styles: { color: BINANCE_THEME.textMuted, fontSize: "10px", textAlign: "right" } }));
          return row;
        });
        if (placeholder !== null) nodes.push(element(document, "span", { text: placeholder, styles: { color: BINANCE_THEME.textMuted, padding: "4px" } }));
        return nodes;
      });
      renderMissingSignals();
      renderNotices();
    }
    function onCollapse() {
      collapsed = !collapsed;
      renderCollapsed();
      saveCollapsed(collapsed);
    }
    collapse.addEventListener("click", onCollapse);
    renderEvents([]);
    const initialPosition = stored === null ? { left: view.innerWidth - panel.getBoundingClientRect().width - 84, top: 68 } : stored;
    const position = installPanelPosition(document, panel, header, { initialPosition, savePosition });
    const resizeObserver = new view.ResizeObserver(() => {
      if (!destroyed) position.clamp();
    });
    resizeObserver.observe(panel, { box: "border-box" });
    const api = Object.freeze({
      setLocale(nextLocale) {
        assertLive();
        formatLocalizedText(SUMMARY_COPY.waiting, nextLocale);
        if (locale === nextLocale) return;
        locale = nextLocale;
        setElementText(heading, text(SUMMARY_COPY.title));
        header.title = text(SUMMARY_COPY.drag);
        renderCollapsed();
        setElementText(connection, text(connectionCopy));
        setElementText(reference, text(SUMMARY_COPY.reference(STRATEGY29_REFERENCE_SHA256)));
        setElementText(diagnosticsTitle, text(SUMMARY_COPY.diagnostics));
        unitsTitle.firstChild.textContent = text(SUMMARY_COPY.processing);
        setElementText(processingHint, text(SUMMARY_COPY.processingHint));
        setElementText(eventsTitle, text(SUMMARY_COPY.recent));
        setElementText(eventsHint, text(SUMMARY_COPY.perTimeframe(STRATEGY29_RECENT_EVENTS_PER_TIMEFRAME)));
        setElementText(timeframeSummary, configuredTimeframes === null ? "" : text(SUMMARY_COPY.intervals(configuredTimeframes.join(", "))));
        setElementText(eventsFreshness, text(lastEventsAt === null ? SUMMARY_COPY.noEventsCheck : SUMMARY_COPY.eventsAt(formatClock(lastEventsAt))));
        if (lastStatus !== null) api.renderStatus(lastStatus);
        else clearCurrentStatus();
        renderEvents([...eventRecords.values()].sort(newestSignalFirst));
      },
      setConnection(state, message) {
        assertLive();
        if (!(state in STATE_COLORS)) throw new Error("Strategy 29 panel connection state is invalid");
        connectionState = state;
        connection.dataset.state = state;
        connection.style.color = STATE_COLORS[state];
        connectionCopy = message;
        setElementText(connection, text(message));
        if (["disabled", "module_disabled", "gateway_unavailable", "unavailable"].includes(state)) clearCurrentStatus();
        renderNotices();
      },
      renderStatus(snapshot) {
        assertLive();
        lastStatus = snapshot;
        const matched = snapshot.spec_version === STRATEGY29_API_SPEC_VERSION;
        spec.dataset.state = matched ? "matched" : "error";
        spec.style.color = matched ? BINANCE_THEME.buy : BINANCE_THEME.sell;
        setElementText(spec, matched ? text(SUMMARY_COPY.matched(STRATEGY29_API_SPEC_VERSION)) : text(SUMMARY_COPY.mismatch(STRATEGY29_API_SPEC_VERSION, snapshot.spec_version)));
        setElementText(statusFreshness, text(SUMMARY_COPY.statusAt(formatClock(snapshot.observed_at_ms))));
        if (!matched) {
          statusUnreliable = true;
          statusMessages = [text(SUMMARY_COPY.updateRequired)];
          selection.dataset.state = "incompatible";
          selection.style.color = BINANCE_THEME.sell;
          setElementText(selection, text(SUMMARY_COPY.incompatibleSelection));
          setElementText(selectionDetails, "");
          setElementText(selectionRefresh, "");
          replaceList(units, NO_UNITS, () => []);
          setElementText(delivery, text(SUMMARY_COPY.incompatibleDelivery));
          renderNotices();
          return;
        }
        const universe = snapshot.universe;
        const unavailable = universe.refresh_status === "fail_closed";
        const selected = universe.selected_markets.includes(canonicalSymbol);
        statusUnreliable = unavailable || !selected;
        statusMessages = [];
        if (universe.configured_timeframes.length > 0) {
          const next = [...universe.configured_timeframes].sort(compareStrategy29Timeframes);
          if (configuredTimeframes === null || next.join(",") !== configuredTimeframes.join(",")) {
            configuredTimeframes = next;
            let removed = false;
            for (const [id, event] of eventRecords) {
              if (!next.includes(event.timeframe)) {
                eventRecords.delete(id);
                removed = true;
              }
            }
            if (removed) renderEvents([...eventRecords.values()].sort(newestSignalFirst));
          }
        }
        setElementText(timeframeSummary, configuredTimeframes === null ? "" : text(SUMMARY_COPY.intervals(configuredTimeframes.join(", "))));
        selection.dataset.state = universe.refresh_status;
        selection.style.color = unavailable ? BINANCE_THEME.sell : universe.refresh_status === "fresh" ? BINANCE_THEME.buy : BINANCE_THEME.warningText;
        setElementText(selection, text(unavailable ? SELECTION_REASONS[universe.reason] : selected ? SUMMARY_COPY.selected : SUMMARY_COPY.notSelected));
        setElementText(selectionDetails, [text(SELECTION_REASONS[universe.reason]), text(SUMMARY_COPY.generation(universe.generation ?? text(SUMMARY_COPY.pending))), text(SUMMARY_COPY.markets(universe.selected_markets.length)), text(SUMMARY_COPY.ready(universe.ready_unit_count, universe.selected_unit_count))].join(" · "));
        setElementText(selectionRefresh, universe.last_successful_refreshed_at_ms === null ? text(SUMMARY_COPY.noSuccess) : text(SUMMARY_COPY.lastSuccess(formatClock(universe.last_successful_refreshed_at_ms), universe.last_success_age_seconds.toFixed(1))));
        const matching = unavailable || !selected ? [] : snapshot.units.filter((unit) => unit.symbol === canonicalSymbol && universe.configured_timeframes.includes(unit.timeframe)).sort((left, right) => compareStrategy29Timeframes(left.timeframe, right.timeframe));
        if (!unavailable && universe.refresh_status !== "fresh") statusMessages.push(text(SELECTION_REASONS[universe.reason]));
        if (!unavailable && universe.pending_unit_count > 0) statusMessages.push(text(SUMMARY_COPY.globalPending(universe.pending_unit_count)));
        for (const unit of matching) {
          if (unit.status !== "ready") statusMessages.push(`${unit.timeframe} · ${text(STATUS_LABELS[unit.status])}`);
        }
        const unitRows = matching.map((unit) => ({
          timeframe: unit.timeframe,
          label: text(STATUS_LABELS[unit.status]),
          color: STATUS_COLORS[unit.status],
          reason: processingReason(unit.reason, locale)
        }));
        const unitPlaceholder = unitRows.length === 0 ? text(unavailable ? SUMMARY_COPY.unavailableSelection : selected ? SUMMARY_COPY.awaitingUnits : SUMMARY_COPY.notSelected) : null;
        replaceList(units, { rows: unitRows, placeholder: unitPlaceholder }, () => {
          const nodes = unitRows.map((item) => {
            const row = element(document, "div", {
              role: "unit",
              styles: { display: "grid", gridTemplateColumns: "36px 78px minmax(0,1fr)", gap: "6px", padding: "4px 6px", borderRadius: "5px", background: BINANCE_THEME.rowHighlight }
            });
            row.appendChild(element(document, "strong", { text: item.timeframe, styles: { color: BINANCE_THEME.text } }));
            row.appendChild(element(document, "span", { text: item.label, styles: { color: item.color } }));
            row.appendChild(element(document, "span", { text: item.reason, styles: { color: BINANCE_THEME.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }));
            return row;
          });
          if (unitPlaceholder !== null) nodes.push(element(document, "span", { text: unitPlaceholder, styles: { color: BINANCE_THEME.warningText, padding: "4px" } }));
          return nodes;
        });
        if (!unavailable && selected && matching.length === 0) statusMessages.push(text(SUMMARY_COPY.awaitingUnits));
        const counts = snapshot.delivery_counts;
        setElementText(delivery, text(SUMMARY_COPY.delivery(counts)));
        renderMissingSignals();
        renderNotices();
      },
      addEvents(incoming, observedAtMs = null) {
        assertLive();
        const firstCheck = lastEventsAt === null && observedAtMs !== null;
        if (observedAtMs !== null) lastEventsAt = observedAtMs;
        if (incoming.length > 0) {
          for (const event of incoming) {
            if (configuredTimeframes === null || configuredTimeframes.includes(event.timeframe)) eventRecords.set(event.event_id, event);
          }
          const ordered = [...eventRecords.values()].sort(newestSignalFirst);
          const counts = /* @__PURE__ */ new Map();
          const retained = ordered.filter((event) => {
            const count = (counts.get(event.timeframe) ?? 0) + 1;
            counts.set(event.timeframe, count);
            if (count <= STRATEGY29_RECENT_EVENTS_PER_TIMEFRAME) return true;
            eventRecords.delete(event.event_id);
            return false;
          });
          renderEvents(retained);
        } else if (firstCheck && eventRecords.size === 0) {
          renderEvents([]);
        }
        if (observedAtMs !== null) {
          setElementText(eventsFreshness, text(SUMMARY_COPY.eventsAt(formatClock(observedAtMs))));
        }
        renderMissingSignals();
      },
      clearEvents() {
        assertLive();
        eventRecords.clear();
        lastEventsAt = null;
        setElementText(eventsFreshness, text(SUMMARY_COPY.noEventsCheck));
        renderEvents([]);
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        resizeObserver.disconnect();
        eventRecords.clear();
        collapse.removeEventListener("click", onCollapse);
        position.destroy();
        panel.remove();
      },
      get size() {
        return eventRecords.size;
      }
    });
    return api;
  }

  // src/binance-strategy29-bollinger/remote-summary.js
  var STRATEGY29_PANEL_POSITION_KEY = "strategy29SummaryPanelPosition";
  var STRATEGY29_PANEL_COLLAPSED_KEY = "strategy29SummaryPanelCollapsed";
  var STRATEGY29_REMOTE_POLL_INTERVAL_MS = 5e3;
  function abortError(view, message) {
    const ErrorConstructor = view.DOMException ?? DOMException;
    return new ErrorConstructor(message, "AbortError");
  }
  function assertAdapters({ view, request, getValue, setValue, getGatewayState, createPanel, createClient }) {
    if (!view?.document || !view?.location) throw new TypeError("Strategy 29 remote summary requires a page window");
    for (const [name, value] of Object.entries({
      request,
      getValue,
      setValue,
      getGatewayState,
      createPanel,
      createClient
    })) {
      if (typeof value !== "function") throw new TypeError(`Strategy 29 remote summary ${name} is invalid`);
    }
  }
  function createStrategy29RemoteSummary({
    view,
    request,
    getValue,
    setValue,
    getGatewayState,
    createPanel = createStrategy29SummaryPanel,
    createClient = createStrategy29SummaryClient,
    pollIntervalMs = STRATEGY29_REMOTE_POLL_INTERVAL_MS,
    onModuleFailure
  }) {
    assertAdapters({ view, request, getValue, setValue, getGatewayState, createPanel, createClient });
    if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 1e3) throw new TypeError("Strategy 29 remote poll interval is invalid");
    if (typeof onModuleFailure !== "function") throw new TypeError("Strategy 29 remote summary onModuleFailure is invalid");
    let active = null;
    let disposed = false;
    let unsupportedRoute = null;
    let moduleFailure = null;
    let gatewayAvailable = false;
    let locale = resolveUiLocaleFromPathname(view.location.pathname);
    function isCurrent(context) {
      return !disposed && active === context && !context.abortController.signal.aborted;
    }
    function stopActive(reason = "Strategy 29 remote context retired") {
      if (!active) return;
      const context = active;
      active = null;
      context.abortController.abort(abortError(view, reason));
      context.panel.destroy();
    }
    function startContext(routeSymbol, gatewayState, canonicalSymbol) {
      const panel = createPanel(view.document, canonicalSymbol, {
        locale,
        loadPosition: () => getValue(STRATEGY29_PANEL_POSITION_KEY, null),
        savePosition: (position) => setValue(STRATEGY29_PANEL_POSITION_KEY, position),
        loadCollapsed: () => getValue(STRATEGY29_PANEL_COLLAPSED_KEY, true),
        saveCollapsed: (collapsed) => setValue(STRATEGY29_PANEL_COLLAPSED_KEY, collapsed)
      });
      const AbortControllerConstructor = view.AbortController ?? AbortController;
      const context = {
        routeSymbol,
        canonicalSymbol,
        gatewayState: { ...gatewayState },
        panel,
        abortController: new AbortControllerConstructor(),
        client: null,
        inFlight: false,
        failed: false,
        nextPollAtMs: 0,
        state: "idle",
        lastError: null,
        lastResult: null
      };
      active = context;
      if (!gatewayState.configured) {
        context.state = "configuration_required";
        panel.setConnection("configuration_required", SUMMARY_COPY.configuration);
        return context;
      }
      try {
        context.client = createClient({
          request,
          canonicalSymbol,
          maxPagesPerPoll: 2,
          onStatus: (snapshot) => {
            if (isCurrent(context)) context.panel.renderStatus(snapshot);
          },
          onEvents: (events, observedAtMs) => {
            if (isCurrent(context)) context.panel.addEvents(events, observedAtMs);
          },
          onCursorReset: () => {
            if (isCurrent(context)) context.panel.clearEvents();
          }
        });
      } catch (error) {
        context.failed = true;
        context.state = "stopped";
        context.lastError = error.message;
        panel.setConnection("stopped", SUMMARY_COPY.stopped(error.message));
        view.console.warn("[Strategy29 remote]", error.message);
      }
      return context;
    }
    function synchronizeContext() {
      if (!view.document.body) {
        unsupportedRoute = null;
        stopActive("Strategy 29 remote summary disabled");
        return null;
      }
      const routeSymbol = parseFuturesTradingSymbolFromPathname(view.location.pathname);
      if (!routeSymbol) {
        unsupportedRoute = null;
        stopActive("Strategy 29 route changed");
        return null;
      }
      const gatewayState = getGatewayState();
      gatewayAvailable = gatewayState.available;
      if (!gatewayState.available) {
        stopActive("Shared signal gateway unavailable");
        return null;
      }
      if (active?.routeSymbol === routeSymbol && active.gatewayState.settingsRevision === gatewayState.settingsRevision && active.gatewayState.configured === gatewayState.configured) return active;
      if (unsupportedRoute === routeSymbol) return null;
      unsupportedRoute = null;
      stopActive("Strategy 29 route changed");
      let canonicalSymbol;
      try {
        canonicalSymbol = routeSymbolToCanonical(routeSymbol);
      } catch (error) {
        unsupportedRoute = routeSymbol;
        stopActive("Strategy 29 remote context initialization failed");
        view.console.warn("[Strategy29 remote]", error.message);
        return null;
      }
      return startContext(routeSymbol, gatewayState, canonicalSymbol);
    }
    function sampleRemote(nowMs) {
      if (disposed || view.document.hidden) return;
      synchronizeLocale();
      const context = synchronizeContext();
      if (!context || !context.client || context.inFlight || context.failed || nowMs < context.nextPollAtMs) return;
      if (context.abortController.signal.aborted) {
        const AbortControllerConstructor = view.AbortController ?? AbortController;
        context.abortController = new AbortControllerConstructor();
      }
      const controller = context.abortController;
      const ownsRequest = () => isCurrent(context) && context.abortController === controller && getGatewayState().settingsRevision === context.gatewayState.settingsRevision;
      context.nextPollAtMs = nowMs + pollIntervalMs;
      context.inFlight = true;
      if (context.state === "idle") {
        context.state = "connecting";
        context.panel.setConnection("connecting", SUMMARY_COPY.connecting);
      }
      return context.client.poll(controller.signal).then((result) => {
        if (!ownsRequest()) return;
        context.lastResult = result;
        context.lastError = null;
        context.state = result.state;
        const presentation = {
          connected: ["connected", result.hasMore ? SUMMARY_COPY.moreHistory : SUMMARY_COPY.connected],
          unavailable: ["unavailable", SUMMARY_COPY.unavailable],
          module_disabled: ["module_disabled", SUMMARY_COPY.moduleDisabled],
          gateway_unavailable: ["gateway_unavailable", SUMMARY_COPY.gatewayUnavailable],
          incompatible: ["incompatible", SUMMARY_COPY.incompatible]
        }[result.state];
        if (!presentation) throw new Error(`Strategy 29 remote state is invalid: ${result.state}`);
        context.panel.setConnection(...presentation);
      }).catch((error) => {
        if (!ownsRequest() || error?.name === "AbortError") return;
        context.lastError = error.message;
        if (error instanceof Strategy29GatewayTransportError) {
          context.state = "disconnected";
          context.panel.setConnection("disconnected", SUMMARY_COPY.disconnected);
        } else {
          context.state = "stopped";
          context.failed = true;
          context.panel.setConnection("stopped", SUMMARY_COPY.stopped(error.message));
        }
        view.console.warn("[Strategy29 remote]", error.message);
      }).finally(() => {
        if (ownsRequest()) context.inFlight = false;
      });
    }
    function failModule(error) {
      moduleFailure = error.message;
      stopActive("Strategy 29 remote provider failed");
      onModuleFailure(SUMMARY_COPY.stopped(moduleFailure));
      view.console.warn("[Strategy29 remote]", error.message);
    }
    function sample(nowMs = Date.now()) {
      if (disposed || view.document.hidden) return;
      if (moduleFailure !== null) return;
      try {
        return sampleRemote(nowMs)?.catch(failModule);
      } catch (error) {
        failModule(error);
      }
    }
    function restart() {
      unsupportedRoute = null;
      stopActive("Strategy 29 remote settings changed");
      if (!disposed) void sample(Date.now());
    }
    function synchronizeLocale() {
      const current = resolveUiLocaleFromPathname(view.location.pathname);
      if (current === locale) return;
      locale = current;
      active?.panel.setLocale(locale);
    }
    return Object.freeze({
      sample,
      pause() {
        if (!active) return;
        active.abortController.abort(abortError(view, "Strategy 29 remote summary paused"));
        active.inFlight = false;
        active.nextPollAtMs = 0;
      },
      restart,
      dispose() {
        if (disposed) return;
        disposed = true;
        stopActive("Strategy 29 remote summary disposed");
      },
      get diagnostics() {
        return Object.freeze({
          contextPresent: active !== null,
          canonicalSymbol: active?.canonicalSymbol ?? null,
          gatewayRevision: active?.gatewayState.settingsRevision ?? null,
          state: moduleFailure !== null ? "stopped" : active?.state ?? (unsupportedRoute ? "unsupported_route" : !gatewayAvailable ? "waiting_for_gateway" : "waiting_for_route"),
          inFlight: active?.inFlight ?? false,
          stopped: moduleFailure !== null || (active?.failed ?? false),
          lastError: moduleFailure ?? active?.lastError ?? null,
          lastResult: active?.lastResult ?? null,
          cursor: active?.client?.diagnostics.cursor ?? null,
          specVersion: STRATEGY29_API_SPEC_VERSION,
          referenceSha256: STRATEGY29_REFERENCE_SHA256
        });
      }
    });
  }

  // src/binance-strategy29-bollinger/dom/strategy29-status-badge.js
  var STRATEGY29_STATUS_BADGE_ID = "jh-strategy29-status";
  var STYLE_ID = "jh-strategy29-status-style";
  var HOST_ATTR = "data-jh-strategy29-status-host";
  var CHART_ROOT_SELECTOR2 = ".chart-widget-root";
  function isVisible(element2) {
    if (!element2.getClientRects().length) return false;
    const rect = element2.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }
  function createStrategy29StatusBadge(document) {
    function ensureStyle() {
      if (document.getElementById(STYLE_ID)) return;
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = `[${HOST_ATTR}]{position:relative!important}`;
      document.head.append(style);
    }
    function releaseHost(badge) {
      const host = badge.parentElement;
      if (host?.hasAttribute(HOST_ATTR)) host.removeAttribute(HOST_ATTR);
    }
    function remove() {
      const badge = document.getElementById(STRATEGY29_STATUS_BADGE_ID);
      if (!badge) return;
      releaseHost(badge);
      badge.remove();
    }
    function render(label, details) {
      if (details.length === 0) {
        remove();
        return;
      }
      if (!document.body || !document.head) return;
      ensureStyle();
      const chartRoots = Array.from(document.querySelectorAll(CHART_ROOT_SELECTOR2)).filter(isVisible);
      const host = chartRoots.length === 1 ? chartRoots[0] : document.body;
      let badge = document.getElementById(STRATEGY29_STATUS_BADGE_ID);
      if (!badge) {
        badge = document.createElement("div");
        badge.id = STRATEGY29_STATUS_BADGE_ID;
        badge.setAttribute("role", "status");
      }
      if (badge.parentElement !== host) {
        if (badge.parentElement) releaseHost(badge);
        if (host !== document.body) host.setAttribute(HOST_ATTR, "");
        host.append(badge);
      }
      const placement = host === document.body ? "position:fixed;top:8px;right:8px" : "position:absolute;top:8px;right:72px";
      badge.style.cssText = `${placement};z-index:${BINANCE_SCRIPT_LAYERS.status};padding:2px 6px;background:${BINANCE_THEME.warningSurface};color:${BINANCE_THEME.text};border:1px solid ${BINANCE_THEME.yellow};border-radius:4px;font:12px/16px sans-serif;white-space:nowrap;cursor:help`;
      if (badge.textContent !== label) badge.textContent = label;
      const title = details.join("\n");
      if (badge.title !== title) badge.title = title;
      badge.setAttribute("aria-label", `${label} ${title}`);
    }
    return Object.freeze({ render, remove });
  }

  // src/shared/signal-gateway-bridge.js
  var SIGNAL_GATEWAY_BRIDGE = Symbol.for("jh-userscripts.signal-gateway");
  var MAX_RESPONSE_LENGTH = 2 * 1024 * 1024;

  // src/binance-strategy29-bollinger/runtime.js
  var INSTANCE = Symbol.for("jh-userscripts.strategy29-bollinger");
  function installStrategy29(view, remoteAdapters = null) {
    if (view[INSTANCE] !== void 0) return view[INSTANCE];
    const document = view.document;
    let timer = null;
    let failed = null;
    let disposed = false;
    let removeRouteListener = null;
    let remoteFailure = null;
    const statusBadge = createStrategy29StatusBadge(document);
    const remoteSummary = remoteAdapters === null ? null : createStrategy29RemoteSummary({
      view,
      ...remoteAdapters,
      onModuleFailure(copy) {
        remoteFailure = copy;
        renderStatus();
      }
    });
    function renderStatus() {
      if (disposed) {
        statusBadge.remove();
        return;
      }
      const chartFailure = monitor.chartFailure;
      const problems = [
        failed ?? (chartFailure === null ? null : SUMMARY_COPY.chartStopped(chartFailure)),
        remoteFailure,
        document.readyState === "complete" && isFuturesTradingPathname(view.location.pathname) && view[SIGNAL_GATEWAY_BRIDGE]?.version !== 1 ? SUMMARY_COPY.upgradeClient : null
      ].filter((copy) => copy !== null);
      const locale = resolveUiLocaleFromPathname(view.location.pathname);
      statusBadge.render(
        formatLocalizedText(SUMMARY_COPY.statusBadge, locale),
        problems.map((copy) => formatLocalizedText(copy, locale))
      );
    }
    const monitor = createBollingerMonitor({
      document,
      getCurrentSymbol: () => parseFuturesTradingSymbolFromPathname(view.location.pathname),
      isFuturesTradingPage: () => !disposed && !failed && isFuturesTradingPathname(view.location.pathname),
      isTradingViewDrawingMutationBusy: () => isChartMutationBlocked(view),
      err: (...args) => view.console.error("[Strategy29]", ...args),
      warn: (...args) => view.console.warn("[Strategy29]", ...args)
    });
    function pause() {
      if (timer !== null) view.clearInterval(timer);
      timer = null;
      monitor.stop();
      remoteSummary?.pause();
    }
    function fail(message) {
      failed = message;
      pause();
      remoteSummary?.dispose();
      renderStatus();
    }
    function sample() {
      if (disposed || document.hidden) return;
      if (failed) {
        renderStatus();
        return;
      }
      ensureSpaRouteChangePatched(view);
      void remoteSummary?.sample(Date.now());
      if (!isFuturesTradingPathname(view.location.pathname)) {
        monitor.stop();
        renderStatus();
        return;
      }
      void monitor.tick().catch((error) => fail(SUMMARY_COPY.localStopped(error.message)));
      renderStatus();
    }
    function resume() {
      if (disposed || failed || document.hidden) return;
      sample();
      if (!failed && timer === null) timer = view.setInterval(sample, 1e3);
    }
    function onVisibility() {
      if (document.hidden) pause();
      else resume();
    }
    function onPageHide(event) {
      if (event.persisted) pause();
      else runtime.dispose();
    }
    function onPageShow() {
      resume();
    }
    const runtime = Object.freeze({
      get diagnostics() {
        return {
          ...monitor.diagnostics,
          runtimeFailure: failed === null ? null : formatLocalizedText(failed, "en"),
          disposed,
          timerRunning: timer !== null,
          remoteSummary: remoteSummary?.diagnostics ?? Object.freeze({ enabled: false, state: "unavailable_in_this_installation" })
        };
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        pause();
        remoteSummary?.dispose();
        removeRouteListener();
        document.removeEventListener("visibilitychange", onVisibility);
        document.removeEventListener("DOMContentLoaded", renderStatus);
        view.removeEventListener("load", sample);
        view.removeEventListener("pagehide", onPageHide);
        view.removeEventListener("pageshow", onPageShow);
        statusBadge.remove();
      }
    });
    Object.defineProperty(view, INSTANCE, { value: runtime });
    Object.defineProperty(view, "__TM_STRATEGY29_DEBUG__", { value: runtime });
    removeRouteListener = installSpaRouteChangeListener(view, sample);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("DOMContentLoaded", renderStatus, { once: true });
    view.addEventListener("load", sample, { once: true });
    view.addEventListener("pagehide", onPageHide);
    view.addEventListener("pageshow", onPageShow);
    resume();
    return runtime;
  }

  // src/binance-strategy29-bollinger/core/shared-gateway-client.js
  function createSharedGatewayClient(view) {
    function bridge() {
      const value = view[SIGNAL_GATEWAY_BRIDGE];
      if (value === void 0) return null;
      if (value.version !== 1 || typeof value.getState !== "function" || typeof value.request !== "function") {
        throw new TypeError("Shared signal gateway version is incompatible; update both scripts and reload");
      }
      return value;
    }
    function getGatewayState() {
      const api = bridge();
      if (api === null) return { available: false, configured: false, settingsRevision: null };
      const state = api.getState();
      if (typeof state.available !== "boolean" || typeof state.configured !== "boolean" || !Number.isSafeInteger(state.settingsRevision) || state.settingsRevision < 0) {
        throw new TypeError("Shared signal gateway state is invalid");
      }
      return { available: state.available, configured: state.configured, settingsRevision: state.settingsRevision };
    }
    return Object.freeze({
      getGatewayState,
      async request({ path, signal }) {
        const api = bridge();
        if (api === null) throw new Strategy29GatewayTransportError("Shared signal gateway is unavailable");
        const revision = api.getState().settingsRevision;
        const result = await api.request(path, signal);
        if (signal.aborted) throw signal.reason;
        if (view[SIGNAL_GATEWAY_BRIDGE] !== api || api.getState().settingsRevision !== revision || result.kind === "aborted") {
          throw new view.DOMException("Shared signal gateway request retired", "AbortError");
        }
        if (result.kind === "transport_error") throw new Strategy29GatewayTransportError("Shared signal gateway transport failure");
        if (result.kind !== "response" || !Number.isInteger(result.status) || typeof result.responseText !== "string" || Object.keys(result).sort().join(",") !== "kind,responseText,status") {
          throw new TypeError("Shared signal gateway response is invalid");
        }
        return { status: result.status, responseText: result.responseText };
      }
    });
  }

  // src/binance-strategy29-bollinger/index.user.js
  installStrategy29(unsafeWindow, {
    ...createSharedGatewayClient(unsafeWindow),
    getValue: GM_getValue,
    setValue: GM_setValue
  });
})();
