// 验证：挂件形态在宽窗口下是否仍然紧凑、完整
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9344;
const PAGE = 'file:///' + path.join(__dirname, '..', 'game', 'index.html').replace(/\\/g, '/');
const SHOTS = path.join(__dirname, '..', '.shots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let d = ''; r.on('data', (c) => (d += c));
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const profile = path.join(SHOTS, 'compact-wide');
  fs.rmSync(profile, { recursive: true, force: true });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile, '--window-size=425,260', PAGE,
  ], { stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      targets = await getJSON('/json/list');
      if (targets && targets.some((t) => t.type === 'page' && t.webSocketDebuggerUrl)) break;
    } catch (e) { /* not ready */ }
  }
  const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  const WS = require('./ws-lite.js');
  const ws = new WS(page.webSocketDebuggerUrl);
  await ws.open();

  let id = 0;
  const pend = new Map();
  ws.onMessage((r) => { const m = JSON.parse(r); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  const send = (method, params) => { const i = ++id; return new Promise((r) => { pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); }); };
  const js = async (e) => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) return 'ERR:' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description);
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await sleep(1600);

  const fails = [];
  const logs = [];
  const check = (n, ok, d) => { logs.push((ok ? '  ok   ' : '  FAIL ') + n + (d ? ' → ' + d : '')); if (!ok) fails.push(n); };

  // 种几块地，让画面有内容
  await js('(function(){ var st=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); st.coin=99999; window.__setFarm(st); })()');
  await sleep(300);
  await js('document.querySelectorAll(".compact-body .plot.empty").forEach(function(el){ el.click(); })');
  await sleep(600);

  check('挂件模式', await js('document.body.classList.contains("mode-compact")'));

  // 地块尺寸应被限制住，不随窗口放大
  const plotW = await js('Math.round(document.querySelector(".compact-body .plot").getBoundingClientRect().width)');
  check('地块宽度被限制住（不随窗口放大）', plotW <= 60, '实际 ' + plotW + 'px');

  // 内容真实高度：这才是 Electron 会自动适配到的窗口高度
  const contentH = await js(`(function(){
    var b = document.querySelector('.compact-body');
    var v = document.querySelector('#view');
    var cs = getComputedStyle(v);
    return Math.ceil(b.getBoundingClientRect().height + (parseFloat(cs.paddingTop)||0) + (parseFloat(cs.paddingBottom)||0) + 14);
  })()`);
  check('内容高度在合理范围（120-260px）', contentH >= 120 && contentH <= 260, '实际 ' + contentH + 'px');

  // 把窗口高度调成内容高度，模拟 Electron 的自适应，再检查是否完整
  await send('Emulation.setDeviceMetricsOverride', {
    width: 425, height: contentH, deviceScaleFactor: 1, mobile: false,
  });
  await sleep(500);

  const barVisible = await js(`(function(){
    var el = document.querySelector('.compact-bar');
    if (!el) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom <= innerHeight + 1;
  })()`);
  check('自适应高度后底部操作栏完整可见', barVisible);

  // 顶部状态条（季节天气 + 货币）
  const statusVisible = await js(`(function(){
    var el = document.querySelector('.cw-status');
    if (!el) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top >= -1;
  })()`);
  check('顶部状态条可见', statusVisible);

  check('自适应高度后无滚动',
    await js('document.documentElement.scrollHeight <= document.documentElement.clientHeight + 1'),
    'scrollH=' + (await js('document.documentElement.scrollHeight')) + ' clientH=' + (await js('document.documentElement.clientHeight')));

  const img = await send('Page.captureScreenshot', { format: 'png' });
  if (img.result && img.result.data) {
    fs.writeFileSync(path.join(SHOTS, 'compact-wide.png'), Buffer.from(img.result.data, 'base64'));
  }

  ws.close();
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }

  console.log('\n' + logs.join('\n'));
  console.log(fails.length ? '\nCOMPACT WIDE FAIL（' + fails.length + ' 项）' : '\nCOMPACT WIDE OK');
  process.exit(fails.length ? 1 : 0);
})();
