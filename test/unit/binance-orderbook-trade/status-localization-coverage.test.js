import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parse } from 'espree';

import { PANEL_COPY } from '../../../src/binance-orderbook-trade/contracts/panel-copy.js';
import * as uiLocale from '../../../src/shared/ui-locale.js';

const SOURCE_ROOT = new URL('../../../src/binance-orderbook-trade/', import.meta.url);
/**
 * Modules whose messages can reach the ladder status, its tooltip or the account rebalance status
 * through `localizeKnownUiStatus`. Pure argument validators in other core modules stay outside.
 */
const STATUS_SOURCES = [
  'index.user.js',
  'core/ladder-plan.js',
  'core/usdt-rebalance.js',
  'core/auto-open-leverage.js',
  'dom/cancel-all-dialog.js',
  'dom/chart-orders.js',
];
const STATUS_SETTERS = new Set(['setLadderStatus', 'setPlanStepStatus', 'setAutomaticUsdtRebalanceStatus']);
/** Constructors that receive a Chinese message and translate it through `localizeKnownUiStatus`. */
const MESSAGE_ERROR_FACTORIES = new Set([
  'createContinuousRecoverableLadderError', 'createContinuousRoundRecoveryError', 'createLadderMakerPriceConflictError',
  'createPositionPayloadContractError', 'requireDecimal',
]);
const CJK = /[㐀-鿿！-～]/;
const PLACEHOLDER = Symbol('placeholder');
/** Representative runtime values for template slots: counts, symbols, prices and the labels the script interpolates. */
const SLOT_VALUES = [
  '1', 'BTCUSDT', '12.5', '开仓', '平仓', '开多', '开空', '平多', '平空', '买盘', '卖盘', '可开数量', '可平数量',
  '点击价', '目标量', '计划价', '计划量', '吃单量', '钱包余额接口', 'U本位可划转余额接口', 'USDT 划转接口', '持仓接口',
  '资金', '现货', 'U本位合约', '显示', '隐藏', 'Account identity', 'Binance 接口', '未捕获错误码', '错误码 1',
];

function loadLocalizer() {
  const source = readFileSync(new URL('index.user.js', SOURCE_ROOT), 'utf8');
  const program = parse(source, { ecmaVersion: 'latest', sourceType: 'module', range: true });
  const body = program.body.find((node) => node.type === 'ExpressionStatement'
    && node.expression.type === 'CallExpression'
    && node.expression.callee.type === 'FunctionExpression').expression.callee.body.body;
  const variables = ['LOCALIZED_STATUS_EXACT', 'LOCALIZED_REBALANCE_ERRORS', 'STATUS_TERMS_EN', 'LOCALIZED_STATUS_PATTERNS'];
  const functions = ['localizeKnownUiStatus', 'statusTermEn'];
  const declarations = body.filter((node) => (
    (node.type === 'VariableDeclaration' && node.declarations.some((entry) => variables.includes(entry.id.name)))
    || (node.type === 'FunctionDeclaration' && functions.includes(node.id.name))
  ));
  assert.equal(declarations.length, variables.length + functions.length);
  const context = vm.createContext({ PANEL_COPY, ...uiLocale });
  vm.runInContext(`${declarations.map((node) => source.slice(...node.range)).join('\n')}\nglobalThis.localize = localizeKnownUiStatus;`, context);
  return context.localize;
}

/** Literal parts of a message expression; non-literal operands become placeholders. */
function messageParts(node) {
  if (node.type === 'Literal' && typeof node.value === 'string') return [node.value];
  if (node.type === 'TemplateLiteral') {
    return node.quasis.flatMap((quasi, index) => (index < node.expressions.length ? [quasi.value.cooked, PLACEHOLDER] : [quasi.value.cooked]));
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const left = messageParts(node.left);
    const right = messageParts(node.right);
    return left && right ? [...left, ...right] : null;
  }
  return [PLACEHOLDER];
}

function* renderings(parts) {
  const slots = parts.filter((part) => part === PLACEHOLDER).length;
  const choose = (index, values) => {
    if (index === Math.min(slots, 3)) return [values];
    return SLOT_VALUES.flatMap((value) => choose(index + 1, [...values, value]));
  };
  for (const values of choose(0, [])) {
    let slot = 0;
    yield parts.map((part) => (part === PLACEHOLDER ? values[Math.min(slot++, values.length - 1)] ?? '1' : part)).join('');
  }
}

function enclosingFunction(ancestors) {
  return [...ancestors].reverse().find((node) => ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node.type));
}

/** Errors whose own `localizedText` is assigned beside their construction do not depend on the status table. */
function carriesOwnTranslation(node, ancestors, source) {
  const declarator = ancestors.at(-1);
  if (declarator?.type !== 'VariableDeclarator' || declarator.init !== node) return false;
  const scope = enclosingFunction(ancestors);
  return Boolean(scope) && source.slice(...scope.range).includes(`${declarator.id.name}.localizedText =`);
}

function collectStatusMessages(file) {
  const source = readFileSync(new URL(file, SOURCE_ROOT), 'utf8');
  const program = parse(source, { ecmaVersion: 'latest', sourceType: 'module', loc: true, range: true });
  const sites = [];
  const add = (node, kind) => {
    // Each branch of a conditional or fallback message is a separate message.
    if (node.type === 'ConditionalExpression') return [node.consequent, node.alternate].forEach((branch) => add(branch, kind));
    if (node.type === 'LogicalExpression') return [node.left, node.right].forEach((branch) => add(branch, kind));
    const parts = messageParts(node);
    if (parts && parts.some((part) => typeof part === 'string' && CJK.test(part))) sites.push({ file, line: node.loc.start.line, kind, parts });
  };
  const visit = (node, ancestors) => {
    if (!node || typeof node.type !== 'string') return;
    const callee = node.callee?.name || node.callee?.property?.name;
    if (node.type === 'NewExpression' && callee === 'Error' && node.arguments[0] && !carriesOwnTranslation(node, ancestors, source)) add(node.arguments[0], 'error');
    if (node.type === 'CallExpression' && STATUS_SETTERS.has(callee)) node.arguments.forEach((argument) => add(argument, callee));
    if (node.type === 'CallExpression' && MESSAGE_ERROR_FACTORIES.has(callee)) node.arguments.forEach((argument) => add(argument, callee));
    if (node.type === 'Property' && (node.key.name || node.key.value) === 'message') add(node.value, 'result message');
    if (node.type === 'VariableDeclarator' && /message/i.test(node.id.name || '') && node.init) {
      if (node.init.type === 'LogicalExpression') add(node.init.right, 'message fallback');
      else add(node.init, 'message');
    }
    if (node.type === 'ReturnStatement' && node.argument && /Message$/.test(enclosingFunction(ancestors)?.id?.name || '')) add(node.argument, 'message return');
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) child.forEach((entry) => visit(entry, [...ancestors, node]));
      else if (child && typeof child.type === 'string') visit(child, [...ancestors, node]);
    }
  };
  visit(program, []);
  return sites;
}

test('user sees every orderbook status message in English on English pages', () => {
  // Given the real status localizer and every Chinese message that can reach a status sink
  const localize = loadLocalizer();
  const sites = STATUS_SOURCES.flatMap(collectStatusMessages);
  assert.ok(sites.length > 100);

  // When each message is rendered with representative runtime values
  const untranslated = sites.filter((site) => ![...renderings(site.parts)].some((text) => {
    const result = localize(text);
    return typeof result !== 'string' && !CJK.test(result.en);
  })).map((site) => `${site.file}:${site.line} [${site.kind}] ${site.parts.map((part) => (part === PLACEHOLDER ? '…' : part)).join('')}`);

  // Then none of them falls through to Chinese text
  assert.deepEqual(untranslated, []);
});
