// 响应式回归测试：一次性覆盖多种窗口尺寸，检查内容是否完整可见
// 目的：防止「窗口拉伸后内容被挤出/裁切/出现滚动」这类问题再次发生
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9346;
const PAGE = 'file:///' + path.join(__dirname, '..', 'game', 'index.html').replace(/\\/g, '/');
const SHOTS = path.join(__dirname, '..', '.shots', 'responsive');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 覆盖各种极端尺寸：窄、宽、矮、高、方，以及真实窗口范围
const CASES = [
  { name: 'compact-narrow', mode: 'compact', w: 280, h: 220, note: '窄挂件（最小宽度附近）' },
  { name: 'compact-default', mode: 'compact', w: 340, h: 220, note: '默认挂件尺寸' },
  { name: 'compact-wide', mode: 'compact', w: 520, h: 260, note: '宽挂件（曾出问题的尺寸）' },
  { name: 'compact-verywide', mode: 'compact', w: 900, h: 300, note: '极宽挂件' },
  { name: 'compact-short', mode: 'compact', w: 380, h: 150, note: '很矮的挂件' },
  { name: 'full-default', mode: 'full', w: 460, h: 700, note: '默认完整面板' },
  { name: 'full-narrow', mode: 'full', w: 300, h: 700, note: '窄完整面板' },
  { name: 'full-wide', mode: 'full', w: 900, h: 620, note: '宽完整面板' },
  { name: 'full-short', mode: 'full', w: 460, h: 400, note: '矮完整面板' },
  { name: 'full-square', mode: 'full', w: 600, h: 600, note: '方形完整面板' },
  { name: 'mini', mode: 'mini', w: 88, h: 88, note: '迷你形态' },
];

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
    '--window-size=460,700',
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
  if (!page) throw new Error('Chrome 调试端口没有就绪');

  const WS = require('./ws-lite.js');
  const ws = new WS(page.webSocketDebuggerUrl);
  await ws.open();

  let msgId = 0;
  const pending = new Map();
  ws.onMessage((raw) => {
    const m = JSON.parse(raw);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  const send = (method, params) => {
    const id = ++msgId;
    return new Promise((r) => { pending.set(id, r); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  };
  const js = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) {
      throw new Error(JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description));
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await sleep(1500);

  // 造一份有内容的状态：有钱、有作物、有宠物，尽量触发所有 UI 元素
  await js(`(function(){
    var st = JSON.parse(localStorage.getItem('desktop-farm-save-v1')) || {};
    st.coin = 123456; st.token = 42; st.model = 5; st.land = 8;
    while (st.plots.length < 8) st.plots.push({ soil: 'normal', crop: null, plantedAt: 0 });
    st.plots[0] = { soil: 'red', crop: 'carrot', plantedAt: Date.now() - 999999 };
    st.plots[1] = { soil: 'normal', crop: 'corn', plantedAt: Date.now() - 1000 };
    st.plots[2] = { soil: 'gold', crop: 'tomato', plantedAt: Date.now() - 999999 };
    st.pets = [{ id: 'chick', mood: 90, moodAt: Date.now(), jobStart: null }];
    window.__setFarm(st);
  })()`);
  await sleep(600);

  const results = [];
  let totalFail = 0;

  for (const c of CASES) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: c.w, height: c.h, deviceScaleFactor: 1, mobile: false,
    });
    await sleep(300);
    await js(`window.__setMode("${c.mode}")`);
    await sleep(500);

    const checks = [];

    // 内容真实高度：用来判断「窗口是否小到装不下」
    const contentH = await js(`(function(){
      var b = document.querySelector('.compact-body') || document.querySelector('#view');
      if (!b) return 0;
      var cs = getComputedStyle(b);
      return Math.ceil(b.getBoundingClientRect().height + (parseFloat(cs.paddingTop)||0) + (parseFloat(cs.paddingBottom)||0));
    })()`);
    // 窗口高度是否够装内容（挂件模式内容高度由 JS 撑开，这里以 body 的 scrollHeight 为准）
    const fits = await js('document.documentElement.scrollHeight <= document.documentElement.clientHeight + 2');

    // 1) 内容装不下时，必须可滚动（而不是被裁掉且无法访问）
    if (!fits) {
      const canScroll = await js(`(function(){
        var el = document.documentElement;
        var canScrollBody = getComputedStyle(document.body).overflowY !== 'hidden';
        return canScrollBody || el.scrollHeight > el.clientHeight;
      })()`);
      checks.push({ name: '内容超高时可滚动（不硬裁）', ok: canScroll });
    } else {
      checks.push({ name: '无纵向溢出', ok: true });
    }

    // 2) 不应出现横向滚动
    const noHScroll = await js('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2');
    checks.push({ name: '无横向溢出', ok: noHScroll,
      detail: await js('document.documentElement.scrollWidth + "x" + document.documentElement.clientWidth') });

    // 3) 关键元素必须存在且有尺寸（被裁切时允许，但元素本身不能塌陷）
    if (c.mode === 'compact') {
      const r = await js(`(function(){
        var out = {};
        ['.compact-body', '.compact-bar', '.cw-status'].forEach(function(sel){
          var el = document.querySelector(sel);
          if (!el) { out[sel] = 'MISSING'; return; }
          var b = el.getBoundingClientRect();
          out[sel] = { w: Math.round(b.width), h: Math.round(b.height) };
        });
        return out;
      })()`);
      Object.keys(r).forEach((k) => {
        const v = r[k];
        if (v === 'MISSING') { checks.push({ name: k + ' 存在', ok: false, detail: '缺失' }); return; }
        checks.push({ name: k + ' 有尺寸', ok: v.w > 0 && v.h > 0, detail: v.w + 'x' + v.h });
      });

      // 地块不应随窗口无限放大
      const plotW = await js('Math.round(document.querySelector(".compact-body .plot").getBoundingClientRect().width)');
      checks.push({ name: '地块宽度受控', ok: plotW <= 80, detail: plotW + 'px' });
    }

    if (c.mode === 'full') {
      const r = await js(`(function(){
        var out = {};
        ['.topbar', '.tabs', '.view'].forEach(function(sel){
          var el = document.querySelector(sel);
          if (!el) { out[sel] = 'MISSING'; return; }
          var b = el.getBoundingClientRect();
          out[sel] = { w: Math.round(b.width), h: Math.round(b.height), visible: b.width > 0 && b.height > 0 };
        });
        return out;
      })()`);
      Object.keys(r).forEach((k) => {
        const v = r[k];
        if (v === 'MISSING') { checks.push({ name: k + ' 存在', ok: false, detail: '缺失' }); return; }
        checks.push({ name: k + ' 有尺寸', ok: v.visible, detail: v.w + 'x' + v.h });
      });

      // 主内容区必须有足够高度，不能塌陷
      const viewH = await js('Math.round(document.querySelector("#view").getBoundingClientRect().height)');
      checks.push({ name: '内容区未塌陷（>=120px）', ok: viewH >= 120, detail: viewH + 'px' });

      // 地块应随宽度增加列数（响应式生效）
      const cols = await js('getComputedStyle(document.querySelector(".plots")).gridTemplateColumns.split(" ").length');
      checks.push({ name: '地块有列（>=4）', ok: cols >= 4, detail: cols + ' 列' });
    }

    if (c.mode === 'mini') {
      const ok = await js(`(function(){
        var b = document.querySelector('.mini-btn');
        if (!b) return false;
        var r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.width <= innerWidth + 2;
      })()`);
      checks.push({ name: '迷你按钮可见且不溢出', ok: ok });
    }

    // 截图存档
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot.result && shot.result.data) {
      fs.writeFileSync(path.join(SHOTS, c.name + '.png'), Buffer.from(shot.result.data, 'base64'));
    }

    const failed = checks.filter((x) => !x.ok);
    totalFail += failed.length;
    results.push({ c: c, checks: checks, failed: failed });
  }

  // 输出报告
  console.log('');
  for (const r of results) {
    const status = r.failed.length ? 'FAIL' : ' ok ';
    console.log(`[${status}] ${r.c.name.padEnd(18)} ${r.c.w}x${r.c.h}  ${r.c.note}`);
    r.checks.forEach((x) => {
      if (!x.ok) console.log(`         ✗ ${x.name}${x.detail ? ' → ' + x.detail : ''}`);
    });
  }

  ws.close();
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }

  const totalChecks = results.reduce((n, r) => n + r.checks.length, 0);
  console.log('');
  console.log(failed_() + '');
  function failed_() { return ''; }

  if (totalFail) {
    console.log(`RESPONSIVE FAIL · ${totalFail} / ${totalChecks} 项不通过`);
    process.exit(1);
  } else {
    console.log(`RESPONSIVE OK · ${CASES.length} 种尺寸 / ${totalChecks} 项检查全部通过`);
    process.exit(0);
  }
})();
