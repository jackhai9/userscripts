import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { bootPreview, createDataPanelsOfflinePayload } from './data-panels-offline.mjs';

const output = new URL('../../../output/data-panels-preview/', import.meta.url);

const payload = await createDataPanelsOfflinePayload();
const { artifacts } = payload;
const safeJson = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; frame-src 'self' about:; connect-src 'none'; form-action 'none'">
  <title>Data panels · Offline implementation preview</title>
  <style>
    :root { color-scheme: light; font: 14px/1.5 system-ui, -apple-system, sans-serif; background: #f0f2f5; color: #202630; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; }
    body[data-theme="dark"] { background: #0b0e11; color: #eaecef; color-scheme: dark; }
    .toolbar { display: flex; align-items: center; gap: 12px 20px; flex-wrap: wrap; padding: 16px 20px; background: #fff; border-bottom: 1px solid #dde2e9; }
    [data-theme="dark"] .toolbar { background: #1e2329; border-color: #353d48; }
    h1 { margin: 0; font-size: 18px; font-weight: 650; }
    .heading { margin-right: auto; }
    .badge { display: inline-block; color: #996600; background: #fff4cf; border-radius: 4px; padding: 1px 6px; font-size: 12px; }
    [data-theme="dark"] .badge { color: #f0c96c; background: #453b20; }
    .versions { margin-top: 4px; color: #667185; font-size: 12px; }
    [data-theme="dark"] .versions { color: #a6b0bf; }
    label { display: flex; align-items: center; gap: 6px; font-size: 12px; }
    select, button { font: inherit; padding: 6px 9px; border: 1px solid #b7c1d1; border-radius: 5px; background: transparent; color: inherit; }
    button { cursor: pointer; }
    .help { margin: 0; padding: 10px 20px; color: #667185; font-size: 12px; }
    [data-theme="dark"] .help { color: #a6b0bf; }
    iframe { display: block; width: 100%; height: calc(100vh - 144px); min-height: 600px; border: 0; background: transparent; }
    @media (max-width: 600px) { .toolbar { gap: 10px; padding: 12px; } .heading { flex: 1 0 100%; } h1 { font-size: 16px; } .help { padding: 9px 12px; } iframe { height: calc(100vh - 195px); } }
  </style>
</head>
<body data-theme="light">
  <header class="toolbar">
    <div class="heading"><h1 id="heading">数据面板实现预览 <span class="badge" id="example">示例数据</span></h1><div class="versions">Trading ${artifacts[0].version} · CMC ${artifacts[1].version}</div></div>
    <label><span id="language-label">语言</span><select id="locale" aria-label="Language"><option value="zh-CN">简体中文</option><option value="en">English</option></select></label>
    <label><span id="theme-label">主题</span><select id="theme" aria-label="Theme"><option value="light">浅色</option><option value="dark">深色</option></select></label>
    <label><span id="panel-label">面板</span><select id="selection" aria-label="Panels"><option value="both">两个面板</option><option value="trading">交易数据</option><option value="cmc">CMC 数据</option></select></label>
    <button id="reset" type="button">重置预览</button>
  </header>
  <p class="help" id="help">使用实际生成脚本与离线示例数据。可拖动、收起、查看历史点；不会连接交易所。切换选项会重置预览。</p>
  <iframe id="preview-frame" title="Offline data panel preview"></iframe>
  <script type="application/json" id="preview-payload">${safeJson(payload)}</script>
  <script>
    const payload = JSON.parse(document.getElementById('preview-payload').textContent);
    const bootstrap = ${bootPreview.toString()};
    const frame = document.getElementById('preview-frame');
    const localeControl = document.getElementById('locale');
    const themeControl = document.getElementById('theme');
    const selectionControl = document.getElementById('selection');
    function renderPreview() {
      const locale = localeControl.value;
      const english = locale === 'en';
      document.documentElement.lang = locale;
      document.body.dataset.theme = themeControl.value;
      document.getElementById('heading').firstChild.textContent = english ? 'Data panel implementation preview ' : '数据面板实现预览 ';
      document.getElementById('example').textContent = english ? 'Example data' : '示例数据';
      document.getElementById('language-label').textContent = english ? 'Language' : '语言';
      document.getElementById('theme-label').textContent = english ? 'Theme' : '主题';
      document.getElementById('panel-label').textContent = english ? 'Panels' : '面板';
      themeControl.options[0].textContent = english ? 'Light' : '浅色';
      themeControl.options[1].textContent = english ? 'Dark' : '深色';
      selectionControl.options[0].textContent = english ? 'Both panels' : '两个面板';
      selectionControl.options[1].textContent = english ? 'Trading data' : '交易数据';
      selectionControl.options[2].textContent = english ? 'CMC data' : 'CMC 数据';
      document.getElementById('reset').textContent = english ? 'Reset preview' : '重置预览';
      document.getElementById('help').textContent = english
        ? 'Actual generated scripts with offline example data. Drag, collapse or inspect history; no exchange connection is made. Changing an option resets the preview.'
        : '使用实际生成脚本与离线示例数据。可拖动、收起、查看历史点；不会连接交易所。切换选项会重置预览。';
      const configuration = JSON.parse(JSON.stringify({ ...payload, locale, theme: themeControl.value, selection: selectionControl.value }));
      frame.onload = () => {
        const run = frame.contentWindow.Function('configuration', '(' + bootstrap.toString() + ')(configuration)');
        run(configuration);
      };
      frame.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><title>Offline data panels</title></head><body></body></html>';
    }
    for (const control of [localeControl, themeControl, selectionControl]) control.addEventListener('change', renderPreview);
    document.getElementById('reset').addEventListener('click', renderPreview);
    renderPreview();
  </script>
</body>
</html>
`;

await mkdir(output, { recursive: true });
await writeFile(new URL('index.html', output), html);
await writeFile(new URL('manifest.json', output), JSON.stringify({
  kind: 'offline-example-data-preview', generatedAt: new Date().toISOString(),
  artifacts: artifacts.map(({ name, version, sha256 }) => ({ name, version, sha256 })),
}, null, 2) + '\n');
console.log(fileURLToPath(new URL('index.html', output)));
