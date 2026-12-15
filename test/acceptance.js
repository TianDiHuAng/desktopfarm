// 端到端验收：用 Chrome DevTools Protocol 驱动真实浏览器，模拟点击并截图
// 覆盖：三档形态、窗口伸缩、24 块地、土地升级、旧存档迁移
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const CHROME = process.env.CHROME_PATH ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9333;
const PAGE = 'file:///' + path.join(__dirname, '..', 'game', 'index.html').replace(/\\/g, '/');
const SHOTS = path.join(__dirname, '..', '.shots');

const logs = [];
const failures = [];
function check(name, cond, detail) {
  if (cond) logs.push('  ok   ' + name);
  else { failures.push(name + (detail ? ' → ' + detail : '')); logs.push('  FAIL ' + name + (detail ? ' → ' + detail : '')); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 小工具：a 是否小于 b（用于"消耗后应该更少"这类断言）
function F_less(a, b) { return a < b; }

function getJSON(urlPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: urlPath }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

async function main() {
  if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });
  const PROFILE = path.join(SHOTS, 'profile');
  fs.rmSync(PROFILE, { recursive: true, force: true });

  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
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
  const page = targets && targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!page) throw new Error('Chrome 调试端口没有就绪');

  const WebSocket = require('./ws-lite.js');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await ws.open();

  let msgId = 0;
  const pending = new Map();
  ws.onMessage((raw) => {
    const m = JSON.parse(raw);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  function send(method, params) {
    const id = ++msgId;
    return new Promise((resolve) => { pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  }
  async function js(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result && r.result.result ? r.result.result.value : undefined;
  }
  async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (r.result && r.result.data) {
      fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'));
      return true;
    }
    return false;
  }
  const save = () => js('JSON.parse(localStorage.getItem("desktop-farm-save-v1"))');

  // reload 后要等页面真正重新就绪，否则会点到还没渲染出来的元素
  // keepMode: reload 前先记住当前形态，避免掉回默认挂件形态
  async function waitReady(keepMode) {
    for (let i = 0; i < 60; i++) {
      await sleep(200);
      try {
        if (await js('window.__farmReady === true && document.querySelectorAll(".tab").length > 0')) {
          if (keepMode && !(await js('document.body.classList.contains("mode-' + keepMode + '")'))) {
            await js('window.__setMode("' + keepMode + '")');
            await sleep(300);
          }
          return true;
        }
      } catch (e) { /* 页面正在重载，上下文可能短暂失效 */ }
    }
    throw new Error('页面 reload 后没有在 12 秒内就绪');
  }

  await send('Runtime.enable');
  await send('Page.enable');
  await sleep(1200);

  // ---------- 挂件形态 ----------
  check('界面已启动', await js('window.__farmReady === true'));
  check('默认挂件形态', await js('document.body.classList.contains("mode-compact")'));
  check('挂件显示 4 块地', (await js('document.querySelectorAll(".compact-body .plots .plot").length')) === 4);
  check('挂件有开垦按钮（底部）', await js('!!document.querySelector("[data-act=unlock]")'));
  await shot('mode-compact');

  // 种地 + 收获
  await js('document.querySelector(".compact-body .plot.empty").click()');
  await sleep(300);
  check('挂件里能种地', (await save()).plots[0].crop === 'carrot');
  // 种地之后才记录金币（种地会扣钱）
  const c0 = (await save()).coin;
  // 等待时间按实际生长时间算（天气会影响速度，不能写死）
  const growWait = await js(`(function(){
    var s = window.Farm.load();
    var p = s.plots[0];
    if (!p || !p.crop) return 33000;
    var at = window.Farm.cropReadyAt(p, s);
    return Math.max(2000, at - Date.now() + 1500);
  })()`);
  await sleep(growWait);
  check('作物成熟', (await js('document.querySelectorAll(".compact-body .plot.ready").length')) === 1);
  await shot('mode-compact-grown');
  await js('document.querySelector(".compact-body .plot.ready").click()');
  await sleep(400);
  const afterHarvest = await save();
  // 新设计：收获入仓，金币不变，但仓库数量增加
  check('挂件里收获入仓（不直接给钱）', afterHarvest.coin === c0, c0 + ' → ' + afterHarvest.coin);
  check('挂件里收获后仓库有货', await js('window.Farm.storeUsed(window.Farm.load()) > 0'));

  // ---------- 完整面板 ----------
  await js('document.querySelector("[data-act=expand]").click()');
  await sleep(500);
  check('切到完整面板', await js('document.body.classList.contains("mode-full")'));
  check('有 6 个页签（含土地、更多页）', (await js('document.querySelectorAll(".tab").length')) === 6);
  await shot('mode-full-farm');

  // ---------- 土地页：升级 + 开垦 ----------
  await js('document.querySelectorAll(".tab")[1].click()');
  await sleep(400);
  check('土地页显示 4 块地', (await js('document.querySelectorAll(".card.land").length')) === 4);
  check('土地页有 4 种土地图例', (await js('document.querySelectorAll(".soil-legend").length')) === 4);
  check('土地页有开垦按钮', await js('!!document.querySelector("[data-act=unlock]")'));
  await shot('mode-full-land');

  // 给够钱，真实点一次升级
  // 注意：不能先写 localStorage 再 reload —— 页面的 beforeunload 会用内存里的旧状态覆盖它
  // 所以直接改运行中的状态对象，然后重新渲染
  await js('(function(){ var s=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); s.coin=200000; window.__setFarm(s); })()');
  await sleep(400);
  await js('document.querySelectorAll(".tab")[1].click()');
  await sleep(400);
  await js('document.querySelector("[data-act=upSoil]").click()');
  await sleep(400);
  const afterUp = await save();
  check('点升级后第 1 块地变红土地', afterUp.plots[0].soil === 'red', '实际 ' + afterUp.plots[0].soil);
  check('升级扣了 500 金币', afterUp.coin === 200000 - 500, '剩余 ' + afterUp.coin);
  await shot('mode-full-land-upgraded');

  // 开垦新地
  const landBefore = (await save()).land;
  await js('document.querySelector("[data-act=unlock]").click()');
  await sleep(400);
  const afterUnlock = await save();
  check('开垦后土地数 +1', afterUnlock.land === landBefore + 1, landBefore + ' → ' + afterUnlock.land);
  check('plots 数组同步增长', afterUnlock.plots.length === landBefore + 1);

  // ---------- 其他页签 ----------
  await js('document.querySelectorAll(".tab")[2].click()');
  await sleep(300);
  check('牧场页有全部宠物', (await js('document.querySelectorAll(".card.shop").length')) >= 10,
    '实际 ' + (await js('document.querySelectorAll(".card.shop").length')) + ' 种');
  await shot('mode-full-pets');

  await js('document.querySelectorAll(".tab")[3].click()');
  await sleep(300);
  check('工作页有 3 份工作', (await js('document.querySelectorAll(".card.job").length')) === 3);
  await shot('mode-full-work');

  await js('document.querySelectorAll(".tab")[4].click()');
  await sleep(300);
  check('管家页有 8 级升级树', (await js('document.querySelectorAll(".tree li").length')) === 8);
  await shot('mode-full-model');

  // ---------- 窗口伸缩：不同宽度下地块列数应变化 ----------
  async function setWidth(w, h) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false });
    await sleep(400);
  }
  await js('document.querySelectorAll(".tab")[0].click()');
  await sleep(300);

  await setWidth(300, 700);
  const colsNarrow = await js('getComputedStyle(document.querySelector(".plots")).gridTemplateColumns.split(" ").length');
  await shot('resize-narrow');

  await setWidth(760, 800);
  const colsWide = await js('getComputedStyle(document.querySelector(".plots")).gridTemplateColumns.split(" ").length');
  await shot('resize-wide');

  check('窄窗口地块列数少', colsNarrow === 4, '实际 ' + colsNarrow + ' 列');
  check('宽窗口地块列数多', colsWide === 8, '实际 ' + colsWide + ' 列');
  check('伸缩后列数确实变了', colsWide > colsNarrow, colsNarrow + ' → ' + colsWide);

  // 宽窗口下一屏能放下更多地块（24 块地场景）
  await js('(function(){ var s=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); s.land=24; while(s.plots.length<24) s.plots.push({soil:"normal",crop:null,plantedAt:0}); window.__setFarm(s); })()');
  await sleep(500);
  check('24 块地全部渲染', (await js('document.querySelectorAll(".plots .plot").length')) === 24);
  await shot('mode-full-24plots');

  // 一键收获：种满并成熟
  // 用 3 级管家（无自动收获），否则自动收获会在检查前就把作物收掉
  // 成熟时间按引擎实际计算（受季节/天气影响，不能写死）
  await js(`(function(){
    var s = JSON.parse(localStorage.getItem('desktop-farm-save-v1'));
    s.model = 3;
    s.plots.forEach(function(p){ p.crop = 'carrot'; p.plantedAt = 0; });
    // 用 cropReadyAt 回推（它已包含降雪减速等实际修正），再留 5 秒余量
    s.plots.forEach(function(p){
      p.plantedAt = Date.now();
      var need = window.Farm.cropReadyAt(p, s) - p.plantedAt;
      p.plantedAt = Date.now() - need - 5000;
    });
    window.__setFarm(s);
  })()`);
  await sleep(500);
  check('全部成熟', (await js('document.querySelectorAll(".plots .plot.ready").length')) === 24);
  check('出现一键收获按钮', await js('!!document.querySelector("[data-act=harvestAll]")'));
  await js('document.querySelector("[data-act=harvestAll]").click()');
  await sleep(500);
  check('一键收获后地块全空', (await js('document.querySelectorAll(".plots .plot.ready").length')) === 0);

  // ---------- 管家加成与自动化 ----------
  await js('(function(){ var s=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); s.model=1; s.plots.forEach(function(p){p.crop=null;}); window.__setFarm(s); })()');
  await sleep(300);
  const yield1 = await js('window.Farm.modelYield(window.Farm.load())');
  await js('(function(){ var s=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); s.model=8; window.__setFarm(s); })()');
  await sleep(300);
  const yield8 = await js('window.Farm.modelYield(window.Farm.load())');
  check('8 级管家售价倍率高于 1 级', yield8 > yield1, 'x' + yield1 + ' → x' + yield8);

  await js('document.querySelectorAll(".tab")[4].click()');
  await sleep(400);
  check('管家页有 4 张加成卡', (await js('document.querySelectorAll(".mstat").length')) === 4);
  check('管家页有 3 个功能解锁项', (await js('document.querySelectorAll(".perk").length')) === 3);
  check('8 级时功能全解锁', (await js('document.querySelectorAll(".perk.on").length')) === 3);
  await shot('mode-full-model-boost');

  // 一键播种（4 级解锁）
  await js('(function(){ var s=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); s.model=4; s.coin=99999; s.plots.forEach(function(p){p.crop=null;}); window.__setFarm(s); })()');
  await sleep(400);
  await js('document.querySelectorAll(".tab")[0].click()');
  await sleep(400);
  check('4 级出现一键播种按钮', await js('!!document.querySelector("[data-act=plantAll]")'));
  await js('document.querySelector("[data-act=plantAll]").click()');
  await sleep(500);
  const plantedAll = (await save()).plots.filter((p) => p.crop).length;
  check('一键播种种满所有地', plantedAll === 24, '实际种了 ' + plantedAll);

  // ---------- 迷你形态 ----------
  await js('window.__setMode("mini")');
  await sleep(400);
  check('切到迷你形态', await js('document.body.classList.contains("mode-mini")'));
  check('迷你形态只有一个按钮', (await js('document.querySelectorAll(".mini-btn").length')) === 1);
  await shot('mode-mini');

  await js('document.querySelector(".mini-btn").click()');
  await sleep(400);
  check('点迷你图标回到挂件', await js('document.body.classList.contains("mode-compact")'));

  // ---------- 更多页：二级页签 ----------
  await js('window.__setMode("full")');
  await sleep(500);
  check('完整面板有 6 个页签', (await js('document.querySelectorAll(".tab").length')) === 6);
  await js('document.querySelectorAll(".tab")[5].click()');
  await sleep(400);
  check('更多页有 15 个二级页签', (await js('document.querySelectorAll(".subtab").length')) === 15);
  check('默认在任务分组', (await js('document.querySelectorAll(".card.quest").length')) === 3);
  check('任务分组只有 3 个任务（不混入其他内容）',
    (await js('document.querySelectorAll(".card.ach").length')) === 0);

  // 切到成就分组
  await js('document.querySelector("[data-more=ach]").click()');
  await sleep(400);
  check('成就分组有 16 个成就', (await js('document.querySelectorAll(".card.ach").length')) === 16);
  check('成就分组没有任务', (await js('document.querySelectorAll(".card.quest").length')) === 0);

  // 切到抽蛋分组
  await js('document.querySelector("[data-more=egg]").click()');
  await sleep(400);
  check('抽蛋分组有抽蛋按钮', await js('!!document.querySelector("[data-act=drawEgg]")'));
  await shot('mode-full-egg');

  // 给钱后真实抽一次蛋
  await js('(function(){ var st=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); st.coin=50000; window.__setFarm(st); })()');
  await sleep(400);
  const eggBefore = (await save()).coin;
  await js('document.querySelector("[data-act=drawEgg]").click()');
  await sleep(500);
  const eggAfter = await save();
  check('抽蛋后记录了历史', eggAfter.eggLog.length >= 1, '实际 ' + eggAfter.eggLog.length);
  check('抽蛋计入统计', eggAfter.stats.eggs >= 1);
  const lastEgg = eggAfter.eggLog[0];
  check('抽蛋账目自洽', eggAfter.coin === eggBefore - 700 + lastEgg.coin,
    eggBefore + ' - 700 + ' + lastEgg.coin + ' 应为 ' + eggAfter.coin);

  // 成就领取
  await js('document.querySelector("[data-more=ach]").click()');
  await sleep(300);
  await js('(function(){ var st=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); st.stats.harvests=5; st.achievements={}; window.__setFarm(st); })()');
  await sleep(500);
  check('达成的成就有领取按钮', await js('!!document.querySelector("[data-act=claimAch]")'));
  const achBefore = (await save()).coin;
  await js('document.querySelector("[data-act=claimAch]").click()');
  await sleep(500);
  const achAfter = await save();
  check('领成就后金币增加', achAfter.coin > achBefore, achBefore + ' → ' + achAfter.coin);
  check('成就被标记为已领', Object.keys(achAfter.achievements || {}).length >= 1);

  // ---------- 加工坊 ----------
  await js('(function(){ var st=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); st.coin=50000; st.store={carrot:6,corn:6}; window.__setFarm(st); })()');
  await sleep(400);
  await js('document.querySelector("[data-more=craft]").click()');
  await sleep(400);
  check('加工分组有仓库', (await js('document.querySelectorAll(".store-chip").length')) === 2);
  check('有 5 个配方', (await js('document.querySelectorAll(".card.recipe").length')) === 5);

  await js('document.querySelector("[data-act=startCraft]").click()');
  await sleep(500);
  const crafted = await save();
  check('开始加工后出现加工中任务', (crafted.crafting || []).length === 1, '实际 ' + (crafted.crafting || []).length);
  check('加工消耗了原料', F_less(crafted.store.carrot || 0, 6), '胡萝卜剩 ' + (crafted.store.carrot || 0));
  await shot('mode-full-craft');

  // ---------- 皮肤 ----------
  await js('document.querySelector("[data-more=theme]").click()');
  await sleep(400);
  check('皮肤分组有 6 个主题', (await js('document.querySelectorAll(".theme-card").length')) === 6);
  check('经典皮肤标记为使用中', await js('!!document.querySelector(".theme-card.active")'));
  await js('(function(){ var b=document.querySelector("[data-act=buyTheme]"); if(b) b.click(); })()');
  await sleep(600);
  check('购买/切换皮肤后主题色变化', (await js('document.body.dataset.theme')) !== 'classic',
    '当前 ' + (await js('document.body.dataset.theme')));
  await shot('mode-full-themes');

  // ---------- 图鉴 ----------
  await js('document.querySelector("[data-more=codex]").click()');
  await sleep(400);
  check('图鉴有 4 个分组', (await js('document.querySelectorAll(".codex-group").length')) === 4);
  check('图鉴有已收集的格子', (await js('document.querySelectorAll(".codex-cell.got").length')) > 0,
    '已收集 ' + (await js('document.querySelectorAll(".codex-cell.got").length')) + ' 个');
  await shot('mode-full-codex');

  // ---------- 音乐 ----------
  await js('document.querySelector("[data-more=music]").click()');
  await sleep(400);
  check('音乐页有音效开关', await js('!!document.querySelector("[data-act=toggleSound]")'));
  check('音乐页有播放控制', await js('!!document.querySelector("[data-act=musicToggle]")'));
  check('音乐页有音量滑块', await js('!!document.querySelector(".vol")'));
  check('音乐页有导入按钮', await js('!!document.querySelector("[data-act=pickMusic]")'));
  check('音乐页有文件夹导入', await js('!!document.querySelector("[data-act=pickFolder]")'));
  // 音效开关真实切换
  const before = await js('window.FarmSound.isOn()');
  await js('document.querySelector("[data-act=toggleSound]").click()');
  await sleep(400);
  const after = await js('window.FarmSound.isOn()');
  check('音效开关能切换', before !== after, before + ' → ' + after);
  await js('document.querySelector("[data-act=toggleSound]").click()');
  await sleep(300);
  await shot('mode-full-music');

  // ---------- 离线结算面板 ----------
  // 造状态：地里有成熟作物 + 待领离线收益（新格式：条目带 type）
  await js(`(function(){
    var st = JSON.parse(localStorage.getItem('desktop-farm-save-v1'));
    // 确保有成熟作物，用来验证「领离线后不会残留可收的菜」
    st.plots = st.plots.map(function(p, i){
      return i < 3 ? { soil: p.soil || 'normal', crop: 'carrot', plantedAt: Date.now() - 999999 } : p;
    });
    st.offline = {
      items: [
        { type: 'crop', icon: '🌾', text: '自动收获 3 块地', coin: 90, token: 0 },
        { type: 'pet', icon: '🐣', text: '小鸡打工回来', coin: 30, token: 0 }
      ],
      coin: 120, token: 0, awayMs: 600000, rate: 0.5, at: Date.now()
    };
    window.__setFarm(st);
  })()`);
  await sleep(500);
  check('离线面板出现', await js('document.querySelector("#welcome").classList.contains("show")'));
  check('离线面板有领取按钮', await js('!!document.querySelector("[data-act=claimOffline]")'));

  // 关键：按钮必须真的可点击（不能被子元素的 pointer-events:none 挡住）
  const clickable = await js(`(function(){
    var btn = document.querySelector('[data-act=claimOffline]');
    if (!btn) return { ok: false, reason: '按钮不存在' };
    var r = btn.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return { ok: false, reason: '按钮尺寸为 0' };
    // 用 elementFromPoint 检查该位置最上层元素是不是按钮本身（或其子元素）
    var cx = Math.round(r.left + r.width / 2);
    var cy = Math.round(r.top + r.height / 2);
    var top = document.elementFromPoint(cx, cy);
    var hit = top && (top === btn || btn.contains(top));
    var pe = getComputedStyle(btn).pointerEvents;
    return {
      ok: hit && pe !== 'none',
      reason: hit ? ('pointer-events=' + pe) : ('被 ' + (top ? top.className || top.tagName : 'null') + ' 挡住'),
      rect: Math.round(r.width) + 'x' + Math.round(r.height)
    };
  })()`);
  check('领取按钮可点击（未被遮挡）', clickable.ok, clickable.reason + ' ' + (clickable.rect || ''));

  const offCoinBefore = (await save()).coin;
  await js('document.querySelector("[data-act=claimOffline]").click()');
  await sleep(500);
  const offAfter = await save();
  check('领取离线收益后金币增加', offAfter.coin > offCoinBefore, offCoinBefore + ' → ' + offAfter.coin);
  check('领取后待领池清空', offAfter.offline === null);

  // 关键回归：离线已自动收菜（和 6 级自动收获一致），
  // 领完离线后地里不应还有「成熟待收」的作物，避免「收菜 + 领离线」重复拿钱
  const ripeAfterClaim = await js(`(function(){
    var s = JSON.parse(localStorage.getItem('desktop-farm-save-v1'));
    return s.plots.filter(function(p){ return p.crop && window.Farm.cropReady(p, s); }).length;
  })()`);
  check('领完离线后没有成熟待收的作物', ripeAfterClaim === 0, '残留 ' + ripeAfterClaim + ' 块成熟');

  // 旧格式存档污染：只有纯文本作物条目（无 type），应被过滤并拒绝领取
  await js(`(function(){
    var st = JSON.parse(localStorage.getItem('desktop-farm-save-v1'));
    st.offline = {
      items: [{ icon: '🌾', text: '2 块地的作物已成熟（等你来收）', coin: 99, token: 0, keep: true }],
      coin: 99, token: 0, awayMs: 600000, rate: 0.5, at: Date.now()
    };
    window.__setFarm(st);
  })()`);
  await sleep(500);
  const coinB4StaleClaim = (await save()).coin;
  // 面板可能显示旧内容；直接调引擎验证过滤逻辑
  const staleRes = await js(`(function(){
    var st = window.Farm.load();
    var r = window.Farm.claimOffline(st);
    window.__setFarm(st);
    return { ok: r.ok, msg: r.msg, coin: st.coin };
  })()`);
  check('旧格式作物条目被拒绝领取', staleRes.ok === false, staleRes.msg);
  check('拒绝时金币不变', staleRes.coin === coinB4StaleClaim, coinB4StaleClaim + ' → ' + staleRes.coin);
  await shot('mode-full-offline');

  // ---------- 邻居 ----------
  await js('document.querySelector("[data-more=neighbor]").click()');
  await sleep(400);
  check('邻居页有 4 个邻居', (await js('document.querySelectorAll(".card.neighbor").length')) === 4);
  check('每个邻居有 4 块地', (await js('document.querySelectorAll(".nplot").length')) === 16);
  check('有帮忙浇水按钮', await js('!!document.querySelector("[data-act=help]")'));
  check('显示今日可偷次数', (await js('document.body.innerHTML.indexOf("今日可偷") > -1')));

  // 帮忙浇水：金币应增加
  const helpBefore = (await save()).coin;
  await js('document.querySelector("[data-act=help]").click()');
  await sleep(500);
  const helpAfter = await save();
  check('帮忙后金币增加', helpAfter.coin > helpBefore, helpBefore + ' → ' + helpAfter.coin);
  check('帮忙后好感度上升', (Object.values(helpAfter.friend || {}).reduce((a, b) => a + b, 0)) > 0);

  // 偷菜：找到可偷的地块
  const stealable = await js('document.querySelectorAll(".nplot.ready").length');
  if (stealable > 0) {
    const stealBefore = (await save()).coin;
    await js('document.querySelector(".nplot.ready").click()');
    await sleep(500);
    const stealAfter = await save();
    check('偷菜后金币增加', stealAfter.coin > stealBefore, stealBefore + ' → ' + stealAfter.coin);
    check('偷菜后次数减少', (stealAfter.steal.count || 0) >= 1, '已偷 ' + (stealAfter.steal.count || 0));
  } else {
    // 邻居作物还没熟，把时间往前推制造成熟状态
    await js('(function(){ var st=JSON.parse(localStorage.getItem("desktop-farm-save-v1")); Object.keys(st.neighbors||{}).forEach(function(k){ st.neighbors[k].plots.forEach(function(p){ p.plantedAt = Date.now() - 9999999; }); }); window.__setFarm(st); })()');
    await sleep(500);
    const stealable2 = await js('document.querySelectorAll(".nplot.ready").length');
    check('推进时间后出现可偷地块', stealable2 > 0, '可偷 ' + stealable2);
    const stealBefore = (await save()).coin;
    await js('document.querySelector(".nplot.ready").click()');
    await sleep(500);
    const stealAfter = await save();
    check('偷菜后金币增加', stealAfter.coin > stealBefore, stealBefore + ' → ' + stealAfter.coin);
  }
  await shot('mode-full-neighbor');

  // ---------- 图鉴收集奖励 ----------
  await js('document.querySelector("[data-more=codex]").click()');
  await sleep(400);
  check('图鉴有 5 个收集奖励项', (await js('document.querySelectorAll(".card.codex-reward").length')) === 5);

  // 造一个集齐作物图鉴的状态，验证能领奖
  await js(`(function(){
    var st = JSON.parse(localStorage.getItem('desktop-farm-save-v1'));
    st.codexReward = {};
    st.codex = st.codex || { crop:{}, pet:{}, egg:{}, recipe:{} };
    Object.keys(window.Farm.CROPS).forEach(function(id){ st.codex.crop[id] = Date.now(); });
    window.__setFarm(st);
  })()`);
  await sleep(500);
  check('集齐后出现领取按钮', await js('!!document.querySelector("[data-act=claimCodex]")'));
  const codexBefore = (await save()).coin;
  await js('document.querySelector("[data-act=claimCodex]").click()');
  await sleep(500);
  const codexAfter = await save();
  check('领取图鉴奖励后金币增加', codexAfter.coin > codexBefore, codexBefore + ' → ' + codexAfter.coin);
  check('图鉴奖励被标记已领', !!(codexAfter.codexReward && codexAfter.codexReward.crop));
  await shot('mode-full-codex');

  // ---------- 存档导出导入 ----------
  await js('document.querySelector("[data-more=save]").click()');
  await sleep(400);
  check('存档页有存档摘要', (await js('document.querySelectorAll(".save-row").length')) >= 6);
  check('存档页有备份/恢复分栏', (await js('document.querySelectorAll(".save-tab").length')) === 2);

  // 默认在「备份」栏，有导出按钮
  check('备份栏有导出按钮', await js('!!document.querySelector("[data-act=exportSave]")'));

  // 真实点一次导出
  await js('document.querySelector("[data-act=exportSave]").click()');
  await sleep(600);
  const codeText = await js('(document.getElementById("saveCode")||{}).value');
  check('生成存档码', !!codeText && codeText.length > 20, '长度 ' + (codeText ? codeText.length : 0));
  await shot('mode-full-save');

  // 切到恢复栏
  await js('document.querySelector("[data-act=saveTab][data-savetab=import]").click()');
  await sleep(400);
  check('切到恢复栏后有导入框', await js('!!document.getElementById("importBox")'));
  check('切到恢复栏后有导入按钮', await js('!!document.querySelector("[data-act=importSave]")'));

  // 验证导入：改动金币后用存档码恢复
  const coinBeforeImport = (await save()).coin;
  await js(`(function(){
    var st = JSON.parse(localStorage.getItem('desktop-farm-save-v1'));
    st.coin = 1;
    window.__setFarm(st);
  })()`);
  await sleep(400);
  check('金币已被改成 1', (await save()).coin === 1);
  // 粘贴存档码并恢复
  await js(`(function(){
    var box = document.getElementById('importBox');
    box.value = ${JSON.stringify(codeText)};
    document.querySelector('[data-act=importSave]').click();
  })()`);
  await sleep(600);
  const coinAfterImport = (await save()).coin;
  check('导入后金币恢复', coinAfterImport === coinBeforeImport, '1 → ' + coinAfterImport + '（应为 ' + coinBeforeImport + '）');

  ws.close();
  chrome.kill();

  console.log('\n' + logs.join('\n'));
  console.log(failures.length
    ? '\nACCEPTANCE FAIL（' + failures.length + ' 项）\n' + failures.map((f) => '  · ' + f).join('\n')
    : '\nACCEPTANCE OK · 全部通过');
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error('\n' + logs.join('\n'));
  console.error('\nACCEPTANCE ERROR: ' + e.message);
  process.exit(1);
});
