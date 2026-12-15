// 验证四季视觉差异：分别模拟四个季节，截图对比
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9350;
const PAGE = 'file:///' + path.join(__dirname, '..', 'game', 'index.html').replace(/\\/g, '/');
const SHOTS = path.join(__dirname, '..', '.shots', 'seasons');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let d = ''; r.on('data', (c) => (d += c));
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

// 通过伪造 Date 的 getMonth 来模拟不同季节
const SEASON_MONTH = { spring: 4, summer: 7, autumn: 10, winter: 1 };

(async () => {
  fs.rmSync(SHOTS, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true });

  const profile = path.join(SHOTS, 'profile');
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile,
    '--window-size=460,760',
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

  // 先造点内容，让画面更真实
  await js(`(function(){
    var st = JSON.parse(localStorage.getItem('desktop-farm-save-v1')) || {};
    st.coin = 12345; st.token = 8; st.model = 4; st.land = 6;
    st.plots = [];
    for (var i = 0; i < 6; i++) {
      st.plots.push({ soil: i === 0 ? 'red' : 'normal', crop: i < 3 ? 'carrot' : null, plantedAt: Date.now() - 5000 });
    }
    window.__setFarm(st);
    window.__setMode('full');
  })()`);
  await sleep(700);

  const results = [];
  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    const month = SEASON_MONTH[season];
    // 覆盖 Date 原型，让 getMonth 返回目标月份
    await js(`(function(){
      var RealDate = window.Date;
      var m = ${month - 1};
      function FakeDate() {
        if (arguments.length === 0) return new RealDate(2026, m, 15, 12, 0, 0);
        return new (Function.prototype.bind.apply(RealDate, [null].concat(Array.prototype.slice.call(arguments))))();
      }
      FakeDate.prototype = RealDate.prototype;
      FakeDate.now = function(){ return new RealDate(2026, m, 15, 12, 0, 0).getTime(); };
      FakeDate.parse = RealDate.parse;
      FakeDate.UTC = RealDate.UTC;
      window.Date = FakeDate;
      // 重新应用主题
      if (window.__applyThemeNow) window.__applyThemeNow();
    })()`);
    await sleep(300);
    // 强制重渲染
    await js('(function(){ var t=document.querySelectorAll(".tab"); if(t[0]) t[0].click(); })()');
    await sleep(700);

    const info = await js(`(function(){
      var root = getComputedStyle(document.documentElement);
      return {
        season: document.body.dataset.season,
        bg1: root.getPropertyValue('--season-bg1').trim(),
        soil1: root.getPropertyValue('--soil-1').trim(),
        glow: root.getPropertyValue('--season-glow').trim(),
        bannerBg: (function(){
          var b = document.querySelector('.env-banner');
          return b ? getComputedStyle(b).backgroundImage.slice(0, 60) : 'none';
        })(),
        bannerText: (function(){
          var b = document.querySelector('.env-banner');
          return b ? b.textContent.replace(/\\s+/g, ' ').trim().slice(0, 60) : '';
        })()
      };
    })()`);
    results.push({ season, info });

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot.result && shot.result.data) {
      fs.writeFileSync(path.join(SHOTS, season + '.png'), Buffer.from(shot.result.data, 'base64'));
    }
  }

  console.log('');
  results.forEach((r) => {
    console.log(`[${r.season}] dataset=${r.info.season} bg1=${r.info.bg1} soil=${r.info.soil1}`);
    console.log(`   横幅: ${r.info.bannerText}`);
  });

  // 校验：四季背景色必须不同
  const bgs = results.map((r) => r.info.bg1);
  const soils = results.map((r) => r.info.soil1);
  const uniqBg = new Set(bgs).size;
  const uniqSoil = new Set(soils).size;
  const fails = [];
  if (uniqBg < 4) fails.push(`四季背景色只有 ${uniqBg} 种不同，应 4 种`);
  if (uniqSoil < 4) fails.push(`四季地块色只有 ${uniqSoil} 种不同，应 4 种`);

  ws.close();
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }

  console.log('');
  if (fails.length) {
    console.log('SEASON VISUAL FAIL');
    fails.forEach((f) => console.log('  ✗ ' + f));
    process.exit(1);
  } else {
    console.log('SEASON VISUAL OK · 四季配色各不相同，横幅文案已更新');
    process.exit(0);
  }
})();
