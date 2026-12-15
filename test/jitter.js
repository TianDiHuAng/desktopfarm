// 验证「不抖动」：连续采样 DOM，确认节点没有被每秒重建
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9341;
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
  const profile = path.join(SHOTS, 'jitter-profile');
  fs.rmSync(profile, { recursive: true, force: true });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile, '--window-size=460,760', PAGE,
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
  await sleep(1500);

  // 切到完整面板，种下作物让倒计时跑起来
  await js('window.__setMode("full")');
  await sleep(400);
  await js('(function(){ var st=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); st.coin=99999; window.__setFarm(st); })()');
  await sleep(400);
  await js('document.querySelector(".plots .plot.empty").click()');
  await sleep(600);

  const fails = [];
  const logs = [];
  const check = (name, ok, detail) => {
    logs.push((ok ? '  ok   ' : '  FAIL ') + name + (detail ? ' → ' + detail : ''));
    if (!ok) fails.push(name);
  };

  // 给地块节点打标记，如果 DOM 被重建，标记会消失
  await js('(function(){ var el=document.querySelector(".plots .plot:not(.empty)"); if(el) el.setAttribute("data-marker","keep"); })()');
  const marked = await js('!!document.querySelector("[data-marker=keep]")');
  check('地块节点已打标记', marked === true);

  // 连续 4 秒采样：标记应一直存在（说明没有全量重建）
  const samples = [];
  for (let i = 0; i < 4; i++) {
    await sleep(1000);
    samples.push(await js('!!document.querySelector("[data-marker=keep]")'));
  }
  check('4 秒内地块节点未被重建（不抖动）', samples.every(Boolean), samples.join(','));

  // 倒计时文本应该还在更新（说明轻量刷新生效）
  const t1 = await js('(document.querySelector("[data-timer]")||{}).textContent');
  await sleep(2200);
  const t2 = await js('(document.querySelector("[data-timer]")||{}).textContent');
  check('倒计时文本仍在更新', t1 !== t2, t1 + ' → ' + t2);

  // 窗口高度不应反复变化
  const h1 = await js('document.body.getBoundingClientRect().height');
  await sleep(2000);
  const h2 = await js('document.body.getBoundingClientRect().height');
  check('窗口高度稳定', Math.abs(h1 - h2) < 1, h1 + ' → ' + h2);

  ws.close();
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }

  console.log('\n' + logs.join('\n'));
  console.log(fails.length ? '\nJITTER TEST FAIL（' + fails.length + ' 项）' : '\nJITTER TEST OK · 不再抖动');
  process.exit(fails.length ? 1 : 0);
})();
