(() => {
  'use strict';

  const root = document.documentElement;
  root.classList.add('js');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

  /** Browser storage is a convenience only; private windows may refuse it. */
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* not persisted */ } },
  };

  const lang = () => root.dataset.lang;
  const theme = () => root.dataset.theme || (systemDark.matches ? 'dark' : 'light');
  const listeners = new Set();
  const notify = () => listeners.forEach((listener) => listener());

  /* ---------------------------------------------------------------
     Language & theme
     --------------------------------------------------------------- */
  function applyLanguageAttributes() {
    const current = lang();
    root.lang = current === 'zh' ? 'zh-CN' : 'en';
    for (const element of $$('[data-zh-label]')) element.setAttribute('aria-label', element.dataset[`${current}Label`]);
    for (const element of $$('[data-zh-alt]')) element.setAttribute('alt', element.dataset[`${current}Alt`]);
    document.title = current === 'zh'
      ? '3535267 — 浏览器里的交易台 · Binance 合约油猴脚本'
      : '3535267 — Your trading desk, right in the tab · Binance futures userscripts';
  }

  $('[data-lang-toggle]').addEventListener('click', () => {
    root.dataset.lang = lang() === 'zh' ? 'en' : 'zh';
    store.set('lang', lang());
    applyLanguageAttributes();
    notify();
  });

  $('[data-theme-toggle]').addEventListener('click', (event) => {
    const next = theme() === 'dark' ? 'light' : 'dark';
    const commit = () => {
      root.dataset.theme = next;
      store.set('theme', next);
      notify();
    };
    if (!document.startViewTransition || reduceMotion.matches) return commit();
    const { clientX: x, clientY: y } = event;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(commit).ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 700, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    });
  });
  systemDark.addEventListener('change', () => { if (!root.dataset.theme) notify(); });

  /* Product imagery follows the page language and theme. */
  function syncShots() {
    const locale = lang() === 'zh' ? 'zh-CN' : 'en';
    for (const image of $$('[data-shot]')) {
      const next = `/assets/shots/${image.dataset.shot}-${locale}-${theme()}.png`;
      if (image.getAttribute('src') !== next) image.src = next;
    }
  }
  listeners.add(syncShots);
  applyLanguageAttributes();
  syncShots();

  /* ---------------------------------------------------------------
     Navigation chrome
     --------------------------------------------------------------- */
  const nav = $('[data-nav]');
  const progress = $('.progress');
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - innerHeight;
      progress.style.setProperty('--progress', max > 0 ? (scrollY / max).toFixed(4) : 0);
      nav.classList.toggle('is-scrolled', scrollY > 24);
      ticking = false;
    });
  }
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------------------------------------------------------------
     Reveal on scroll
     --------------------------------------------------------------- */
  for (const heading of $$('[data-split]')) {
    $$('.line', heading).forEach((line, index) => {
      const inner = document.createElement('span');
      while (line.firstChild) inner.append(line.firstChild);
      inner.style.setProperty('--i', index % 2);
      line.append(inner);
    });
  }
  for (const group of $$('[data-reveal-group]')) [...group.children].forEach((child, index) => child.style.setProperty('--i', index));

  const revealObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-in');
      revealObserver.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
  $$('[data-reveal], [data-reveal-group], [data-split], [data-chart]').forEach((element) => revealObserver.observe(element));

  /* ---------------------------------------------------------------
     Micro-interactions
     --------------------------------------------------------------- */
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  for (const button of $$('[data-magnetic]')) {
    button.addEventListener('pointermove', (event) => {
      if (!finePointer.matches || reduceMotion.matches) return;
      const rect = button.getBoundingClientRect();
      const dx = (event.clientX - rect.left - rect.width / 2) * 0.18;
      const dy = (event.clientY - rect.top - rect.height / 2) * 0.28;
      button.style.transform = `translate(${dx}px, ${dy}px)`;
    });
    button.addEventListener('pointerleave', () => { button.style.transform = ''; });
  }
  for (const figure of $$('[data-tilt]')) {
    const frame = $('.shot__frame', figure);
    figure.addEventListener('pointermove', (event) => {
      if (!finePointer.matches || reduceMotion.matches) return;
      const rect = frame.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width - 0.5;
      const py = (event.clientY - rect.top) / rect.height - 0.5;
      frame.style.transform = `perspective(1400px) rotateX(${(-py * 7).toFixed(2)}deg) rotateY(${(px * 9).toFixed(2)}deg)`;
    });
    figure.addEventListener('pointerleave', () => { frame.style.transform = ''; });
  }

  /* Counters ease up once when the numbers enter view. */
  const formatCount = (value, suffix) => `${Math.round(value).toLocaleString('en-US')}${suffix || ''}`;
  const countObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      countObserver.unobserve(entry.target);
      const target = Number(entry.target.dataset.count);
      const suffix = entry.target.dataset.suffix;
      if (reduceMotion.matches) continue;
      const start = performance.now();
      const duration = 1600;
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        entry.target.textContent = formatCount(target * (1 - (1 - t) ** 4), suffix);
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }, { threshold: 0.6 });
  $$('[data-count]').forEach((element) => countObserver.observe(element));

  /* ---------------------------------------------------------------
     Hero ladder — a simulated book, clearly labelled as such
     --------------------------------------------------------------- */
  const ladder = $('[data-ladder]');
  if (ladder) {
    const LEVELS = 7;
    const TICK = 0.5;
    const asksList = $('[data-asks]', ladder);
    const bidsList = $('[data-bids]', ladder);
    const midEl = $('[data-mid]', ladder);
    const markEl = $('[data-mark]', ladder);
    const statusEl = $('[data-status]', ladder);
    const cursor = $('[data-cursor]', ladder);
    const priceFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const sizeFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
    let mid = 43271.5;
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const makeRows = (list) => Array.from({ length: LEVELS }, () => {
      const row = document.createElement('li');
      row.innerHTML = '<span></span><span></span><span></span>';
      list.append(row);
      return row;
    });
    const askRows = makeRows(asksList);
    const bidRows = makeRows(bidsList);
    const sizes = { ask: askRows.map(() => 0.2 + random() * 3), bid: bidRows.map(() => 0.2 + random() * 3) };

    function paint(flashIndex = -1, flashSide = '') {
      const render = (rows, side) => {
        let total = 0;
        const cumulative = sizes[side].map((size) => (total += size));
        const max = cumulative.at(-1);
        rows.forEach((row, index) => {
          // Asks render top-down from the farthest level; bids from the nearest.
          const level = side === 'ask' ? LEVELS - 1 - index : index;
          // The middle figure is the last trade, which sits on the best bid; levels stay on the 0.5 tick grid.
          const price = side === 'ask' ? mid + TICK * (level + 1) : mid - TICK * level;
          const [priceCell, sizeCell, totalCell] = row.children;
          priceCell.textContent = priceFormat.format(price);
          sizeCell.textContent = sizeFormat.format(sizes[side][level]);
          totalCell.textContent = sizeFormat.format(cumulative[level]);
          row.style.setProperty('--depth', (cumulative[level] / max).toFixed(3));
          row.dataset.price = price.toFixed(1);
          row.dataset.side = side;
          if (side === flashSide && level === flashIndex) {
            row.classList.remove('is-flash');
            void row.offsetWidth;
            row.classList.add('is-flash');
          }
        });
      };
      render(askRows, 'ask');
      render(bidRows, 'bid');
    }

    function step() {
      const drift = random() < 0.5 ? -TICK : TICK;
      const previous = mid;
      if (random() < 0.42) mid = Math.max(1, mid + drift);
      const side = random() < 0.5 ? 'ask' : 'bid';
      const level = Math.floor(random() ** 1.6 * LEVELS);
      sizes[side][level] = Math.max(0.05, sizes[side][level] + (random() - 0.45) * 1.2);
      paint(level, side);
      midEl.textContent = priceFormat.format(mid);
      markEl.textContent = priceFormat.format(mid - 2.6 + random() * 0.6);
      midEl.classList.toggle('is-up', mid > previous);
      midEl.classList.toggle('is-down', mid < previous);
    }

    const copy = {
      idle: { zh: '空闲 · 点击任意价位下单', en: 'Idle · click any level to place an order' },
      preparing: (action, price) => ({ zh: `单击${action.zh}准备中 · ${price}`, en: `${action.en} single order preparing · ${price}` }),
      submitted: (action, qty, price) => ({ zh: `单击${action.zh}已提交 · ${qty} BTC @ ${price}`, en: `${action.en} single order submitted · ${qty} BTC @ ${price}` }),
    };
    const actions = { bid: { zh: '开多', en: 'Open Long' }, ask: { zh: '开空', en: 'Open Short' } };
    let status = copy.idle;
    let statusKind = '';
    const renderStatus = () => {
      statusEl.textContent = status[lang()];
      statusEl.classList.toggle('is-live', statusKind === 'live');
      statusEl.classList.toggle('is-done', statusKind === 'done');
    };
    listeners.add(renderStatus);

    let busy = false;
    function placeDemoOrder(row) {
      if (busy) return;
      busy = true;
      const side = row.dataset.side === 'ask' ? 'ask' : 'bid';
      const price = priceFormat.format(Number(row.dataset.price));
      row.classList.remove('is-hit');
      void row.offsetWidth;
      row.classList.add('is-hit');
      status = copy.preparing(actions[side], price);
      statusKind = 'live';
      renderStatus();
      setTimeout(() => {
        status = copy.submitted(actions[side], '0.002', price);
        statusKind = 'done';
        renderStatus();
        setTimeout(() => { status = copy.idle; statusKind = ''; renderStatus(); busy = false; }, 2600);
      }, 700);
    }
    ladder.addEventListener('click', (event) => {
      const row = event.target.closest('.ladder__book li');
      if (row) placeDemoOrder(row);
    });

    /* An unattended cursor demonstrates the click until the visitor interacts. */
    let touched = false;
    ladder.addEventListener('pointerenter', () => { touched = true; cursor.classList.remove('is-visible'); });
    function autoplay() {
      if (touched || reduceMotion.matches || document.hidden || busy) return;
      const rows = random() < 0.5 ? bidRows.slice(0, 4) : askRows.slice(-4);
      const row = rows[Math.floor(random() * rows.length)];
      const box = ladder.getBoundingClientRect();
      const target = row.getBoundingClientRect();
      cursor.style.setProperty('--cx', `${(target.left - box.left + target.width * 0.22).toFixed(0)}px`);
      cursor.style.setProperty('--cy', `${(target.top - box.top + target.height * 0.45).toFixed(0)}px`);
      cursor.classList.add('is-visible');
      setTimeout(() => {
        if (touched) return;
        cursor.classList.remove('is-click');
        void cursor.offsetWidth;
        cursor.classList.add('is-click');
        placeDemoOrder(row);
      }, 1150);
    }

    paint();
    renderStatus();
    let running = false;
    const ladderObserver = new IntersectionObserver(([entry]) => { running = entry.isIntersecting; });
    ladderObserver.observe(ladder);
    setInterval(() => { if (running && !document.hidden && !reduceMotion.matches) step(); }, 650);
    setTimeout(autoplay, 1800);
    setInterval(() => { if (running) autoplay(); }, 5200);
  }

  /* ---------------------------------------------------------------
     Data demo — the generated panels inside a sandboxed frame
     --------------------------------------------------------------- */
  const stage = $('.stage');
  if (stage) {
    const frame = $('[data-demo]', stage);
    const seg = $('.seg', stage);
    const thumb = document.createElement('span');
    thumb.className = 'seg__thumb';
    seg.prepend(thumb);
    /* Two default-positioned panels overlap in a phone-width frame; show one there, switchable by tab. */
    let selection = matchMedia('(max-width: 760px)').matches ? 'trading' : 'both';
    for (const button of $$('button', seg)) button.setAttribute('aria-selected', String(button.dataset.selection === selection));
    let started = false;

    const moveThumb = () => {
      const active = $('[aria-selected="true"]', seg);
      thumb.style.width = `${active.offsetWidth}px`;
      thumb.style.transform = `translateX(${active.offsetLeft}px)`;
    };
    function load() {
      started = true;
      stage.classList.add('is-running');
      frame.classList.remove('is-ready');
      const params = new URLSearchParams({ locale: lang() === 'zh' ? 'zh-CN' : 'en', theme: theme(), selection });
      frame.onload = () => frame.classList.add('is-ready');
      frame.src = `/demo/data-panels?${params}`;
    }
    for (const button of $$('button', seg)) {
      button.addEventListener('click', () => {
        for (const other of $$('button', seg)) other.setAttribute('aria-selected', String(other === button));
        selection = button.dataset.selection;
        moveThumb();
        load();
      });
    }
    $('[data-demo-start]', stage).addEventListener('click', load);
    listeners.add(() => { moveThumb(); if (started) load(); });
    addEventListener('resize', moveThumb);
    document.fonts?.ready.then(moveThumb);
    moveThumb();
    new IntersectionObserver(([entry], observer) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      if (!started) load();
    }, { rootMargin: '200px 0px' }).observe(stage);
  }

  /* ---------------------------------------------------------------
     Signal chart illustration
     --------------------------------------------------------------- */
  const chart = $('[data-chart]');
  if (chart) {
    const ns = 'http://www.w3.org/2000/svg';
    const el = (name, attrs, parent) => {
      const node = document.createElementNS(ns, name);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      parent?.append(node);
      return node;
    };
    const W = 960; const H = 360; const PAD = 24; const N = 46;
    let s = 42;
    const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    const candles = [];
    let price = 100;
    for (let index = 0; index < N; index += 1) {
      // A drawdown into a reversal, then a recovery — the shape the markers annotate.
      const trend = index < 18 ? -0.9 : index < 24 ? 0.1 : 0.95;
      const open = price;
      const close = open + trend + (rnd() - 0.5) * 3.2;
      const high = Math.max(open, close) + rnd() * 1.6;
      const low = Math.min(open, close) - rnd() * 1.6;
      const volume = 0.4 + rnd() * 0.6 + (index === 22 ? 1.2 : 0);
      candles.push({ open, close, high, low, volume });
      price = close;
    }
    const lows = candles.map((c) => c.low); const highs = candles.map((c) => c.high);
    const min = Math.min(...lows) - 4; const max = Math.max(...highs) + 6;
    const x = (index) => PAD + (index + 0.5) * ((W - PAD * 2) / N);
    const y = (value) => PAD + (1 - (value - min) / (max - min)) * (H - PAD * 2);
    const bodyWidth = ((W - PAD * 2) / N) * 0.56;

    const grid = $('[data-grid]', chart);
    for (let row = 1; row < 5; row += 1) el('line', { x1: 0, x2: W, y1: (H / 5) * row, y2: (H / 5) * row }, grid);

    const window20 = (index) => candles.slice(Math.max(0, index - 11), index + 1).map((c) => c.close);
    const avg = (values) => values.reduce((a, b) => a + b, 0) / values.length;
    const sd = (values) => { const m = avg(values); return Math.sqrt(avg(values.map((v) => (v - m) ** 2))); };
    const midPts = []; const upper = []; const lower = [];
    candles.forEach((_, index) => {
      const values = window20(index);
      const m = avg(values); const d = sd(values) * 2 + 2.4;
      midPts.push([x(index), y(m)]); upper.push([x(index), y(m + d)]); lower.push([x(index), y(m - d)]);
    });
    const line = (points) => points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
    $('[data-band]', chart).setAttribute('d', `${line(upper)} ${line([...lower].reverse()).replace('M', 'L')} Z`);
    $('[data-midline]', chart).setAttribute('d', line(midPts));

    const group = $('[data-candles]', chart);
    candles.forEach((candle, index) => {
      const up = candle.close >= candle.open;
      const g = el('g', { class: `candle candle--${up ? 'up' : 'down'}`, style: `--i:${index}` }, group);
      el('line', { x1: x(index), x2: x(index), y1: y(candle.high), y2: y(candle.low) }, g);
      const top = y(Math.max(candle.open, candle.close));
      el('rect', { x: x(index) - bodyWidth / 2, y: top, width: bodyWidth, height: Math.max(1.5, y(Math.min(candle.open, candle.close)) - top) }, g);
    });

    const markers = $('[data-markers]', chart);
    const labelNodes = [];
    const setLabel = (node, label) => { labelNodes.push([node, label]); node.textContent = label[lang()]; };
    listeners.add(() => labelNodes.forEach(([node, label]) => { node.textContent = label[lang()]; }));
    const addArrow = (index, direction, label, order) => {
      const candle = candles[index];
      const up = direction === 'up';
      const anchorY = up ? y(candle.low) + 10 : y(candle.high) - 10;
      // The outer group positions; the inner group carries the CSS entrance transform.
      const g = el('g', { class: `marker marker--${direction}`, style: `--i:${order}` }, el('g', { transform: `translate(${x(index).toFixed(1)} ${anchorY.toFixed(1)})` }, markers));
      el('path', { d: up ? 'M0 0 L7 12 L2.5 12 L2.5 20 L-2.5 20 L-2.5 12 L-7 12 Z' : 'M0 0 L7 -12 L2.5 -12 L2.5 -20 L-2.5 -20 L-2.5 -12 L-7 -12 Z' }, g);
      setLabel(el('text', { x: 10, y: up ? 18 : -12 }, g), label);
    };
    const addEvent = (index, label, order) => {
      const candle = candles[index];
      const g = el('g', { class: 'marker marker--event', style: `--i:${order}` }, el('g', { transform: `translate(${x(index).toFixed(1)} ${(y(candle.high) - 18).toFixed(1)})` }, markers));
      el('circle', { r: 5 }, g);
      setLabel(el('text', { x: 10, y: 4 }, g), label);
    };
    // Labels are the scripts' own signal names.
    addArrow(9, 'down', { zh: 'S29 · 看跌预警', en: 'S29 · Bearish warning' }, 0);
    addEvent(16, { zh: 'S27 · 卖出推动失效', en: 'S27 · Sell impact failure' }, 1);
    addArrow(22, 'up', { zh: 'S31 · 放量反转', en: 'S31 · Volume reversal' }, 2);
    addArrow(30, 'up', { zh: 'S29 · 看涨确认', en: 'S29 · Bullish confirmed' }, 3);
  }
})();
