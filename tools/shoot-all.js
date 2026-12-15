// 截图工具：抓取所有主要页面，用于视觉审查
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9360;
const PAGE = 'file:///' + path.join(__dirname, '..', 'game', 'index.html').replace(/\\/g, '/');
const SHOTS = path.join(__dirname, '..', '.shots', 'beauty');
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
  const WS = require('../test/ws-lite.js');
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
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (r.result && r.result.data) {
      fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'));
    }
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await sleep(1500);

  // 造一个内容丰富的中期存档
  await js(`(function(){
    var st = window.Farm.freshState();
    st.coin = 25800; st.token = 42; st.model = 5; st.land = 9;
    while (st.plots.length < 9) st.plots.push({soil:'normal',crop:null,plantedAt:0,fertility:100});
    var crops = ['carrot','corn','tomato','pumpkin','eggplant','strawberry',null,'rice',null];
    st.plots.forEach(function(p, i){
      if (crops[i]) { p.crop = crops[i]; p.plantedAt = Date.now() - (i < 4 ? 999999 : 30000); }
      p.fertility = i === 0 ? 30 : 100;
    });
    st.plots[0].soil = 'red';
    st.pets = [
      { id:'chick', mood: 92, moodAt: Date.now(), lastCollect: Date.now() - 999999 },
      { id:'bunny', mood: 65, moodAt: Date.now(), lastCollect: Date.now() - 60000 },
      { id:'cat', mood: 88, moodAt: Date.now(), lastCollect: null },
    ];
    st.stats = { harvests: 128, earned: 45600, jobs: 34, adopted: 3, planted: 200, petJobs: 60, soilUps: 4, eggs: 12 };
    st.trash = { weed: 5, eggshell: 3, scrap: 1 };
    st.compost = 2;
    st.fertilizer = 1;
    st.quests = { day: new Date().toDateString(), list: [], claimed: [] };
    st.daily = { day: '', claimed: false };
    st.codex = { crop: {}, pet: {}, egg: {}, recipe: {} };
    window.Farm.CROPS && Object.keys(window.Farm.CROPS).forEach(function(k){ if(Math.random()>0.4) st.codex.crop[k] = Date.now(); });
    Object.keys(window.Farm.PETS).forEach(function(k){ if(Math.random()>0.5) st.codex.pet[k] = Date.now(); });
    window.__setFarm(st);
    window.__setMode('full');
  })()`);
  await sleep(1000);

  const tabs = ['农场', '土地', '牧场', '工作', '管家'];
  for (let i = 0; i < tabs.length; i++) {
    await js(`document.querySelectorAll('.tab')[${i}].click()`);
    await sleep(600);
    await shot('tab-' + i + '-' + ['farm','land','pets','work','model'][i]);
  }

  // 更多页各分组
  await js(`document.querySelectorAll('.tab')[5].click()`);
  await sleep(600);
  const moreTabs = ['store','seed','quest','order','cross','shop','ach','craft','recycle','neighbor','theme','codex','egg','music','save'];
  for (let i = 0; i < moreTabs.length; i++) {
    await js(`document.querySelector('[data-more=${moreTabs[i]}]').click()`);
    await sleep(500);
    await shot('more-' + moreTabs[i]);
  }

  // 挂件形态
  await js('window.__setMode("compact")');
  await sleep(700);
  await shot('compact');

  // 迷你形态
  await js('window.__setMode("mini")');
  await sleep(700);
  await shot('mini');

  ws.close();
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  console.log('截图完成 → .shots/beauty/');
})();
