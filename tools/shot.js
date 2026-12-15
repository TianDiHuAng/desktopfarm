// 截图工具：按指定宽度渲染完整面板，用于查看伸缩效果
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9336;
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
  const profile = path.join(SHOTS, 'shot-profile');
  fs.rmSync(profile, { recursive: true, force: true });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile,
    '--window-size=900,900',
    '--force-device-scale-factor=2',
    PAGE,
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
  const WS = require('../test/ws-lite.js');
  const ws = new WS(page.webSocketDebuggerUrl);
  await ws.open();

  let id = 0;
  const pend = new Map();
  ws.onMessage((r) => { const m = JSON.parse(r); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  const send = (method, params) => { const i = ++id; return new Promise((r) => { pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); }); };
  const js = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };

  await send('Runtime.enable');
  await send('Page.enable');
  await sleep(1500);

  // 造一个有点内容的存档：12 块地、几种土地等级、几块成熟、养了宠物
  await js(`(function(){
    var s = JSON.parse(localStorage.getItem("desktop-farm-save-v1")) || {};
    var plots = [];
    var soils = ["normal","normal","red","normal","black","normal","red","normal","gold","normal","red","normal"];
    var crops = ["carrot","corn",null,"tomato","pumpkin","carrot",null,"corn","star",null,"carrot","corn"];
    var now = Date.now();
    for (var i = 0; i < 12; i++) {
      var c = crops[i];
      plots.push({
        soil: soils[i],
        crop: c,
        plantedAt: c ? now - (i % 4 === 0 ? 9999999 : 1000 * (i + 1)) : 0
      });
    }
    s.coin = 12800; s.token = 7; s.model = 5; s.exp = 340;
    s.land = 12; s.plots = plots;
    s.pets = [
      { id: "chick", mood: 88, moodAt: now, jobStart: null },
      { id: "bunny", mood: 64, moodAt: now, jobStart: now - 700000 },
      { id: "cat", mood: 92, moodAt: now, jobStart: null }
    ];
    s.stats = { harvests: 143, earned: 28600, jobs: 57, adopted: 3 };
    window.__setFarm(s);
    window.__setMode("full");
  })()`);
  await sleep(800);

  // 模拟真实 Electron 窗口：窗口宽度 = 视口宽度，去掉浏览器预览的固定 460px 宽度
  // 必须在 __setMode 之后做，否则 setMode 会把 in-browser 加回来
  await js('document.body.classList.remove("in-browser")');
  await sleep(300);

  async function shotAt(w, h, name) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false });
    await sleep(500);
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (r.result && r.result.data) {
      fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'));
      console.log('saved ' + name + '.png (' + w + 'x' + h + ')');
    }
  }

  await shotAt(900, 620, 'wide-900');
  await shotAt(620, 700, 'wide-620');

  ws.close();
  chrome.kill();
  fs.rmSync(profile, { recursive: true, force: true });
})();
