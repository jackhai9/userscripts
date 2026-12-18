import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { JSDOM } from 'jsdom';
import { captureThrownError } from '../../helpers/orderbook-migration-errors.js';
import { NativeOrderRowShapeError, readNativeReplacementOrder } from '../../../src/binance-orderbook-trade/dom/open-order-rows.js';

const h = React.createElement;
const SYMBOL = 'AINUSDT';
const order = (orderId, executedQty) => ({
  symbol: SYMBOL, orderId, clientOrderId: `client-${orderId}`, origQty: '10', executedQty,
});
function OrderRow(props) {
  return h('div', { 'data-order-id': props.orderId }, `${props.origQty}/${props.executedQty}`);
}
const FillComparedRow = React.memo(OrderRow, (previous, next) => (
  previous.orderId === next.orderId && previous.executedQty === next.executedQty
));

function mount(t) {
  const dom = new JSDOM('<main></main>');
  const previousWindow = globalThis.window;
  globalThis.window = dom.window;
  const root = createRoot(dom.window.document.querySelector('main'));
  t.after(() => { flushSync(() => root.unmount()); globalThis.window = previousWindow; dom.window.close(); });
  const row = orderId => dom.window.document.querySelector(`[data-order-id="${orderId}"]`);
  return { root, row };
}

function readShownAndPreflight(row) {
  const [, executedQty] = row.textContent.split('/');
  return { shown: executedQty, preflight: readNativeReplacementOrder(row, SYMBOL) };
}

for (const [name, Row] of [['plain', OrderRow], ['fill-compared memo', FillComparedRow]]) {
  test(`user reads the fill shown after every list commit of a ${name} order row`, t => {
    // Given a real React list renders two untouched open orders
    const { root, row } = mount(t);
    const render = (first, second) => flushSync(() => root.render(h('div', null,
      h(Row, { key: 1, ...order(1, first) }), h(Row, { key: 2, ...order(2, second) }))));
    render('0', '0');

    // When partial fills and sibling-only fills commit on alternating fiber branches
    const observed = [['6', '0'], ['6', '1'], ['7', '1'], ['7', '2'], ['8', '2'], ['8', '3']].map(([first, second]) => {
      render(first, second);
      return readShownAndPreflight(row(1));
    });

    // Then every preflight uses the committed fill the page displays
    assert.deepEqual(observed.map(value => value.shown), ['6', '6', '7', '7', '8', '8']);
    assert.deepEqual(observed.map(value => value.preflight.executedQty), ['6', '6', '7', '7', '8', '8']);
    assert.deepEqual(observed.map(value => value.preflight.remainingQty), ['4', '4', '3', '3', '2', '2']);
  });
}

test('user reads the latest fill while unrelated account updates leave the order list unchanged', t => {
  // Given a memoized order list beside an independently updating account section
  const { root, row } = mount(t);
  let setOrders;
  let setAccount;
  const OrderList = React.memo(({ orders }) => h('div', null, orders.map(item => h(OrderRow, { key: item.orderId, ...item }))));
  function OrdersHolder() {
    const [orders, update] = React.useState([order(1, '0'), order(2, '0')]);
    setOrders = update;
    return h(OrderList, { orders });
  }
  function AccountSection() {
    const [revision, update] = React.useState(0);
    setAccount = update;
    return h('p', null, revision);
  }
  flushSync(() => root.render(h('section', null, h(OrdersHolder), h(AccountSection))));

  // When one partial fill commits and later commits bail out above the order rows
  flushSync(() => setOrders([order(1, '6'), order(2, '0')]));
  const afterFill = readShownAndPreflight(row(1));
  const afterUnrelated = [1, 2, 3].map(revision => {
    flushSync(() => setAccount(revision));
    return readShownAndPreflight(row(1));
  });

  // Then each preflight releases only the quantity still open
  assert.equal(afterFill.shown, '6');
  assert.equal(afterFill.preflight.remainingQty, '4');
  assert.deepEqual(afterUnrelated.map(value => value.shown), ['6', '6', '6']);
  assert.deepEqual(afterUnrelated.map(value => value.preflight.remainingQty), ['4', '4', '4']);
});

test('user stops preflight for an order row React has already unmounted', t => {
  // Given a real React order row has been rendered
  const { root, row } = mount(t);
  flushSync(() => root.render(h('div', null, h(OrderRow, order(1, '6')))));
  const removedRow = row(1);

  // When the list commits without that order
  flushSync(() => root.render(h('div', null)));
  const error = captureThrownError(() => readNativeReplacementOrder(removedRow, SYMBOL));

  // Then the removed row cannot authorize a cancellation
  assert.equal(removedRow.isConnected, false);
  assert.equal(error?.message, '无法确认原生订单编号，已停止撤单');
  assert.equal(error instanceof NativeOrderRowShapeError, false);
});

test('user learns that a mounted order row no longer carries Binance\'s order props', t => {
  // Given a row component that renders the order without passing its ids on props
  const { root, row } = mount(t);
  const RenamedRow = ({ item }) => h('div', { 'data-order-id': item.orderId }, item.origQty);
  flushSync(() => root.render(h('div', null, h(RenamedRow, { item: order(1, '0') }))));

  // When the cancellation preflight reads the mounted row
  const error = captureThrownError(() => readNativeReplacementOrder(row(1), SYMBOL));

  // Then the read stops with the error that marks a changed row component
  assert.equal(error instanceof NativeOrderRowShapeError, true);
  assert.equal(error.message, '无法确认原生订单编号，已停止撤单');
});
