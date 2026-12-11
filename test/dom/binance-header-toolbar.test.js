import test from 'node:test';
import assert from 'node:assert/strict';

import { loadFixtureDom } from '../helpers/dom.js';
import {
  HEADER_TOOLBAR_ATTRIBUTE,
  HEADER_TOOLBAR_ITEM_ATTRIBUTE,
  removeHeaderToolbarItem,
  syncHeaderToolbarItem,
} from '../../src/shared/binance-header-toolbar.js';

/** The live futures header shape: logos, native menu list, flexible spacer, account icons. */
const HEADER = `
  <header class="header header-theme-dark" data-testid="header">
    <a class="bn-balink f-link head" data-testid="logo"><img alt=""></a>
    <div class="header-menu-list" data-testid="menu">
      <div class="header-menu-layout">合约</div>
      <div class="header-menu-layout">更多</div>
    </div>
    <div class="header-children" data-testid="spacer"><div class="bn-flex"></div></div>
    <div class="header-user-info normal" data-testid="icons"></div>
  </header>
`;

function loadHeader(header = HEADER) {
  return loadFixtureDom(`<body>${header}<main></main></body>`).window.document;
}

function item(id, order, label = id) {
  return {
    id,
    order,
    create: (document) => document.createElement('a'),
    update: (element) => {
      element.textContent = label;
    },
  };
}

function toolbar(document) {
  return document.querySelector(`[${HEADER_TOOLBAR_ATTRIBUTE}]`);
}

function itemLabels(document) {
  return Array.from(document.querySelectorAll(`[${HEADER_TOOLBAR_ITEM_ATTRIBUTE}]`), (element) => element.textContent);
}

test('user sees the script buttons after the native menu, visibly set apart from it', () => {
  // Given the native futures header
  const document = loadHeader();

  // When one item syncs
  const status = syncHeaderToolbarItem(document, item('legend', 100, 'Legend'));

  // Then the group sits between the native menu and the spacer behind a divider, with the item inside
  const group = toolbar(document);
  assert.equal(status, 'mounted');
  assert.equal(group.previousElementSibling.dataset.testid, 'menu');
  assert.equal(group.nextElementSibling.dataset.testid, 'spacer');
  assert.match(group.style.borderLeft, /^1px solid var\(--color-Line\)$/);
  assert.equal(group.style.marginLeft, '16px');
  assert.deepEqual(itemLabels(document), ['Legend']);
  assert.equal(group.dataset.mode, 'expanded');
});

test('user keeps every native header addition ahead of the script buttons', () => {
  // Given a mounted group
  const document = loadHeader();
  syncHeaderToolbarItem(document, item('legend', 100));

  // When Binance adds a menu item after "More" and a new element before its spacer, then the group syncs
  const menu = document.querySelector('[data-testid="menu"]');
  menu.insertAdjacentHTML('beforeend', '<div class="header-menu-layout">新菜单</div>');
  document.querySelector('[data-testid="spacer"]').insertAdjacentHTML('beforebegin', '<div data-testid="native-addition"></div>');
  syncHeaderToolbarItem(document, item('legend', 100));

  // Then the native addition comes first and the group still sits directly before the spacer
  const group = toolbar(document);
  assert.equal(group.previousElementSibling.dataset.testid, 'native-addition');
  assert.equal(group.nextElementSibling.dataset.testid, 'spacer');
  assert.equal(menu.lastElementChild.textContent, '新菜单');
});

test('user sees buttons from several scripts in their declared order whatever syncs first', () => {
  // Given the native header
  const document = loadHeader();

  // When items sync out of order and one syncs again
  for (const entry of [item('c', 300), item('a', 100), item('b', 200), item('a', 100)]) {
    syncHeaderToolbarItem(document, entry);
  }

  // Then one group holds each item once, ordered by declared order
  assert.equal(document.querySelectorAll(`[${HEADER_TOOLBAR_ATTRIBUTE}]`).length, 1);
  assert.deepEqual(itemLabels(document), ['a', 'b', 'c']);
});

test('user gets the buttons back after Binance re-renders its header', () => {
  // Given a mounted group whose header Binance then replaced
  const document = loadHeader();
  syncHeaderToolbarItem(document, item('legend', 100, 'Legend'));
  document.querySelector('[data-testid="header"]').outerHTML = HEADER;

  // When the item syncs
  const status = syncHeaderToolbarItem(document, item('legend', 100, 'Legend'));

  // Then exactly one group with one item sits in the new header
  assert.equal(status, 'mounted');
  assert.equal(document.querySelectorAll(`[${HEADER_TOOLBAR_ATTRIBUTE}]`).length, 1);
  assert.equal(toolbar(document).nextElementSibling.dataset.testid, 'spacer');
  assert.deepEqual(itemLabels(document), ['Legend']);
});

test('user sees no script buttons before the native header renders', () => {
  // Given a page without its header yet and a stale item
  const document = loadHeader('<div data-testid="loading"></div>');
  const stale = document.createElement('a');
  stale.setAttribute(HEADER_TOOLBAR_ITEM_ATTRIBUTE, 'legend');
  document.body.append(stale);

  // When the item syncs
  const status = syncHeaderToolbarItem(document, item('legend', 100));

  // Then the header is reported not ready and nothing remains
  assert.equal(status, 'header-not-ready');
  assert.equal(document.querySelectorAll(`[${HEADER_TOOLBAR_ITEM_ATTRIBUTE}]`).length, 0);
});

for (const [name, header, message] of [
  ['two native menu lists', HEADER.replace('<div class="header-children"', '<div class="header-menu-list"></div><div class="header-children"'), 'expected one native header menu list, found 2'],
  ['no spacer', HEADER.replace('header-children', 'header-other'), 'expected one native header spacer, found 0'],
  ['native content in the spacer', HEADER.replace('<div class="bn-flex"></div>', '<input aria-label="search">'), 'native header spacer now holds content'],
]) {
  test(`user is told when the native header changes shape: ${name}`, () => {
    // Given a mounted item and a header that then changed shape
    const document = loadHeader();
    syncHeaderToolbarItem(document, item('legend', 100));
    document.querySelector('[data-testid="header"]').outerHTML = header;

    // When the item syncs
    let error = null;
    try {
      syncHeaderToolbarItem(document, item('legend', 100));
    } catch (caught) {
      error = caught;
    }

    // Then the change is reported and no script button stays in the page
    assert.equal(error?.message, message);
    assert.equal(document.querySelectorAll(`[${HEADER_TOOLBAR_ITEM_ATTRIBUTE}]`).length, 0);
  });
}

test('user leaving with the last button removes the whole group', () => {
  // Given two mounted items
  const document = loadHeader();
  syncHeaderToolbarItem(document, item('a', 100));
  syncHeaderToolbarItem(document, item('b', 200));

  // When one item is removed
  removeHeaderToolbarItem(document, 'a');

  // Then the group keeps the other item
  assert.deepEqual(itemLabels(document), ['b']);

  // When the last item is removed
  removeHeaderToolbarItem(document, 'b');

  // Then no group remains in the header
  assert.equal(toolbar(document), null);
});

test('user cannot add a header button without an id or a numeric order', () => {
  // Given the native header and two malformed items
  const document = loadHeader();
  const inputs = [item('', 100), item('legend', Number.NaN)];

  // When each item syncs
  const messages = inputs.map((entry) => {
    try {
      syncHeaderToolbarItem(document, entry);
      return null;
    } catch (error) {
      return error.message;
    }
  });

  // Then both are rejected with their reasons
  assert.deepEqual(messages, ['header toolbar item requires an id', 'header toolbar item legend requires a numeric order']);
});
