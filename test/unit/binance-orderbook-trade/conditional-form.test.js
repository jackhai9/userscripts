import assert from 'node:assert/strict';
import test from 'node:test';

import {
  findConditionalFormSelects,
  findConditionalSelectOption,
  findConditionalSelectTrigger,
  isConditionalTakeProfitStopLossChecked,
} from '../../../src/binance-orderbook-trade/dom/conditional-form.js';
import { findActiveTradeInputs } from '../../../src/binance-orderbook-trade/dom/trade-form.js';
import { loadFixtureDom } from '../../helpers/dom.js';

const PANEL_ID = 'jh-panel';
const isVisibleElement = element => !element.closest('[data-hidden]');
const options = { panelId: PANEL_ID, isVisibleElement };

const select = (value, listId) => `<div class="bn-select"><div class="bn-select-trigger">`
  + `<div role="combobox" aria-controls="${listId}">${value}</div></div></div>`;

/** The live market conditional form's shape (2026-12-18), with its price row as a parameter. */
function conditionalForm({ priceRow, priceType = '市价', tpsl = 'false', extra = '' }) {
  return loadFixtureDom(`<section id="trade-form">
    <div id="position-direction"><div role="tab" aria-selected="true">开仓</div><div role="tab" aria-selected="false">平仓</div></div>
    <div role="tablist"><div role="tab" data-tab-key="POST_ONLY">${select('只做Maker', 'menu')}</div></div>
    <div><input id="triggerPrice-1">${select('最新', 'trigger-list')}</div>
    <div>${priceRow}${select(priceType, 'price-list')}</div>
    <div><input id="unitAmount-1"></div>
    <div role="checkbox" aria-checked="${tpsl}">止盈/止损</div>${extra}
    <button>开多</button>
  </section>`).window.document;
}

const MARKET_ROW = '<input id="marketPrice-1" disabled>';

test('user gets the trigger and quantity inputs only from a market conditional form', () => {
  // Given a market conditional form, a limit one, and one whose market field is editable
  const documents = [
    conditionalForm({ priceRow: MARKET_ROW }),
    conditionalForm({ priceRow: '<input id="limitPrice-1">', priceType: '限价' }),
    conditionalForm({ priceRow: '<input id="marketPrice-1">' }),
  ];

  // When each form is resolved for a trigger price
  const results = documents.map(document => findActiveTradeInputs(document, { ...options, priceField: 'trigger' }));

  // Then only the market form yields its trigger input as the price input
  assert.equal(results[0].priceInput.id, 'triggerPrice-1');
  assert.equal(results[0].qtyInput.id, 'unitAmount-1');
  assert.deepEqual(results.slice(1), [null, null]);
});

test('user finds the price type and trigger type selects outside the order type tabs', () => {
  // Given a market conditional form
  const document = conditionalForm({ priceRow: MARKET_ROW });

  // When its selects are looked up
  const selects = findConditionalFormSelects(document.querySelector('#trade-form'), options);

  // Then each is found by the value it shows, with its opener
  assert.equal(selects.ok, true);
  assert.equal(selects.priceType.getAttribute('aria-controls'), 'price-list');
  assert.equal(selects.triggerType.getAttribute('aria-controls'), 'trigger-list');
  assert.equal(findConditionalSelectTrigger(selects.priceType).className, 'bn-select-trigger');
});

test('user gets a structure report when a second trigger type select appears', () => {
  // Given a form with an extra select that shows a trigger type
  const document = conditionalForm({ priceRow: MARKET_ROW, extra: select('标记', 'tp-list') });

  // When its selects are looked up
  const selects = findConditionalFormSelects(document.querySelector('#trade-form'), options);

  // Then the ambiguity is reported instead of a guess
  assert.deepEqual(selects, {
    ok: false,
    detail: '1 price-type and 2 trigger-type selects among 3 form comboboxes; expected 1 and 1',
  });
});

test('user finds a select option only while its list is shown', () => {
  // Given a price type select whose portaled list is hidden, then shown with and without 市价
  const document = conditionalForm({ priceRow: '<input id="limitPrice-1">', priceType: '限价' });
  const combobox = findConditionalFormSelects(document.querySelector('#trade-form'), options).priceType;
  const list = document.createElement('div');
  list.id = 'price-list';
  list.setAttribute('data-hidden', '');
  list.innerHTML = '<div role="option">限价</div><div role="option">市价</div><div role="option">最优价</div>';
  document.body.append(list);
  const hidden = findConditionalSelectOption(combobox, ['市价'], { isVisibleElement });

  // When the list is shown, and then without the 市价 option
  list.removeAttribute('data-hidden');
  const shown = findConditionalSelectOption(combobox, ['市价'], { isVisibleElement });
  list.children[1].remove();
  const missing = findConditionalSelectOption(combobox, ['市价'], { isVisibleElement });

  // Then a hidden list is not read, and a missing option is counted as zero matches
  assert.equal(hidden, null);
  assert.equal(shown.option.textContent, '市价');
  assert.equal(shown.matches, 1);
  assert.deepEqual(missing, { option: null, matches: 0 });
});

test('user sees the TP/SL switch read as checked only when Binance marks it checked', () => {
  // Given forms with TP/SL off and on
  const forms = ['false', 'true'].map(tpsl => conditionalForm({ priceRow: MARKET_ROW, tpsl }));

  // When the switch is read
  const checked = forms.map(document => isConditionalTakeProfitStopLossChecked(document.querySelector('#trade-form'), options));

  // Then only the checked one blocks a click
  assert.deepEqual(checked, [false, true]);
});
