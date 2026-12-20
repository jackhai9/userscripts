import test from 'node:test';
import assert from 'node:assert/strict';

import { loadFixtureDom } from '../../helpers/dom.js';
import { isSignedInRender, isSignedOutRender } from '../../../src/binance-orderbook-trade/dom/signed-out-render.js';

const LABELS = ['登录', 'Log In'];
const visible = () => true;

function page(body) {
  return loadFixtureDom(`<!doctype html><body>${body}</body>`).window.document;
}

test('user sees a page counted as signed out when it shows a sign-in link and no mode tabs', () => {
  // Given a header with 登录 and 注册 links and an order form without the Open/Close tabs.
  const document = page('<header><a href="/zh-CN/login"> 登录 </a><a href="/zh-CN/register">注册</a></header><div class="form">可用 - USDT</div>');

  // When the page is checked.
  const signedOut = isSignedOutRender(document, { signInLabels: LABELS, isVisible: visible, exclude: null });

  // Then it is a signed-out render and not a signed-in one.
  assert.equal(signedOut, true);
  assert.equal(isSignedInRender(document), false);
});

test('user never sees a page counted as signed out with mode tabs or without a visible sign-in link of its own', () => {
  // Given a signed-in page that also shows a 登录 link, a one-way-mode page without either,
  // a page whose only 登录 text is inside the script's panel, a hidden link, and a longer 登录 phrase.
  const signedIn = page('<div id="position-direction"></div><a>登录</a>');
  const oneWay = page('<div class="form">开多</div>');
  const panelOnly = page('<div id="panel"><button>登录</button></div>');
  const hidden = page('<a>登录</a>');
  const phrase = page('<button>登录以继续</button>');

  // When each is checked.
  const check = (document, options = {}) => isSignedOutRender(document, {
    signInLabels: LABELS, isVisible: visible, exclude: null, ...options,
  });

  // Then none counts as signed out.
  assert.equal(check(signedIn), false);
  assert.equal(isSignedInRender(signedIn), true);
  assert.equal(check(oneWay), false);
  assert.equal(check(panelOnly, { exclude: panelOnly.getElementById('panel') }), false);
  assert.equal(check(hidden, { isVisible: () => false }), false);
  assert.equal(check(phrase), false);
});
