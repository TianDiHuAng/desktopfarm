// 验证：欢迎回来面板在小窗口里是否完整显示（按钮可见）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9355;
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
  const profile = path.join(SHOTS, 'welcome-check');
  fs.rmSync(profile, { recursive: true, force: true });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile, '--window-size=428,390', PAGE,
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

  // 造一个条目很多的离线面板（模拟用户截图：9块地 + 2只宠物）
  await js(`(function(){
    var st = window.Farm.freshState();
    st.coin = 1721; st.token = 6; st.model = 7; st.land = 9;
    while (st.plots.length < 9) st.plots.push({ soil:'normal', crop:null, plantedAt:0 });
    st.plots.forEach(function(p){ p.crop = 'tomato'; p.plantedAt = Date.now() - 999999; });
    st.offline = {
      items: [
        { icon:'🌾', text:'9 块地的作物已成熟（等你来收）', coin:0, token:0, keep:true },
        { icon:'🐣', text:'小鸡打工回来', coin:30, token:0 },
        { icon:'🦆', text:'鸭子打工回来', coin:62, token:0 },
      ],
      coin: 92, token: 0, awayMs: 540000, rate: 0.5, at: Date.now()
    };
    window.__setFarm(st);
    window.__setMode('compact');
  })()`);
  await sleep(900);

  console.log('=== 欢迎面板布局（428x390 窗口）===');
  console.log(await js(`(function(){
    var el = document.querySelector('#welcome');
    if (!el) return 'MISSING';
    var r = el.getBoundingClientRect();
    var cs = getComputedStyle(el);
    var btn = document.querySelector('[data-act=claimOffline]');
    var br = btn ? btn.getBoundingClientRect() : null;
    var list = document.querySelector('.welcome-list');
    var lr = list ? list.getBoundingClientRect() : null;
    return JSON.stringify({
      innerW: innerWidth, innerH: innerHeight,
      panel: {
        top: Math.round(r.top), bottom: Math.round(r.bottom),
        h: Math.round(r.height), w: Math.round(r.width),
        maxH: cs.maxHeight, overflowY: cs.overflowY,
        scrollH: el.scrollHeight, clientH: el.clientHeight
      },
      list: lr ? {
        top: Math.round(lr.top), bottom: Math.round(lr.bottom),
        h: Math.round(lr.height), scrollH: list.scrollHeight, clientH: list.clientHeight
      } : null,
      button: br ? {
        top: Math.round(br.top), bottom: Math.round(br.bottom),
        h: Math.round(br.height),
        visibleInPanel: br.bottom <= r.bottom + 1 && br.top >= r.top - 1,
        visibleInWindow: br.bottom <= innerHeight + 1 && br.top >= -1
      } : 'NO BUTTON'
    }, null, 2);
  })()`));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot.result && shot.result.data) {
    fs.writeFileSync(path.join(SHOTS, 'welcome-check.png'), Buffer.from(shot.result.data, 'base64'));
  }

  // 关键断言
  const info = JSON.parse(await js(`(function(){
    var r = document.querySelector('#welcome').getBoundingClientRect();
    var btn = document.querySelector('[data-act=claimOffline]');
    var br = btn.getBoundingClientRect();
    return JSON.stringify({
      panelInWindow: r.top >= -1 && r.bottom <= innerHeight + 1,
      buttonInWindow: br.top >= -1 && br.bottom <= innerHeight + 1
    });
  })()`));

  ws.close();
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }

  console.log('');
  const fails = [];
  if (!info.panelInWindow) fails.push('面板超出窗口');
  if (!info.buttonInWindow) fails.push('领取按钮超出窗口');
  if (fails.length) {
    console.log('WELCOME PANEL FAIL: ' + fails.join('、'));
    process.exit(1);
  } else {
    console.log('WELCOME PANEL OK · 面板和按钮都在窗口内');
    process.exit(0);
  }
})();
