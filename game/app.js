// 桌面农场 · 界面逻辑（窗口可伸缩，布局随尺寸自适应）
(function () {
  'use strict';
  const F = window.Farm;
  const $ = (sel) => document.querySelector(sel);
  const s = F.load();
  const tabs = ['farm', 'land', 'pets', 'work', 'model', 'more'];
  let tab = 'farm';
  let selectedCrop = 'carrot';
  let lastTick = Date.now();

  const api = window.farmWindow || null;
  let mode = (api && api.initialMode) || 'compact';

  const fmt = (n) => (n >= 100000 ? (n / 1000).toFixed(0) + 'k' : n >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(n));
  const fmtMs = (ms) => {
    if (ms <= 0) return '0秒';
    const m = Math.floor(ms / 60000);
    const sec = Math.ceil((ms % 60000) / 1000);
    return m ? m + '分' + (sec ? sec + '秒' : '') : sec + '秒';
  };
  const fmtAgo = (ms) => {
    const m = Math.round(ms / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟';
    return Math.round(m / 60) + ' 小时';
  };

  function toast(res) {
    const el = $('#toast');
    el.textContent = res.msg;
    el.className = 'toast show ' + (res.ok ? 'good' : 'bad');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => (el.className = 'toast'), 1800);
    if (window.FarmSound) window.FarmSound.play(res.ok ? 'tap' : 'error');
  }

  function act(fn) {
    const res = fn(s);
    if (res.ok) F.save(s);
    toast(res);
    render();
    return res;
  }

  // 动作 → 音效
  const SFX = {
    plant: 'plant', harvest: 'harvest', harvestAll: 'harvest',
    upSoil: 'upgrade', upgrade: 'upgrade', unlock: 'upgrade',
    exchange: 'coin', claimJob: 'coin', collect: 'coin', daily: 'coin',
    claimAch: 'rare', claimQuest: 'coin', drawEgg: 'egg',
    steal: 'coin', help: 'coin', gift: 'rare',
    claimOffline: 'coin', startCraft: 'plant', collectCraft: 'harvest',
  };
  function sfx(name) {
    if (window.FarmSound && name) window.FarmSound.play(name);
  }

  function setMode(next) {
    mode = next;
    document.body.className = 'mode-' + next + (api ? '' : ' in-browser');
    // 切形态时清掉挂件模式留下的内联高度，否则完整面板会被压扁
    document.body.style.height = '';
    lastFit = 0;
    if (api) api.setMode(next);
    else localStorage.setItem('desktop-farm-mode', next);  // 浏览器预览下记住形态
    render();
  }
  window.__setMode = setMode;

  // ---------- 特效 ----------
  // 收获：金币从地块位置向上散开
  function burstCoins(el, text) {
    const fx = $('#fx');
    if (!fx || !el) return;
    const r = el.getBoundingClientRect();
    const shell = $('#shell').getBoundingClientRect();
    const cx = r.left - shell.left + r.width / 2;
    const cy = r.top - shell.top + r.height / 2;

    // 金色光圈
    const ring = document.createElement('div');
    ring.className = 'fx-ring';
    ring.style.left = (cx - 22) + 'px';
    ring.style.top = (cy - 22) + 'px';
    ring.style.width = '44px';
    ring.style.height = '44px';
    fx.appendChild(ring);
    setTimeout(() => ring.remove(), 700);

    // 散开的金币
    const n = 5;
    for (let i = 0; i < n; i++) {
      const c = document.createElement('div');
      c.className = 'fx-coin';
      c.textContent = '🪙';
      c.style.left = (cx - 8) + 'px';
      c.style.top = (cy - 8) + 'px';
      c.style.setProperty('--dx', ((i - (n - 1) / 2) * 13) + 'px');
      c.style.animationDelay = (i * 0.035) + 's';
      fx.appendChild(c);
      setTimeout(() => c.remove(), 1000);
    }

    // 收益数字
    if (text) {
      const t = document.createElement('div');
      t.className = 'fx-coin';
      t.textContent = text;
      t.style.left = (cx - 12) + 'px';
      t.style.top = (cy - 20) + 'px';
      t.style.fontSize = '17px';
      t.style.animationDuration = '1.05s';
      fx.appendChild(t);
      setTimeout(() => t.remove(), 1100);
    }
  }

  // 作物成熟：地块闪一下光圈（只在刚成熟时触发一次）
  const ringedPlots = new Set();
  function checkRipeRings() {
    s.plots.forEach((p, i) => {
      if (!p.crop) { ringedPlots.delete(i); return; }
      const ready = F.cropReady(p, s);
      if (ready && !ringedPlots.has(i)) {
        ringedPlots.add(i);
        const el = document.querySelector(`.plots .plot[data-i="${i}"]`);
        if (el) {
          const fx = $('#fx');
          const shell = $('#shell');
          if (!fx || !shell) return;
          const r = el.getBoundingClientRect();
          const sr = shell.getBoundingClientRect();
          const ring = document.createElement('div');
          ring.className = 'fx-ring';
          ring.style.left = (r.left - sr.left + r.width / 2 - 20) + 'px';
          ring.style.top = (r.top - sr.top + r.height / 2 - 20) + 'px';
          ring.style.width = '40px';
          ring.style.height = '40px';
          fx.appendChild(ring);
          setTimeout(() => ring.remove(), 700);
        }
      } else if (!ready) {
        ringedPlots.delete(i);
      }
    });
  }

  // 供验收/调试直接替换游戏状态并重渲染
  // （不能靠写 localStorage 再 reload：beforeunload 会用内存里的旧状态把它覆盖掉）
  window.__setFarm = function (next) {
    Object.keys(s).forEach((k) => { delete s[k]; });
    Object.assign(s, next);
    F.save(s);
    render();
  };

  // 性能基准用的钩子
  window.__render = render;
  window.__tickTimers = tickTimers;

  // ---------- 派生 ----------
  function readyPlots() { return s.plots.map((p, i) => ({ p: p, i: i })).filter((x) => F.cropReady(x.p, s)); }
  function readyCount() { return readyPlots().length; }
  function petDoneCount() { return s.pets.filter(F.petJobDone).length; }
  function jobReady() { return (s.job && F.jobDone(s)) || s.daily.day !== new Date().toDateString(); }
  function pendingTotal() { return readyCount() + petDoneCount() + (jobReady() ? 1 : 0); }

  // 按窗口宽度决定一排显示几块地：宽了就多排，窄了就少排
  function columnsForPlots() {
    const w = window.innerWidth;
    if (w >= 620) return 8;
    if (w >= 480) return 6;
    if (w >= 380) return 5;
    return 4;
  }

  // ---------- 迷你形态 ----------
  function renderMini() {
    const ready = readyPlots();
    let icon = '🌱';
    if (ready.length) icon = F.CROPS[ready[0].p.crop].icon;
    else {
      const growing = s.plots.find((p) => p.crop);
      if (growing) icon = F.CROPS[growing.crop].icon;
    }
    $('#mini-icon').textContent = icon;
    const badge = $('#mini-badge');
    const n = pendingTotal();
    badge.textContent = n > 9 ? '9+' : n ? String(n) : '';
    badge.classList.toggle('on', n > 0);
    document.body.classList.toggle('has-pending', n > 0);
  }

  // ---------- 顶栏 ----------
  function renderTop() {
    const env = F.environment(s);
    const season = env.seasonDef;
    const weather = env.weather;
    const title = F.currentTitle(s);
    const html = `
      <div class="brand"><span class="brand-icon">🌾</span><span class="brand-name">桌面农场</span></div>
      <div class="top-right">
        <div class="env-chip" title="${season.full} · ${weather.name}：${weather.desc}">
          <span class="env-season">${season.icon}</span>
          <span class="env-weather">${weather.icon}</span>
        </div>
        <div class="wallet">
          <span class="chip coin" title="金币"><i class="ico-coin"></i>${fmt(s.coin)}</span>
          <span class="chip token" title="Token"><i class="ico-token"></i>${fmt(s.token)}</span>
          <span class="chip level" title="称号：${title.name}">${title.name}</span>
        </div>
      </div>`;
    const el = $('#top');
    if (el) el.innerHTML = html;
    return html;
  }

  // ---------- 地块渲染（三档形态共用） ----------
  function plotsHtml(compact) {
    // 挂件形态固定 4 列，完整面板按宽度自适应
    const cols = compact ? 4 : columnsForPlots();
    // 把列数同步给引擎，连片加成需要知道网格宽度
    s.plotCols = cols;
    const ready = readyCount();

    // 挂件形态：只显示整行（4 的倍数），多余的地块在底部提示，避免最后一行残缺
    let displayPlots = s.plots;
    let hiddenCount = 0;
    if (compact) {
      const maxRows = 2;                       // 挂件最多 2 行
      const cap = maxRows * 4;
      if (s.plots.length > cap) {
        displayPlots = s.plots.slice(0, cap);
        hiddenCount = s.plots.length - cap;
      }
    }

    const cells = displayPlots.map((p, i) => {
      const soil = F.soilOf(p);
      if (!p.crop) {
        return `<button class="plot empty soil-${p.soil}" data-act="plant" data-i="${i}"
          title="${soil.name} · 种下${F.CROPS[selectedCrop].name}"
          style="--soil-color:${soil.color}"><span class="plot-plus">＋</span></button>`;
      }
      const def = F.CROPS[p.crop];
      const prog = F.cropProgress(p, s);
      const isReady = prog >= 1;
      // 生长阶段：幼苗 → 成长 → 将熟 → 成熟
      // 用尺寸 + 透明度 + 小苗点缀来表现，而不是只换 emoji
      let stage = 'seed';
      if (isReady) stage = 'ripe';
      else if (prog >= 0.66) stage = 'almost';
      else if (prog >= 0.3) stage = 'growing';

      const baseSize = compact ? 16 : 20;
      const sizeByStage = { seed: 0.62, growing: 0.78, almost: 0.92, ripe: 1 };
      const size = Math.round(baseSize * sizeByStage[stage] * (compact ? 0.85 : 1));
      const fert = typeof p.fertility === 'number' ? p.fertility : F.FERTILITY_MAX;
      const fertLow = fert < 40;
      const round = F.cropRoundInfo(p);
      const roundBadge = round && !compact ? `<i class="round-badge">${round.round}/${round.total}</i>` : '';
      // 幼苗期在作物下方加一点土堆，视觉上像刚发芽
      const sprout = stage === 'seed' ? '<i class="sprout-dot"></i>' : '';
      // 稀有作物：加星芒装饰，和普通作物区分开
      const rareFx = def.rarity ? `<i class="rare-fx" data-r="${def.rarity}"></i>` : '';
      // 连片标记：相邻同种作物有加成时显示
      const cluster = F.clusterBonus(s, i, cols);
      const clusterTag = cluster.count >= 2 && !compact ? `<i class="cluster-tag">${cluster.count}连</i>` : '';
      // 浇水 / 吹倒 / 冻结标记
      const wateredMark = p.watered && !compact ? '<i class="watered-mark">💧</i>' : '';
      const frozen = F.growthPaused(p, s);

      return `<button class="plot soil-${p.soil} stage-${stage} ${isReady ? 'ready' : ''} ${fertLow ? 'low-fert' : ''} ${def.rarity ? 'plot-rare' : ''} ${cluster.count >= 2 ? 'plot-cluster' : ''} ${frozen ? 'frozen' : ''}" data-act="harvest" data-i="${i}"
        data-prog="${prog.toFixed(3)}"
        title="${soil.name} · ${def.name} · 卖${F.sellOf(p, s, i)} · 肥力 ${Math.round(fert)}%${cluster.count >= 2 ? ' · 连片' + cluster.count : ''}${p.watered ? ' · 已浇水' : ''}${frozen ? ' · 降雪停止生长' : ''}"
        style="--soil-color:${soil.color}">
        <span class="crop" style="font-size:${size}px">${def.icon}</span>
        ${sprout}
        ${rareFx}
        ${clusterTag}
        ${wateredMark}
        ${roundBadge}
        <span class="bar"><i style="width:${prog * 100}%"></i></span>
        <span class="plot-time" data-timer="${F.cropReadyAt(p, s)}" data-ready="${isReady ? 1 : 0}">${isReady ? '收' : fmtMs(F.cropReadyAt(p, s) - Date.now())}</span>
        ${p.soil !== 'normal' && !compact ? `<i class="soil-mark">${p.soil === 'red' ? '红' : p.soil === 'black' ? '黑' : '金'}</i>` : ''}
        ${fertLow && !compact ? '<i class="fert-warn">瘠</i>' : ''}
      </button>`;
    }).join('');

    const unlock = !compact && s.land < F.MAX_PLOTS
      ? `<button class="plot unlock" data-act="unlock" title="开垦新地">
           <span class="plot-plus">＋</span><span class="unlock-cost">${fmt(F.unlockCost(s))}</span>
         </button>`
      : '';

    const emptyCount = s.plots.filter((p) => !p.crop).length;
    const canPlantAll = F.hasPerk(s, 'plantAll') && emptyCount > 0;
    const canUnlock = compact && s.land < F.MAX_PLOTS;
    // 浇水按钮：有未浇水的作物时才显示
    const needWater = s.plots.filter((p) => p.crop && !p.watered && !F.cropReady(p, s)).length;
    const wLeft = F.waterLeft(s);
    const rainy = F.isRainyWeather();

    // 挂件底部提示：还有更多地
    const moreHint = hiddenCount > 0
      ? `<button class="more-plots" data-act="expand">还有 ${hiddenCount} 块地 →</button>`
      : '';

    return `<div class="plots" style="--cols:${cols}">${cells}${unlock}</div>
      ${moreHint}
      <div class="plot-actions">
        ${ready > 1 ? `<button class="btn primary" data-act="harvestAll">一键收获 ${ready} 块</button>` : ''}
        ${needWater > 0 ? `<button class="btn water-btn" data-act="waterAll" ${(!rainy && wLeft <= 0) ? 'disabled' : ''}>
          💧 ${rainy ? '雨天自动浇' : '浇水 ' + needWater + ' 块（剩 ' + wLeft + '）'}
        </button>` : ''}
        ${canUnlock ? `<button class="btn" data-act="unlock">开垦 +${fmt(F.unlockCost(s))}</button>` : ''}
        ${canPlantAll ? `<button class="btn" data-act="plantAll">一键播种（${emptyCount} 块）</button>` : ''}
      </div>`;
  }

  // ---------- 挂件形态 ----------
  function renderCompact() {
    const env = F.environment(s);
    const seeds = Object.keys(F.CROPS).slice(0, 3).map((id) => {
      const c = F.CROPS[id];
      const locked = s.model < c.level;
      return `<button class="seed-mini ${id === selectedCrop ? 'on' : ''} ${locked ? 'locked' : ''}"
        data-act="pick" data-crop="${id}" ${locked ? 'disabled' : ''}
        title="${c.name} · ${c.cost}金币 · 卖${c.sell}">${c.icon}</button>`;
    }).join('');

    const pet = s.pets.find((p) => F.petJobDone(p)) || s.pets[0];
    let petHtml = '';
    if (pet) {
      const def = F.PETS[pet.id];
      const done = F.petJobDone(pet);
      const working = F.petWorking(pet);
      petHtml = `<button class="pet-mini ${done ? 'ready' : ''}"
        ${done ? `data-act="collect" data-i="${s.pets.indexOf(pet)}"`
          : working ? 'disabled'
          : `data-act="send" data-i="${s.pets.indexOf(pet)}"`}
        title="${def.name} · ${done ? '领工钱' : working ? def.jobName + '中' : '去' + def.jobName}">
        <span>${done ? '💰' : def.icon}</span><small>${done ? '领' : working ? fmtMs(F.petJobEnd(pet) - Date.now()) : '派'}</small>
      </button>`;
    }

    const jobBtn = s.job
      ? `<button class="btn small ${F.jobDone(s) ? 'primary' : ''}" data-act="claimJob" ${F.jobDone(s) ? '' : 'disabled'}>${F.jobDone(s) ? '领工钱' : '工作中'}</button>`
      : `<button class="btn small" data-act="startJob" data-id="water">去打工</button>`;

    const daily = s.daily.day === new Date().toDateString() && s.daily.claimed;
    const ready = readyCount();

    // 顶部状态条：季节天气 + 可收数量，让挂件也有信息层次
    const statusBar = `<div class="cw-status">
      <span class="cw-env">${env.seasonDef.icon}${env.weather.icon}</span>
      ${ready ? `<span class="cw-ready">${ready} 块可收</span>` : `<span class="cw-idle">${s.land} 块地</span>`}
      <span class="cw-grow"></span>
      <span class="cw-coin"><i class="ico-coin"></i>${fmt(s.coin)}</span>
      <span class="cw-token"><i class="ico-token"></i>${fmt(s.token)}</span>
    </div>`;

    return `<section class="compact-body">
      ${statusBar}
      ${plotsHtml(true)}
      <div class="compact-bar">
        <div class="seeds-mini">${seeds}</div>
        ${petHtml}
        ${jobBtn}
        <button class="btn small ${daily ? '' : 'primary'}" data-act="daily" ${daily ? 'disabled' : ''}>${daily ? '已签' : '签到'}</button>
        <button class="btn small" data-act="expand">更多</button>
      </div>
    </section>`;
  }

  // ---------- 农场页 ----------
  function renderFarm() {
    const env = F.environment(s);
    const seasonKey = env.season;

    const seeds = Object.keys(F.CROPS).map((id) => {
      const c = F.CROPS[id];
      const locked = s.model < c.level;
      const sb = F.seasonBonusFor(id, seasonKey);
      const fakePlot = { crop: id, soil: 'normal', fertility: 100 };
      const realSell = F.sellOf(fakePlot, s);
      const realGrow = F.growMsOf(fakePlot, s);
      // 季节限定作物
      const seasonLocked = c.seasonLock && c.seasonLock !== seasonKey;
      const lockName = seasonLocked ? F.SEASONS[c.seasonLock].full : '';
      const disabled = locked || seasonLocked;

      let tag = '';
      if (c.rarity) tag = `<i class="season-tag rare">稀有</i>`;
      else if (c.regrow > 0) tag = `<i class="season-tag regrow">可收${c.regrow}次</i>`;
      else if (sb.tag === '当季') tag = '<i class="season-tag good">当季</i>';
      else if (sb.tag === '反季') tag = '<i class="season-tag pricey">反季·贵</i>';

      let sub;
      if (locked) sub = '管家 Lv.' + c.level + ' 解锁';
      else if (seasonLocked) sub = '只能在' + lockName + '种植';
      else sub = c.cost + ' 金币 · ' + fmtMs(realGrow) + ' · 卖' + realSell;

      return `<button class="seed ${id === selectedCrop ? 'on' : ''} ${disabled ? 'locked' : ''} ${sb.tag === '当季' && !c.rarity ? 'in-season' : ''} ${c.rarity ? 'rare-seed' : ''}"
        data-act="pick" data-crop="${id}" ${disabled ? 'disabled' : ''}>
        <span>${c.icon}</span>
        <b>${c.name}${tag}</b>
        <small>${sub}</small>
      </button>`;
    }).join('');

    return `<section class="panel farm-panel">
      <h2>我的菜地 <small>${s.land} / ${F.MAX_PLOTS} 块</small></h2>
      ${renderEnvBanner(env)}
      ${renderFestivalBanner()}
      ${plotsHtml(false)}
      <h2>选种子 <small>${env.seasonDef.full}当季作物有加成</small></h2>
      <div class="seeds">${seeds}</div>
      ${renderStats()}
    </section>`;
  }

  // 季节天气横幅：做得显眼，让玩家一眼感知当前环境
  function renderEnvBanner(env) {
    const season = env.seasonDef;
    const weather = env.weather;
    // 当季作物推荐
    const inSeason = Object.keys(F.CROPS).filter((id) => F.CROPS[id].season === env.season);
    const picks = inSeason.slice(0, 3).map((id) => F.CROPS[id].icon + F.CROPS[id].name).join('、');
    // 季节进度：还剩几天换季
    const prog = F.seasonProgress();
    const nextSeason = F.SEASON_ORDER[(F.SEASON_ORDER.indexOf(env.season) + 1) % F.SEASON_ORDER.length];
    const nextDef = F.SEASONS[nextSeason];
    const leftText = prog.left === 0
      ? '明天换季'
      : prog.left + ' 天后换季';

    return `<div class="env-banner" data-season="${env.season}">
      <div class="env-main">
        <span class="env-big">${season.icon}</span>
        <div class="env-text">
          <b>${season.full}<i class="season-day">第 ${prog.day}/${prog.total} 天</i></b>
          <small>${season.tip}</small>
        </div>
        <span class="env-w">${weather.icon} ${weather.name}</span>
      </div>
      <div class="env-effects">
        ${env.yieldMul !== 1 ? `<span class="${env.yieldMul > 1 ? 'up' : 'down'}">产量 x${env.yieldMul.toFixed(2)}</span>` : ''}
        ${env.speedMul !== 1 ? `<span class="${env.speedMul > 1 ? 'up' : 'down'}">生长 x${env.speedMul.toFixed(2)}</span>` : ''}
        ${env.yieldMul === 1 && env.speedMul === 1 ? '<span class="flat">风调雨顺</span>' : ''}
        <span class="env-next">${leftText} → ${nextDef.icon}${nextDef.name}</span>
      </div>
      <div class="env-pick">当季推荐：${picks}</div>
      <div class="env-rule">当季长得快 · 反季卖得贵但长得慢</div>
    </div>`;
  }

  // 今日概览：紧凑横条，不再占大块空间
  function renderOverview() {
    const quests = F.listQuests(s);
    const questDone = quests.filter((q) => q.claimed).length;
    const achPending = F.pendingAchievements(s);
    const stealLeft = F.stealLeft(s);
    const daily = s.daily.day === new Date().toDateString() && s.daily.claimed;
    const crafting = (s.crafting || []).filter((c) => F.craftDone(s, c)).length;
    const petDone = petDoneCount();
    const ready = readyCount();
    const trash = F.trashTotal(s);

    // 只显示「有事要做」的项；没事做时显示一个简洁状态
    const items = [];
    if (ready) items.push({ icon: '🌾', text: ready + ' 块可收', act: 'farm' });
    if (petDone) items.push({ icon: '🐾', text: petDone + ' 产物待收', act: 'pets' });
    if (crafting) items.push({ icon: '🍳', text: crafting + ' 个加工完成', act: 'craft' });
    if (achPending) items.push({ icon: '🏅', text: achPending + ' 个成就可领', act: 'ach' });
    if (!daily) items.push({ icon: '📅', text: '今日可签到', act: 'daily' });
    if (trash) items.push({ icon: '♻️', text: trash + ' 份垃圾可回收', act: 'recycle' });
    if (stealLeft > 0) items.push({ icon: '🥕', text: '可偷 ' + stealLeft + ' 次', act: 'neighbor' });
    if (questDone < quests.length) items.push({ icon: '📋', text: '任务 ' + questDone + '/' + quests.length, act: 'quest' });

    if (!items.length) {
      return `<div class="ov-strip done">
        <span class="ov-icon">✓</span>
        <span class="ov-text">暂时没有待办，作物正在生长</span>
      </div>`;
    }

    const chips = items.map((it) => `<button class="ov-chip" data-act="ovGo" data-target="${it.act}">
      <span>${it.icon}</span>${it.text}
    </button>`).join('');

    return `<div class="ov-strip">${chips}</div>`;
  }

  function renderStats() {
    const st = s.stats || { harvests: 0, earned: 0, jobs: 0, adopted: 0 };
    const items = [
      { k: '收获', v: st.harvests, unit: '次' },
      { k: '累计赚', v: st.earned, unit: '金币' },
      { k: '打工', v: st.jobs, unit: '次' },
      { k: '宠物', v: st.adopted, unit: '只' },
    ];
    return `<div class="stats">${items.map((i) => `<div class="stat">
      <b>${fmt(i.v)}</b><small>${i.k}（${i.unit}）</small></div>`).join('')}</div>`;
  }

  // ---------- 土地页 ----------
  function renderLand() {
    const rows = s.plots.map((p, i) => {
      const soil = F.soilOf(p);
      const next = F.nextSoil(p.soil);
      const bonus = soil.yield > 1
        ? `<em>产量 x${soil.yield}${soil.speed > 1 ? ' · 提速 x' + soil.speed : ''}</em>`
        : '<em>无加成</em>';
      const btn = next
        ? `<button class="btn ${s.coin >= next.cost ? 'primary' : ''}" data-act="upSoil" data-i="${i}"
             ${s.coin < next.cost ? 'disabled' : ''}>升${next.name}<small>${fmt(next.cost)} 金币</small></button>`
        : '<button class="btn" disabled>已满级</button>';
      return `<div class="card land">
        <span class="soil-dot" style="background:${soil.color}"></span>
        <div class="pet-body">
          <b>第 ${i + 1} 块 · ${soil.name}</b>
          ${bonus}
          ${p.crop ? `<small>种着${F.CROPS[p.crop].name}</small>` : '<small>空着</small>'}
        </div>
        ${btn}
      </div>`;
    }).join('');

    const unlockRow = s.land < F.MAX_PLOTS
      ? `<button class="btn wide primary big" data-act="unlock" ${s.coin < F.unlockCost(s) ? 'disabled' : ''}>
           开垦第 ${s.land + 1} 块地 · ${fmt(F.unlockCost(s))} 金币</button>`
      : '<p class="hint">24 块地已经全部开垦完了</p>';

    const legend = F.SOIL_ORDER.map((k) => {
      const so = F.SOILS[k];
      return `<div class="soil-legend"><span class="soil-dot" style="background:${so.color}"></span>
        <b>${so.name}</b><small>产量 x${so.yield}${so.speed > 1 ? ' · 提速 x' + so.speed : ''}</small></div>`;
    }).join('');

    return `<section class="panel">
      <h2>土地管理 <small>${s.land} / ${F.MAX_PLOTS} 块</small></h2>
      <div class="soil-legends">${legend}</div>
      ${unlockRow}
      <h2>逐块升级</h2>
      <div class="list">${rows}</div>
      <p class="tip">土地越高级产量越高、熟得越快。红土地产量 x1.5，黑土地 x2 并提速 20%，金土地 x3 并提速 40%。</p>
    </section>`;
  }

  // ---------- 牧场页 ----------
  function renderPets() {
    const mine = s.pets.map((pet, i) => {
      const def = F.PETS[pet.id];
      const mood = Math.round(F.petMood(pet));
      const ready = F.petProductReady(pet);
      const producing = !!pet.lastCollect;
      const r = F.petReward(s, pet);
      // 心情分档：影响颜色
      const moodCls = mood >= 70 ? 'good' : mood >= 40 ? 'mid' : 'low';
      // 产出进度
      let progressPct = 0;
      let statusText = '';
      if (ready) {
        progressPct = 100;
        statusText = def.product + '已就绪';
      } else if (producing) {
        const total = def.productMs;
        const left = F.petProductEnd(pet) - Date.now();
        progressPct = Math.max(0, Math.min(100, ((total - left) / total) * 100));
        statusText = '还需 ' + fmtMs(left);
      } else {
        statusText = '待开始产出';
      }

      let action;
      if (ready) {
        action = `<button class="btn primary pet-act" data-act="collect" data-i="${i}">
          <span>收${def.product}</span><b>+${r.coin}${r.token ? ' +' + r.token + '⚡' : ''}</b>
        </button>`;
      } else if (producing) {
        action = `<button class="btn pet-act" disabled data-pet-timer="${i}">
          <span>产出中</span><b>${fmtMs(F.petProductEnd(pet) - Date.now())}</b>
        </button>`;
      } else {
        action = `<button class="btn primary pet-act" data-act="send" data-i="${i}">
          <span>开始产出</span><b>${def.product}</b>
        </button>`;
      }

      return `<div class="card pet ${ready ? 'ready' : ''}">
        <div class="pet-avatar">
          <span class="pa-animal">${def.icon}</span>
          <span class="pa-product" title="${def.product}">${def.productIcon}</span>
        </div>
        <div class="pet-main">
          <div class="pet-head">
            <b>${def.name}</b>
            <span class="mood-tag ${moodCls}">心情 ${mood}</span>
          </div>
          <div class="mood-bar ${moodCls}"><i style="width:${mood}%"></i></div>
          <div class="pet-status">
            <span class="ps-product">${def.productIcon} ${statusText}</span>
          </div>
          <div class="prod-bar"><i style="width:${progressPct}%"></i></div>
        </div>
        <div class="pet-actions">
          ${action}
          <button class="btn small feed-btn" data-act="feed" data-i="${i}" ${mood >= 95 ? 'disabled' : ''}>
            喂食 ${F.FEED_COST}
          </button>
        </div>
      </div>`;
    }).join('');

    const shop = Object.keys(F.PETS).map((id) => {
      const p = F.PETS[id];
      const owned = s.pets.some((x) => x.id === id);
      const locked = s.model < p.level;
      return `<div class="card shop ${locked ? 'locked' : ''}">
        <div class="shop-avatar">
          <span>${p.icon}</span>
          <i>${p.productIcon}</i>
        </div>
        <div class="pet-body">
          <b>${p.name}</b>
          <small>${locked ? '管家 Lv.' + p.level + ' 解锁'
            : p.product + ' · ' + fmtMs(p.productMs) + ' · 约' + p.productSell + ' 金币' + (p.token ? ' +' + p.token + '⚡' : '')}</small>
        </div>
        <button class="btn ${owned || locked ? '' : 'primary'}" data-act="adopt" data-id="${id}"
          ${owned || locked ? 'disabled' : ''}>${owned ? '已领养' : locked ? '未解锁' : p.cost + ' 金币'}</button>
      </div>`;
    }).join('');

    return `<section class="panel">
      <h2>我的牧场 <small>${s.pets.length} 只动物</small></h2>
      <div class="list">${mine || '<p class="hint">还没有动物，去下面领养一只吧</p>'}</div>
      <h2>领养</h2>
      <div class="list">${shop}</div>
      <p class="tip">动物持续产出农产品，收完自动开始下一轮。心情越好产量越高，饿了会停产。</p>
    </section>`;
  }

  // ---------- 工作页 ----------
  function renderWork() {
    const daily = s.daily.day === new Date().toDateString() && s.daily.claimed;
    const jobs = F.JOBS.map((j) => {
      const busy = !!s.job;
      const mine = s.job && s.job.id === j.id;
      const reward = Math.round(j.coin * F.jobBonus(s));
      let btn;
      if (mine) {
        const done = F.jobDone(s);
        btn = done
          ? `<button class="btn primary" data-act="claimJob">领工钱 +${F.jobReward(s)}</button>`
          : `<button class="btn" disabled data-job-timer>${fmtMs(j.ms - (Date.now() - s.job.start))}</button>`;
      } else {
        btn = `<button class="btn ${busy ? '' : 'primary'}" data-act="startJob" data-id="${j.id}" ${busy ? 'disabled' : ''}>接活</button>`;
      }
      return `<div class="card job"><span class="pet-icon">${j.icon}</span>
        <div class="pet-body"><b>${j.name}</b><small>${fmtMs(j.ms)} · ${reward} 金币</small></div>${btn}</div>`;
    }).join('');

    const price = F.tokenPrice(s);
    const packs = [1, 5, 20].map((n) => `<button class="btn ${s.coin >= price * n ? 'primary' : ''}"
      data-act="exchange" data-n="${n}" ${s.coin < price * n ? 'disabled' : ''}>${n} Token<small>${fmt(price * n)} 金币</small></button>`).join('');

    const logs = s.log.slice(0, 8).map((l) => `<li>${l.text}<time>${fmtAgo(Date.now() - l.t)}前</time></li>`).join('');

    return `<section class="panel">
      ${renderOverview()}
      <h2>工作赚钱</h2>
      <div class="list">${jobs}</div>
      <h2>金币换 Token</h2>
      <p class="hint">当前价：1 Token = ${price} 金币${price < 100 ? '（管家加成已生效）' : ''}</p>
      <div class="packs">${packs}</div>
      <h2>每日签到</h2>
      <button class="btn wide ${daily ? '' : 'primary'}" data-act="daily" ${daily ? 'disabled' : ''}>${daily ? '今天已签到' : '签到领 50 金币 + 1 Token'}</button>
      <h2>动态</h2>
      <ul class="feed">${logs || '<li class="hint">还没有动态</li>'}</ul>
    </section>`;
  }

  // ---------- 管家页 ----------
  function renderModel() {
    const cur = F.modelDef(s);
    const next = F.MODELS[s.model + 1];
    const rows = F.MODELS.slice(1).map((m, i) => {
      const lv = i + 1;
      const state = lv === s.model ? 'cur' : lv < s.model ? 'done' : '';
      return `<li class="${state}">
        <b>${m.name}${m.lore ? ' <i class="lore">' + m.lore + '</i>' : ''}</b>
        <span>售价 x${m.yield} · 提速 x${m.speed}${m.reward.coin ? ' · 奖励 ' + fmt(m.reward.coin) : ''}</span>
        <em>${i === 0 ? '初始' : m.cost + ' Token'}</em>
      </li>`;
    }).join('');

    // 当前管家的实际收益卡片
    const stats = [
      { k: '作物售价', v: 'x' + cur.yield, hint: '收获时直接体现' },
      { k: '成长提速', v: 'x' + cur.speed, hint: '熟得更快' },
      { k: '产物收益', v: 'x' + F.jobBonus(s), hint: '动物产物' },
      { k: '兑换价', v: F.tokenPrice(s), hint: '金币 / Token' },
    ].map((x) => `<div class="mstat">
      <b>${x.v}</b><span>${x.k}</span><small>${x.hint}</small></div>`).join('');

    // 功能解锁状态
    const perks = [
      { key: 'plantAll', lv: F.PERK_LEVEL.plantAll, name: '一键播种', desc: '所有空地一次种满' },
      { key: 'autoHarvest', lv: F.PERK_LEVEL.autoHarvest, name: '自动收获', desc: '成熟后自动收进金币' },
      { key: 'offlineFull', lv: F.PERK_LEVEL.offlineFull, name: '离线全额', desc: '离线收益不打折' },
    ].map((p) => {
      const on = F.hasPerk(s, p.key);
      return `<div class="perk ${on ? 'on' : ''}">
        <span class="perk-dot"></span>
        <div><b>${p.name}</b><small>${p.desc}</small></div>
        <em>${on ? '已解锁' : 'Lv.' + p.lv}</em>
      </div>`;
    }).join('');

    return `<section class="panel">
      <h2>当前管家：${cur.name} <small>Lv.${s.model}</small></h2>
      ${cur.lore ? `<p class="lore-line">「${cur.lore}」</p>` : ''}
      <div class="model-hero">
        <div class="model-orb lv${s.model}">${modelFace(s.model)}</div>
        <div class="model-stats">
          <p>土地 <b>${s.land}</b> 块</p>
          <p>产物收益 <b>x${F.jobBonus(s)}</b></p>
          <p>兑换价 <b>${F.tokenPrice(s)}</b> 金币 / Token</p>
        </div>
      </div>

      <h2>当前加成</h2>
      <div class="mstats">${stats}</div>

      ${next
        ? `<button class="btn wide primary big" data-act="upgrade" ${s.token < next.cost ? 'disabled' : ''}>
             升级到 ${next.name} · ${next.cost} Token</button>
           <p class="hint">升级后：售价 x${next.yield}、提速 x${next.speed}${next.reward.coin ? '、立刻奖励 ' + fmt(next.reward.coin) + ' 金币' : ''}${next.reward.token ? ' +' + next.reward.token + ' Token' : ''}${s.token < next.cost ? ' · 还差 ' + (next.cost - s.token) + ' Token' : ''}</p>`
        : '<p class="hint">管家已经满级了</p>'}

      <h2>功能解锁</h2>
      <div class="perks">${perks}</div>

      <h2>农场扩建 <small>永久加成</small></h2>
      <div class="list">${renderExpansions()}</div>

      <h2>升级路线</h2>
      <ol class="tree">${rows}</ol>
    </section>`;
  }

  // 管家外观随等级变化，升级有视觉反馈
  function modelFace(lv) {
    const faces = ['🌱', '🌿', '🍀', '🌾', '🌳', '🌲', '🏞️', '🤖'];
    return faces[Math.min(faces.length - 1, Math.max(0, lv - 1))];
  }

  // ---------- 更多页：二级页签分组，避免一页堆太长 ----------
  const MORE_TABS = [
    { id: 'store', name: '仓库' },
    { id: 'seed', name: '种子' },
    { id: 'quest', name: '任务' },
    { id: 'order', name: '订单' },
    { id: 'cross', name: '杂交' },
    { id: 'shop', name: '兑换' },
    { id: 'ach', name: '成就' },
    { id: 'craft', name: '加工' },
    { id: 'recycle', name: '回收' },
    { id: 'neighbor', name: '邻居' },
    { id: 'theme', name: '皮肤' },
    { id: 'codex', name: '图鉴' },
    { id: 'egg', name: '抽蛋' },
    { id: 'music', name: '音乐' },
    { id: 'save', name: '存档' },
  ];
  let moreTab = 'quest';

  function renderMore() {
    const nav = MORE_TABS.map((t) => {
      let badge = '';
      if (t.id === 'ach') { const n = F.pendingAchievements(s); if (n) badge = `<i class="mini-dot">${n}</i>`; }
      if (t.id === 'quest') { const n = F.pendingQuests(s); if (n) badge = `<i class="mini-dot">${n}</i>`; }
      if (t.id === 'craft') {
        const n = (s.crafting || []).filter((c) => F.craftDone(s, c)).length;
        if (n) badge = `<i class="mini-dot">${n}</i>`;
      }
      return `<button class="subtab ${t.id === moreTab ? 'on' : ''}" data-more="${t.id}">${t.name}${badge}</button>`;
    }).join('');

    const body = moreTab === 'quest' ? renderQuests()
      : moreTab === 'ach' ? renderAchievements()
      : moreTab === 'craft' ? renderCraft()
      : moreTab === 'theme' ? renderThemes()
      : moreTab === 'codex' ? renderCodex()
      : moreTab === 'neighbor' ? renderNeighbor()
      : moreTab === 'recycle' ? renderRecycle()
      : moreTab === 'store' ? renderStore()
      : moreTab === 'seed' ? renderSeeds()
      : moreTab === 'shop' ? renderShop()
      : moreTab === 'order' ? renderOrders()
      : moreTab === 'cross' ? renderCross()
      : moreTab === 'music' ? renderMusic()
      : moreTab === 'save' ? renderSave()
      : renderEgg();

    return `<section class="panel">
      <div class="subtabs">${nav}</div>
      ${body}
    </section>`;
  }

  // 加工坊
  function renderCraft() {
    // 仓库
    const storeItems = Object.keys(F.CROPS).filter((id) => F.storeCount(s, id) > 0);
    const storeHtml = storeItems.length
      ? storeItems.map((id) => {
          const c = F.CROPS[id];
          const n = F.storeCount(s, id);
          return `<button class="store-chip" data-act="sellStore" data-crop="${id}" title="点击卖掉 1 个">
            <span>${c.icon}</span><b>${n}</b><small>卖 ${Math.round(c.sell * F.modelYield(s))}</small>
          </button>`;
        }).join('')
      : '<p class="hint">仓库空着，去收获作物吧</p>';

    // 加工中
    const doing = (s.crafting || []).map((c) => {
      const r = F.recipeById(c.id);
      const done = F.craftDone(s, c);
      const left = F.craftLeftMs(s, c);
      const total = r.ms;
      const pct = done ? 100 : Math.round((1 - left / total) * 100);
      return `<div class="card craft ${done ? 'ready' : ''}">
        <span class="pet-icon">${r.icon}</span>
        <div class="pet-body">
          <b>${r.name}</b>
          <span class="bar"><i style="width:${pct}%"></i></span>
          <small data-craft-timer="${c.id}">${done ? '做好了' : fmtMs(left)}</small>
        </div>
        ${done
          ? `<button class="btn primary" data-act="collectCraft" data-id="${c.id}">收取</button>`
          : '<button class="btn" disabled>加工中</button>'}
      </div>`;
    }).join('');

    // 配方
    const recipes = F.RECIPES.map((r) => {
      const check = F.canCraft(s, r.id);
      const busy = (s.crafting || []).some((c) => c.id === r.id);
      const have = s.made[r.id] || 0;
      return `<div class="card recipe ${busy ? 'busy' : ''}">
        <span class="pet-icon">${r.icon}</span>
        <div class="pet-body">
          <b>${r.name}${have ? ' ×' + have : ''}</b>
          <small>${r.desc} · 成本 ${r.cost} · 卖 ${Math.round(r.sell * F.modelYield(s))}</small>
        </div>
        <div class="recipe-actions">
          <button class="btn ${check.ok ? 'primary' : ''}" data-act="startCraft" data-id="${r.id}"
            ${check.ok ? '' : 'disabled'} title="${check.ok ? '' : check.reason}">制作</button>
          ${have ? `<button class="btn small" data-act="sellMade" data-id="${r.id}">卖 1 个</button>` : ''}
        </div>
      </div>`;
    }).join('');

    return `<h2>加工坊 <small>作物变成品，卖得更贵</small></h2>
      <h3 class="sub">仓库</h3>
      <div class="store-row">${storeHtml}</div>
      ${doing ? `<h3 class="sub">加工中</h3><div class="list">${doing}</div>` : ''}
      <h3 class="sub">配方</h3>
      <div class="list">${recipes}</div>
      <p class="tip">收获时作物会自动进仓库（金币照拿）。加工需要消耗仓库原料和一点金币，成品卖价远高于原料，是后期主要赚钱方式。</p>`;
  }

  // 皮肤
  function renderThemes() {
    const cards = F.THEMES.map((t) => {
      const owned = !!s.themes[t.id];
      const active = s.theme === t.id;
      const canBuy = !owned && s.token >= t.cost;
      return `<div class="theme-card ${active ? 'active' : ''} ${owned ? 'owned' : ''}"
        style="--t-sky:${t.sky}; --t-ground:${t.ground}; --t-paper:${t.paper}; --t-accent:${t.accent}">
        <div class="theme-preview"><i></i></div>
        <div class="theme-info">
          <b>${t.name}</b>
          <small>${t.desc}</small>
        </div>
        ${active
          ? '<button class="btn" disabled>使用中</button>'
          : owned
            ? `<button class="btn primary" data-act="useTheme" data-id="${t.id}">使用</button>`
            : `<button class="btn ${canBuy ? 'primary' : ''}" data-act="buyTheme" data-id="${t.id}"
                 ${canBuy ? '' : 'disabled'}>${t.cost} Token</button>`}
      </div>`;
    }).join('');
    return `<h2>皮肤 <small>${Object.keys(s.themes).length} / ${F.THEMES.length}</small></h2>
      <div class="themes">${cards}</div>`;
  }

  // 音乐设置
  function renderMusic() {
    const st = window.FarmSound ? window.FarmSound.status() : { soundOn: true, musicOn: false, volume: .35, count: 0, current: '' };
    return `<h2>音乐 <small>自定义背景音乐</small></h2>

      <div class="music-card">
        <div class="music-row">
          <div><b>操作音效</b><small>种地、收获、升级的提示音</small></div>
          <button class="btn ${st.soundOn ? 'primary' : ''}" data-act="toggleSound">${st.soundOn ? '开' : '关'}</button>
        </div>
        <div class="music-row">
          <div><b>背景音乐</b><small>${st.count ? st.count + ' 首 · ' + (st.current || '未播放') : '还没有添加音乐'}</small></div>
          <div class="music-btns">
            <button class="btn" data-act="musicPrev" ${st.count ? '' : 'disabled'}>上一首</button>
            <button class="btn ${st.musicOn ? 'primary' : ''}" data-act="musicToggle" ${st.count ? '' : 'disabled'}>${st.musicOn ? '暂停' : '播放'}</button>
            <button class="btn" data-act="musicNext" ${st.count ? '' : 'disabled'}>下一首</button>
          </div>
        </div>
        <div class="music-row">
          <div><b>音量</b><small>${Math.round(st.volume * 100)}%</small></div>
          <input type="range" min="0" max="100" value="${Math.round(st.volume * 100)}" data-act="musicVolume" class="vol">
        </div>
      </div>

      <h3 class="sub">添加音乐</h3>
      <div class="music-add">
        <button class="btn wide primary" data-act="pickFolder">${api ? '选择音乐文件夹（会记住）' : '选择整个音乐文件夹'}</button>
        <small>${api
          ? 'Electron 版：选中文件夹后会记住路径，下次启动自动恢复播放列表'
          : '一次导入整个文件夹里的音频（浏览器版每次启动需重选）'}</small>
      </div>
      <div class="music-add">
        <button class="btn wide" data-act="pickMusic">选择单个或多个音乐文件</button>
        <small>支持 mp3 / m4a / wav / ogg，可多选</small>
      </div>
      <input type="file" id="musicInput" accept="audio/*" multiple hidden>
      <input type="file" id="musicFolder" webkitdirectory directory multiple hidden>

      ${st.count ? `<h3 class="sub">播放列表</h3>
        <ul class="playlist">${playlistHtml()}</ul>
        <button class="btn wide" data-act="clearMusic">清空列表</button>` : ''}

      <p class="tip">音乐文件只在本机读取，不会上传。QQ 音乐/网易云等平台因为版权保护无法直接接入，可以先把喜欢的歌下载到本地再导进来。</p>`;
  }

  function playlistHtml() {
    const list = musicList();
    return list.map((m, i) => `<li class="${i === (window.FarmSound ? window.FarmSound.status().index : -1) ? 'on' : ''}">
      <span>${m.name}</span>
      <button class="link-btn" data-act="playTrack" data-i="${i}">播放</button>
      <button class="link-btn del" data-act="removeTrack" data-i="${i}">移除</button>
    </li>`).join('');
  }

  // 音乐列表存在 localStorage（只存文件名和 objectURL 重建不了，所以存 base64 太大）
  // 实际做法：存用户选择的文件信息，用 IndexedDB 或每次重选
  // 这里简化：存名字列表用于展示，播放需要本次会话内选择过
  function musicList() {
    try { return JSON.parse(localStorage.getItem('desktop-farm-music') || '[]'); } catch (e) { return []; }
  }
  function saveMusicList(list) {
    localStorage.setItem('desktop-farm-music', JSON.stringify(list));
  }

  // 邻居（偷菜 / 帮忙 / 好感度）
  // 杂交页
  function renderCross() {
    const rows = F.HYBRIDS.map((h) => {
      const owned = F.hasHybrid(s, h.id);
      const locked = s.model < h.level;
      const pA = F.CROPS[h.parents[0]];
      const pB = F.CROPS[h.parents[1]];
      const haveA = F.storeCount(s, h.parents[0]);
      const haveB = F.storeCount(s, h.parents[1]);
      const can = haveA >= 1 && haveB >= 1 && !owned && !locked;

      let btn;
      if (owned) btn = '<button class="btn" disabled>已解锁</button>';
      else if (locked) btn = `<button class="btn" disabled>Lv.${h.level}</button>`;
      else if (can) btn = `<button class="btn primary" data-act="cross" data-a="${h.parents[0]}" data-b="${h.parents[1]}">杂交</button>`;
      else btn = '<button class="btn" disabled>缺原料</button>';

      return `<div class="card hybrid ${owned ? 'owned' : ''} ${locked ? 'locked' : ''}">
        <div class="hybrid-result">
          <span class="hy-icon">${h.icon}</span>
        </div>
        <div class="pet-body">
          <b>${h.name}${owned ? ' ✓' : ''}</b>
          <div class="hy-parents">
            <span class="${haveA ? '' : 'lack'}">${pA.icon}${pA.name}×${haveA}</span>
            <i>+</i>
            <span class="${haveB ? '' : 'lack'}">${pB.icon}${pB.name}×${haveB}</span>
          </div>
          <small>卖 ${h.sell} 金币 · ${fmtMs(h.growMs)}</small>
        </div>
        ${btn}
      </div>`;
    }).join('');

    // 季节活动
    const ev = F.currentEvent(s);
    let evHtml = '';
    if (ev) {
      const pct = Math.round((ev.progress / ev.goal) * 100);
      let evBtn;
      if (ev.claimed) evBtn = '<button class="btn wide" disabled>已领取</button>';
      else if (ev.done) evBtn = `<button class="btn primary wide" data-act="claimEvent">领取奖励</button>`;
      else evBtn = `<button class="btn wide" disabled>${ev.progress}/${ev.goal}</button>`;
      evHtml = `<div class="card season-event ${ev.done && !ev.claimed ? 'ready' : ''}">
        <span class="pet-icon">${ev.icon}</span>
        <div class="pet-body">
          <b>${ev.name}</b>
          <span class="bar"><i style="width:${pct}%"></i></span>
          <small>${ev.desc}</small>
          <span class="ev-reward">奖励 ${fmt(ev.reward.coin)} 金币 + ${ev.reward.token} Token</span>
        </div>
      </div>
      <div class="ev-action">${evBtn}</div>`;
    }

    return `<h2>作物杂交 <small>两种作物合成新品种</small></h2>
      <p class="hint">仓库里各留 1 个亲本作物，就能杂交出新品种。杂交品种收益远高于普通作物。</p>
      <div class="list">${rows}</div>

      <h2>季节活动 <small>限时</small></h2>
      ${evHtml}`;
  }

  // 订单页
  function renderOrders() {
    const orders = F.rollOrders(s);
    const list = orders.list.map((o) => {
      const crop = F.CROPS[o.crop];
      const have = F.storeCount(s, o.crop);
      const enough = have >= o.qty;
      let btn;
      if (o.done) btn = '<button class="btn" disabled>已完成</button>';
      else if (enough) btn = `<button class="btn primary" data-act="deliverOrder" data-id="${o.id}">交付</button>`;
      else btn = `<button class="btn" disabled>缺 ${o.qty - have}</button>`;

      return `<div class="card order ${o.done ? 'done' : ''} ${enough && !o.done ? 'ready' : ''}">
        <span class="order-icon">${o.icon}</span>
        <div class="pet-body">
          <b>${o.name}</b>
          <small>${crop.icon} ${crop.name} × ${o.qty} · 仓库有 ${have}</small>
          <span class="order-reward">+${fmt(o.reward)} 金币${o.token ? ' +' + o.token + ' Token' : ''}</span>
        </div>
        ${btn}
      </div>`;
    }).join('');

    const doneCount = orders.list.filter((o) => o.done).length;

    // 天气预报
    const fc = F.forecast(3);
    const fcHtml = fc.map((f) => `<div class="fc-item">
      <span class="fc-label">${f.label}</span>
      <span class="fc-icon">${f.weather.icon}</span>
      <span class="fc-name">${f.weather.name}</span>
      <small>${f.weather.desc}</small>
    </div>`).join('');

    // 品质统计
    const qs = s.stats.qualities || { normal: 0, fine: 0, great: 0, perfect: 0 };
    const qTotal = Object.values(qs).reduce((a, b) => a + b, 0) || 1;
    const qHtml = F.QUALITY_ORDER.map((k) => {
      const q = F.QUALITIES[k];
      const n = qs[k] || 0;
      const pct = ((n / qTotal) * 100).toFixed(1);
      return `<div class="q-row">
        <span class="q-name" style="color:${q.color}">${q.icon || '·'} ${q.name}</span>
        <span class="q-bar"><i style="width:${pct}%;background:${q.color}"></i></span>
        <span class="q-pct">${pct}%</span>
      </div>`;
    }).join('');

    return `<h2>今日订单 <small>${doneCount}/${orders.list.length} 完成</small></h2>
      <p class="hint">仓库里的作物可以交付订单，比直接卖更划算。</p>
      <div class="list">${list}</div>

      <h2>品质统计 <small>共收获 ${qTotal} 次</small></h2>
      <div class="quality-box">${qHtml}</div>
      <p class="hint">肥力越高，出好品质的概率越大。精品和极品能卖 1.8-2.6 倍价。</p>

      <h2>天气预报</h2>
      <div class="forecast">${fcHtml}</div>`;
  }

  // 仓库页
  function renderStore() {
    const cap = F.storeCapacity(s);
    const used = F.storeUsed(s);
    const pct = Math.min(100, Math.round((used / cap) * 100));
    const full = used >= cap;
    const upCost = F.storeUpgradeCost(s);
    const list = F.storeList(s);

    const rows = list.map((row) => {
      const c = F.CROPS[row.crop] || { icon: '❔', name: row.crop };
      const qTags = row.items.map((it) => {
        const q = F.QUALITIES[it.quality];
        return `<span class="q-pill" style="--qc:${q.color}">${q.icon || '·'}${it.n}</span>`;
      }).join('');
      return `<div class="card store-row">
        <span class="pet-icon">${c.icon}</span>
        <div class="pet-body">
          <b>${c.name} × ${row.total}</b>
          <div class="q-pills">${qTags}</div>
          <small>约 ${fmt(row.value)} 金币</small>
        </div>
        <div class="store-acts">
          <button class="btn small primary" data-act="sellStore" data-crop="${row.crop}" data-n="1">卖1</button>
          <button class="btn small" data-act="sellStore" data-crop="${row.crop}" data-n="0">全卖</button>
        </div>
      </div>`;
    }).join('');

    return `<h2>仓库 <small>${used} / ${cap} 格</small></h2>
      <div class="store-bar ${full ? 'full' : ''}">
        <div class="sb-fill" style="width:${pct}%"></div>
        <span class="sb-text">${used} / ${cap}</span>
      </div>
      ${full ? '<p class="warn-line">仓库已满！收获的作物会自动卖出</p>' : ''}

      <div class="store-tools">
        ${list.length ? '<button class="btn primary" data-act="sellAllStore">全部卖出</button>' : ''}
        ${upCost !== null
          ? `<button class="btn" data-act="upgradeStore" ${s.coin >= upCost ? '' : 'disabled'}>扩容 +${F.STORE_CAP_STEP} 格（${fmt(upCost)}）</button>`
          : '<button class="btn" disabled>仓库已满级</button>'}
      </div>

      ${list.length
        ? `<div class="list">${rows}</div>`
        : '<p class="hint">仓库是空的，去收获作物吧</p>'}

      <p class="tip">收获的作物先进仓库，可以手动卖出、提种、加工或兑换。仓库满了会自动卖出溢出的部分。</p>`;
  }

  // 种子页
  function renderSeeds() {
    const seeds = s.seeds || {};
    const keys = Object.keys(seeds).filter((k) => seeds[k].n > 0 || seeds[k].gene > 0);

    const rows = keys.map((k) => {
      const cell = seeds[k];
      const c = F.CROPS[cell.crop] || { icon: '❔', name: cell.crop };
      const q = F.QUALITIES[cell.quality];
      const gene = cell.gene || 0;
      return `<div class="card seed-row">
        <span class="pet-icon">${c.icon}</span>
        <div class="pet-body">
          <b>${c.name}种子 <span class="q-pill" style="--qc:${q.color}">${q.icon || '·'}${q.name}</span></b>
          <div class="gene-row">
            <span>基因 ${gene}/${F.GENE_MAX}</span>
            <span class="gene-bar"><i style="width:${(gene / F.GENE_MAX) * 100}%"></i></span>
            <span class="gene-bonus">+${Math.round(gene * 8)}%</span>
          </div>
          <small>数量 ${cell.n}</small>
        </div>
        <div class="store-acts">
          ${cell.n > 0 ? `<button class="btn small primary" data-act="useSeed" data-crop="${cell.crop}" data-q="${cell.quality}">播种</button>` : ''}
          ${cell.n >= 2 && gene < F.GENE_MAX ? `<button class="btn small" data-act="upGene" data-crop="${cell.crop}" data-q="${cell.quality}">提纯</button>` : ''}
        </div>
      </div>`;
    }).join('');

    // 可提种的作物（仓库里有 ≥3 个的）
    const extractable = F.storeList(s).map((row) => {
      const c = F.CROPS[row.crop] || { icon: '❔', name: row.crop };
      const items = row.items.filter((it) => it.n >= F.SEED_EXTRACT_COST);
      if (!items.length) return '';
      const btns = items.map((it) => {
        const q = F.QUALITIES[it.quality];
        return `<button class="btn small" data-act="extractSeed" data-crop="${row.crop}" data-q="${it.quality}">
          提${q.name}种（${F.SEED_EXTRACT_COST}个）
        </button>`;
      }).join('');
      return `<div class="card extract-row">
        <span class="pet-icon">${c.icon}</span>
        <div class="pet-body"><b>${c.name}</b><small>仓库有 ${row.total} 个</small></div>
        <div class="extract-btns">${btns}</div>
      </div>`;
    }).filter(Boolean).join('');

    return `<h2>种子库 <small>${F.seedTotal(s)} 颗</small></h2>
      ${rows ? `<div class="list">${rows}</div>` : '<p class="hint">还没有种子，去下面提种</p>'}

      <h2>提取种子 <small>3 个作物换 1 颗种子</small></h2>
      ${extractable ? `<div class="list">${extractable}</div>` : '<p class="hint">仓库里的作物每 3 个可以提取 1 颗同品质种子</p>'}

      <p class="tip">种子带品质和基因。品质越高，种出来更容易出好品质；基因每级让产量 +8%，最高 ${F.GENE_MAX} 级。用种子种植不花金币。</p>`;
  }

  // 兑换商店（每日刷新）
  function renderShop() {
    const shop = F.rollShop(s);
    const rarityName = { common: '普通', rare: '稀有', epic: '史诗' };

    const rows = shop.list.map((item) => {
      const chk = F.canExchange(s, item.uid);
      const needs = Object.keys(item.need).map((crop) => {
        const c = F.CROPS[crop] || { icon: '❔', name: crop };
        const have = F.storeCount(s, crop);
        const need = item.need[crop];
        return `<span class="${have >= need ? '' : 'lack'}">${c.icon}${c.name} ${have}/${need}</span>`;
      }).join(' ');

      let btn;
      if (item.bought) btn = '<button class="btn" disabled>已买</button>';
      else if (chk.ok) btn = `<button class="btn primary" data-act="exchange" data-id="${item.uid}">兑换</button>`;
      else btn = '<button class="btn" disabled>不足</button>';

      return `<div class="card shop-item rarity-${item.rarity} ${chk.ok ? 'ready' : ''} ${item.bought ? 'bought' : ''}">
        <span class="pet-icon">${item.icon}</span>
        <div class="pet-body">
          <b>${item.name}<i class="rarity-tag ${item.rarity}">${rarityName[item.rarity]}</i></b>
          <small>${item.desc}</small>
          <div class="need-row">${needs}</div>
        </div>
        ${btn}
      </div>`;
    }).join('');

    // 隐藏内容
    const secrets = F.secretStatus(s);
    const secretRows = secrets.map((x) => `<div class="card secret ${x.found ? 'found' : ''}">
      <span class="pet-icon">${x.found ? x.icon : '❔'}</span>
      <div class="pet-body">
        <b>${x.found ? x.name : '???'}</b>
        <small>${x.found ? '已发现' : x.hint}</small>
      </div>
      <span class="secret-kind">${x.kind === 'crop' ? '作物' : x.kind === 'pet' ? '动物' : '建筑'}</span>
    </div>`).join('');

    return `<h2>兑换商店 <small>每天 0 点刷新 · ${shop.list.filter((x) => x.bought).length}/${shop.list.length} 已买</small></h2>
      <p class="hint">每天随机上架 4 件商品，每件限买一次。明天会换成别的。</p>
      <div class="list">${rows}</div>

      <h2>隐藏内容 <small>${secrets.filter((x) => x.found).length}/${secrets.length} 已发现</small></h2>
      <div class="list">${secretRows}</div>`;
  }

  // 随机事件弹窗
  function renderEvent() {
    const box = $('#event');
    if (!box) return;
    const pending = pendingEvent();
    if (!pending) {
      box.classList.remove('show');
      return;
    }
    const choices = pending.choices.map((c, i) => {
      const afford = !c.cost || s.coin >= c.cost;
      return `<button class="btn ${afford ? 'primary' : ''} wide" data-act="eventChoice" data-i="${i}" ${afford ? '' : 'disabled'}>
        ${c.text}${c.cost && !afford ? '（金币不够）' : ''}
      </button>`;
    }).join('');

    box.innerHTML = `
      <div class="ev-head">
        <span class="ev-icon">${pending.icon}</span>
        <div>
          <h3>${pending.name}</h3>
          <small>${pending.good ? '好事' : '不太妙'}</small>
        </div>
      </div>
      <p class="ev-desc">${pending.desc}</p>
      <div class="ev-choices">${choices}</div>`;
    box.classList.add('show');
  }

  // 当前未处理的事件
  function pendingEvent() {
    if (!s.eventLog || !s.eventLog.event) return null;
    if (s.eventLog.event.resolved) return null;
    return F.RANDOM_EVENTS.find((e) => e.id === s.eventLog.event.id) || null;
  }

  // 节日横幅（显示在农场页顶部）
  function renderFestivalBanner() {
    const f = F.todayFestival();
    if (!f) return '';
    const claimed = s.festivalClaimed === F.daysSinceEpoch();
    return `<div class="festival-banner">
      <span class="fb-icon">${f.icon}</span>
      <div class="fb-text">
        <b>${f.name}</b>
        <small>${f.desc}</small>
      </div>
      ${claimed
        ? '<span class="fb-done">已领取</span>'
        : `<button class="btn small primary" data-act="claimFestival">领 ${fmt(f.reward.coin)} 金币</button>`}
    </div>`;
  }

  // 垃圾回收站
  function renderRecycle() {
    const total = F.trashTotal(s);
    const trashTypes = Object.keys(F.TRASH_TYPES);

    const items = trashTypes.map((type) => {
      const def = F.TRASH_TYPES[type];
      const n = (s.trash && s.trash[type]) || 0;
      return `<div class="card trash ${n ? '' : 'empty'}">
        <span class="pet-icon">${def.icon}</span>
        <div class="pet-body">
          <b>${def.name}${n ? ' ×' + n : ''}</b>
          <small>堆肥 +${def.compost} · ${Math.round(def.tokenChance * 100)}% 出 Token</small>
        </div>
        <button class="btn ${n ? 'primary' : ''}" data-act="recycleOne" data-type="${type}" ${n ? '' : 'disabled'}>回收</button>
      </div>`;
    }).join('');

    const fertCount = s.fertilizer || 0;
    // 肥料两个用途：加速生长 / 恢复肥力
    const fertTargets = s.plots.map((p, i) => ({ p, i }))
      .filter((x) => x.p.crop && !F.cropReady(x.p, s));

    const fertUse = fertTargets.slice(0, 4).map((x) => {
      const def = F.CROPS[x.p.crop];
      return `<button class="btn small" data-act="useFert" data-i="${x.i}" ${fertCount ? '' : 'disabled'}>
        ${def.icon} 第${x.i + 1}块 ${fmtMs(F.cropReadyAt(x.p, s) - Date.now())}
      </button>`;
    }).join('');

    // 肥力偏低的地块可以补肥力（不影响生长，但下次收获产量更高）
    const lowFertPlots = s.plots.map((p, i) => ({ p, i }))
      .filter((x) => {
        const f = typeof x.p.fertility === 'number' ? x.p.fertility : F.FERTILITY_MAX;
        return f < F.FERTILITY_MAX * 0.7;
      });
    const fertRestore = lowFertPlots.slice(0, 4).map((x) => {
      const f = Math.round(x.p.fertility);
      return `<button class="btn small" data-act="restoreFert" data-i="${x.i}" ${fertCount ? '' : 'disabled'}>
        第${x.i + 1}块 肥力${f}%
      </button>`;
    }).join('');

    return `<h2>回收站 <small>垃圾变肥料</small></h2>

      <div class="recycle-summary">
        <div class="rs-item"><b>${total}</b><small>待回收</small></div>
        <div class="rs-item"><b>${s.compost || 0}</b><small>堆肥点</small></div>
        <div class="rs-item"><b>${fertCount}</b><small>肥料</small></div>
      </div>

      <div class="recycle-hint">
        <span>每 3 点堆肥换 1 份肥料，肥料能让作物剩余时间缩短一半</span>
      </div>

      ${total > 0 ? `<button class="btn wide primary" data-act="recycleAll">一键回收全部（${total} 份）</button>` : ''}

      <h3 class="sub">垃圾种类</h3>
      <div class="list">${items}</div>

      <h3 class="sub">加速生长 <small>${fertCount} 份可用</small></h3>
      ${fertTargets.length
        ? `<div class="fert-list">${fertUse}</div>`
        : `<p class="hint">${fertCount ? '没有正在生长的作物' : '还没有肥料，回收垃圾可以获得'}</p>`}

      <h3 class="sub">恢复肥力 <small>肥力低于 70% 的地块</small></h3>
      ${lowFertPlots.length
        ? `<div class="fert-list">${fertRestore}</div>`
        : '<p class="hint">所有地块肥力都很充足</p>'}

      <p class="tip">垃圾来源：每天自然长出杂草、抽到普通蛋、加工副产物。肥料有两个用途：加速生长，或恢复肥力（肥力影响产量和品质概率）。</p>`;
  }

  function renderNeighbor() {
    const left = F.stealLeft(s);
    const cards = F.NEIGHBORS.map((n) => {
      const farm = F.neighborFarm(s, n.id);
      const lv = F.friendLevel(s, n.id);
      const pts = s.friend[idFix(n.id)] || 0;
      const nextStep = F.FRIEND_STEPS[lv + 1];
      const readyN = farm.plots.filter((p, i) => F.neighborPlotReady(s, n.id, i)).length;

      const plots = farm.plots.map((p, i) => {
        const def = F.CROPS[p.crop];
        const isReady = F.neighborPlotReady(s, n.id, i);
        const growMs = def.growMs;
        const prog = Math.min(1, (Date.now() - p.plantedAt) / growMs);
        return `<button class="nplot ${isReady ? 'ready' : ''}" data-act="steal" data-id="${n.id}" data-i="${i}"
          title="${def.name}${isReady ? ' · 可以偷' : ' · 还没熟'}" ${isReady ? '' : 'disabled'}>
          <span style="font-size:${13 + prog * 8}px">${def.icon}</span>
          ${isReady ? '<i class="steal-mark">偷</i>' : `<i class="nprog" style="width:${prog * 100}%"></i>`}
        </button>`;
      }).join('');

      const giftReady = lv > 0 && (!s.friendGift || (s.friendGift[n.id] || 0) < lv);

      return `<div class="card neighbor">
        <div class="nhead">
          <span class="navatar">${n.avatar}</span>
          <div class="ninfo">
            <b>${n.name}</b>
            <small>${n.desc} · 好感 Lv.${lv}${pts ? '（' + pts + '）' : ''}</small>
            <div class="nfriend"><i style="width:${nextStep ? Math.min(100, (pts / nextStep) * 100) : 100}%"></i></div>
          </div>
          <div class="nbtns">
            <button class="btn small" data-act="help" data-id="${n.id}">帮忙 +${Math.round(F.HELP_COIN * F.modelYield(s))}</button>
            ${giftReady ? `<button class="btn small primary" data-act="gift" data-id="${n.id}">领礼物</button>` : ''}
          </div>
        </div>
        <div class="nplots">${plots}</div>
      </div>`;
    }).join('');

    return `<h2>邻居 <small>今日可偷 ${left} / ${F.STEAL_PER_DAY}</small></h2>
      <p class="hint">邻居的农场每天自己长作物。偷菜能拿 60% 收益但会降好感，帮忙浇水能涨好感、还能领礼物。</p>
      <div class="list">${cards}</div>
      <p class="tip">好感度越高，邻居送的礼物越丰厚（每级 +200 金币 +1 Token）。偷菜每天限 ${F.STEAL_PER_DAY} 次，明天重置。</p>`;
  }

  // 防御性取值：s.friend 可能没有这个 key
  function idFix(id) { return id; }

  // 存档管理
  function renderSave() {
    const sum = F.saveSummary(s);
    const when = sum.lastSeen ? new Date(sum.lastSeen).toLocaleString('zh-CN') : '未知';
    return `<h2>存档 <small>备份与恢复</small></h2>

      <div class="save-summary">
        <div class="save-row"><span>金币</span><b>${fmt(sum.coin)}</b></div>
        <div class="save-row"><span>Token</span><b>${fmt(sum.token)}</b></div>
        <div class="save-row"><span>管家等级</span><b>Lv.${sum.model}</b></div>
        <div class="save-row"><span>土地</span><b>${sum.land} 块</b></div>
        <div class="save-row"><span>累计收获</span><b>${fmt(sum.harvests)} 次</b></div>
        <div class="save-row"><span>累计赚取</span><b>${fmt(sum.earned)} 金币</b></div>
        <div class="save-row"><span>最后保存</span><b>${when}</b></div>
      </div>

      <div class="save-tabs">
        <button class="save-tab ${saveTab === 'export' ? 'on' : ''}" data-act="saveTab" data-savetab="export">备份</button>
        <button class="save-tab ${saveTab === 'import' ? 'on' : ''}" data-act="saveTab" data-savetab="import">恢复</button>
      </div>

      ${saveTab === 'export' ? `
        <div class="save-actions">
          <button class="btn wide primary" data-act="exportSave">生成存档码</button>
          <small>生成一段文字，复制保存好。换设备或清缓存后用它恢复。</small>
        </div>
        ${saveCode ? `<div class="save-code-box">
          <textarea id="saveCode" readonly>${saveCode}</textarea>
          <button class="btn wide" data-act="copySave">复制到剪贴板</button>
        </div>` : ''}
      ` : `
        <div class="save-actions">
          <textarea id="importBox" class="import-box" placeholder="把存档码粘贴到这里…"></textarea>
          <button class="btn wide primary" data-act="importSave">读取并恢复</button>
          <small>恢复会覆盖当前进度，请谨慎操作。</small>
        </div>
      `}

      <p class="tip">存档保存在浏览器本地（localStorage）。清理浏览器数据会导致存档丢失，建议定期导出备份。</p>`;
  }

  // 图鉴（带奖励）
  function renderCodex() {
    const prog = F.codexProgress(s);
    const rewardRows = ['crop', 'pet', 'egg', 'recipe', 'all'].map((key) => {
      const def = F.CODEX_REWARDS[key];
      const ready = F.codexRewardReady(s, key);
      const claimed = s.codexReward && s.codexReward[key];
      const label = key === 'all' ? '全部集齐' : def.name;
      const p = key === 'all' ? prog.all : prog[key];
      let btn;
      if (claimed) btn = '<button class="btn" disabled>已领取</button>';
      else if (ready) btn = `<button class="btn primary" data-act="claimCodex" data-key="${key}">领取</button>`;
      else btn = `<button class="btn" disabled>${p.got}/${p.total}</button>`;
      return `<div class="card codex-reward ${ready && !claimed ? 'ready' : ''}">
        <span class="pet-icon">${key === 'all' ? '🏆' : { crop: '🌾', pet: '🐾', egg: '🥚', recipe: '🍯' }[key]}</span>
        <div class="pet-body">
          <b>${label}</b>
          <small>${def.coin} 金币 + ${def.token} Token</small>
        </div>
        ${btn}
      </div>`;
    }).join('');

    const groups = [
      { key: 'crop', name: '作物', items: Object.keys(F.CROPS).map((id) => ({ id: id, icon: F.CROPS[id].icon, name: F.CROPS[id].name })) },
      { key: 'pet', name: '宠物', items: Object.keys(F.PETS).map((id) => ({ id: id, icon: F.PETS[id].icon, name: F.PETS[id].name })) },
      { key: 'egg', name: '蛋', items: F.EGG_POOL.map((e) => ({ id: e.key, icon: '🥚', name: e.name, color: e.color })) },
      { key: 'recipe', name: '成品', items: F.RECIPES.map((r) => ({ id: r.id, icon: r.icon, name: r.name })) },
    ].map((g) => {
      const got = prog[g.key].got;
      const total = prog[g.key].total;
      const cells = g.items.map((it) => {
        const has = !!(s.codex[g.key] && s.codex[g.key][it.id]);
        return `<div class="codex-cell ${has ? 'got' : ''}" title="${it.name}${has ? ' · 已收集' : ' · 未收集'}">
          <span>${has ? it.icon : '❔'}</span>
          <small>${has ? it.name : '???'}</small>
        </div>`;
      }).join('');
      return `<div class="codex-group">
        <div class="codex-head"><b>${g.name}</b><small>${got} / ${total}</small></div>
        <div class="codex-grid">${cells}</div>
      </div>`;
    }).join('');

    return `<h2>图鉴 <small>${prog.all.got} / ${prog.all.total}</small></h2>
      <h3 class="sub">收集奖励</h3>
      <div class="list">${rewardRows}</div>
      <h3 class="sub">收集进度</h3>
      ${groups}`;
  }

  // 抽蛋
  function renderEgg() {
    const log = (s.eggLog || []).slice(0, 6).map((e) => `<li style="border-left:3px solid ${e.color}">
      <b>${e.name}</b><span>+${e.coin}${e.token ? ' +' + e.token + '币' : ''}</span></li>`).join('');
    const can = s.coin >= F.EGG_COST;
    return `<h2>神秘蛋 <small>试试手气</small></h2>
      <div class="egg-box">
        <div class="egg-visual">🥚</div>
        <div class="egg-info">
          <b>每次 ${F.EGG_COST} 金币</b>
          <small>普通蛋 / 好蛋 / 稀有蛋 / 传说蛋 / 神话蛋</small>
        </div>
        <button class="btn ${can ? 'primary' : ''} big" data-act="drawEgg" ${can ? '' : 'disabled'}>抽一次</button>
      </div>
      ${log ? `<ul class="egg-log">${log}</ul>` : '<p class="hint">还没抽过，试试运气？</p>'}
      <p class="tip">抽蛋长期期望略低于成本，图的是开盲盒的刺激，不是稳定赚钱的路子。</p>`;
  }

  // 每日任务
  function renderQuests() {
    const quests = F.listQuests(s);
    const ch = F.challengeState(s);

    const rows = quests.map((q) => {
      const pct = Math.round((q.progress / q.n) * 100);
      let btn;
      if (q.claimed) btn = '<button class="btn" disabled>已领</button>';
      else if (q.done) btn = `<button class="btn primary" data-act="claimQuest" data-id="${q.id}">领取</button>`;
      else btn = `<button class="btn" disabled>${q.progress}/${q.n}</button>`;
      return `<div class="card quest ${q.done && !q.claimed ? 'ready' : ''}">
        <span class="pet-icon">${q.icon}</span>
        <div class="pet-body">
          <b>${q.name}</b>
          <span class="bar"><i style="width:${pct}%"></i></span>
          <small>奖励 ${q.coin} 金币${q.token ? ' + ' + q.token + ' Token' : ''}</small>
        </div>
        ${btn}
      </div>`;
    }).join('');

    // 每日挑战：比日常任务更硬，奖励 Token
    const chPct = Math.round((ch.progress / ch.goal) * 100);
    let chBtn;
    if (ch.claimed) chBtn = '<button class="btn" disabled>已完成</button>';
    else if (ch.done) chBtn = `<button class="btn primary" data-act="claimChallenge">领取 ${ch.token} Token</button>`;
    else chBtn = `<button class="btn" disabled>${ch.progress}/${ch.goal}</button>`;

    return `<h2>每日任务 <small>每天 0 点刷新</small></h2>
      <div class="list">${rows}</div>

      <h2>每日挑战 <small>完成得 Token</small></h2>
      <div class="card challenge ${ch.done && !ch.claimed ? 'ready' : ''}">
        <span class="pet-icon">🎯</span>
        <div class="pet-body">
          <b>${ch.name}</b>
          <span class="bar"><i style="width:${chPct}%"></i></span>
          <small>${ch.desc} · 奖励 ${ch.token} Token</small>
        </div>
        ${chBtn}
      </div>`;
  }

  // 成就
  function renderAchievements() {
    const list = F.listAchievements(s);
    const doneCount = list.filter((a) => a.claimed).length;
    const rows = list.map((a) => {
      const pct = Math.round((a.progress / a.goal) * 100);
      let btn;
      if (a.claimed) btn = '<button class="btn" disabled>已达成</button>';
      else if (a.done) btn = `<button class="btn primary" data-act="claimAch" data-id="${a.id}">领取</button>`;
      else btn = `<button class="btn" disabled>${a.progress}/${a.goal}</button>`;
      return `<div class="card ach ${a.claimed ? 'done' : a.done ? 'ready' : ''}">
        <span class="pet-icon">${a.icon}</span>
        <div class="pet-body">
          <b>${a.name}</b>
          <span class="bar"><i style="width:${pct}%"></i></span>
          <small>${a.desc} · ${a.coin} 金币${a.token ? ' + ' + a.token + ' Token' : ''}</small>
        </div>
        ${btn}
      </div>`;
    }).join('');
    return `<h2>成就 <small>${doneCount} / ${list.length}</small></h2>
      <div class="list">${rows}</div>`;
  }

  // 农场扩建列表
  function renderExpansions() {
    return F.EXPANSIONS.map((e) => {
      const owned = F.hasExpansion(s, e.id);
      const locked = s.model < e.level;
      const canAfford = s.coin >= e.cost;
      let btn;
      if (owned) btn = '<button class="btn" disabled>已建成</button>';
      else if (locked) btn = `<button class="btn" disabled>Lv.${e.level}</button>`;
      else btn = `<button class="btn ${canAfford ? 'primary' : ''}" data-act="buyExp" data-id="${e.id}"
        ${canAfford ? '' : 'disabled'}>${fmt(e.cost)}</button>`;
      return `<div class="card expansion ${owned ? 'owned' : ''} ${locked ? 'locked' : ''}">
        <span class="pet-icon">${e.icon}</span>
        <div class="pet-body">
          <b>${e.name}</b>
          <small>${e.desc}</small>
        </div>
        ${btn}
      </div>`;
    }).join('');
  }

  function renderTabs() {
    const pendingAch = F.pendingAchievements(s);
    const pendingQ = F.pendingQuests(s);
    $('#tabs').innerHTML = tabs.map((t) => {
      const dot = (t === 'farm' && readyCount()) || (t === 'pets' && petDoneCount())
        || (t === 'work' && jobReady()) || (t === 'more' && (pendingAch + pendingQ));
      const label = { farm: '农场', land: '土地', pets: '牧场', work: '工作', model: '管家', more: '更多' }[t];
      const icon = { farm: '🌱', land: '🟫', pets: '🐾', work: '💼', model: '🤖', more: '🎁' }[t];
      return `<button class="tab ${t === tab ? 'on' : ''}" data-tab="${t}">
        <span>${icon}</span>${label}
        ${dot ? '<i class="dot"></i>' : ''}
      </button>`;
    }).join('');
  }

  // 应用皮肤：把主题色映射到新的设计变量上
  function applyTheme() {
    const t = F.themeById(s.theme) || F.themeById('classic');
    const root = document.documentElement;
    root.style.setProperty('--sky', t.sky);
    root.style.setProperty('--sky-deep', shade(t.sky, -8));
    root.style.setProperty('--green', t.accent);
    root.style.setProperty('--green-deep', shade(t.accent, -14));
    root.style.setProperty('--cream', t.paper);
    root.style.setProperty('--surface', t.paper);
    root.style.setProperty('--ink', t.ink);
    document.body.dataset.theme = t.id;

    // ---- 季节主题：整体配色随季节明显变化 ----
    const season = F.currentSeason();
    const SEASON_THEME = {
      spring: {
        tint: 'rgba(255, 214, 228, .55)',   // 樱粉
        bg1: '#FDF0F4', bg2: '#F6FAEF',
        soil1: '#8A5E3C', soil2: '#6B4428',
        glow: 'rgba(248, 180, 200, .35)',
        deco: '🌸',
      },
      summer: {
        tint: 'rgba(255, 236, 160, .50)',   // 暖黄
        bg1: '#FFF8E4', bg2: '#F2FAE8',
        soil1: '#7C5437', soil2: '#5F3E28',
        glow: 'rgba(255, 210, 90, .40)',
        deco: '☀️',
      },
      autumn: {
        tint: 'rgba(255, 196, 130, .55)',   // 橙褐
        bg1: '#FFF0DE', bg2: '#F8F2E4',
        soil1: '#6E4326', soil2: '#4E2E1A',
        glow: 'rgba(240, 150, 60, .40)',
        deco: '🍂',
      },
      winter: {
        tint: 'rgba(200, 228, 245, .62)',   // 冷蓝
        bg1: '#EAF4FA', bg2: '#F2F7FB',
        soil1: '#7A6350', soil2: '#5C4736',  // 冻土：偏冷的褐，仍有土壤感
        glow: 'rgba(150, 200, 235, .45)',
        deco: '❄️',
      },
    }[season] || null;

    if (SEASON_THEME) {
      root.style.setProperty('--season-tint', SEASON_THEME.tint);
      root.style.setProperty('--season-bg1', SEASON_THEME.bg1);
      root.style.setProperty('--season-bg2', SEASON_THEME.bg2);
      root.style.setProperty('--soil-1', SEASON_THEME.soil1);
      root.style.setProperty('--soil-2', SEASON_THEME.soil2);
      root.style.setProperty('--season-glow', SEASON_THEME.glow);
      root.style.setProperty('--season-deco', JSON.stringify(SEASON_THEME.deco));
    }
    document.body.dataset.season = season;
  }

  // 把 #rrggbb 变亮/变暗，用来从一个主色派生整套色阶
  function shade(hex, amt) {
    const h = String(hex).replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const num = parseInt(full, 16);
    let r = (num >> 16) + amt;
    let g = ((num >> 8) & 0xff) + amt;
    let b = (num & 0xff) + amt;
    r = Math.max(0, Math.min(255, r));
    g = Math.max(0, Math.min(255, g));
    b = Math.max(0, Math.min(255, b));
    return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
  }

  function render() {
    applyTheme();
    if (mode === 'mini') { renderMini(); return; }
    renderTop();
    renderTabs();    if (mode === 'compact') {
      $('#view').innerHTML = renderCompact();
      $('#view').classList.add('compact');
    } else {
      $('#view').classList.remove('compact');
      $('#view').innerHTML = tab === 'farm' ? renderFarm()
        : tab === 'land' ? renderLand()
        : tab === 'pets' ? renderPets()
        : tab === 'work' ? renderWork()
        : tab === 'model' ? renderModel()
        : renderMore();
    }
    document.body.classList.toggle('has-pending', pendingTotal() > 0);
    renderOffline();
    renderEvent();
    if (mode === 'compact') fitCompactHeight();
  }

  // ---------- 离线收益面板 ----------
  function renderOffline() {
    const o = s.offline;
    if (!o || !o.items || !o.items.length) {
      $('#welcome').classList.remove('show');
      return;
    }
    // 所有条目都带金额，统一显示；作物类会标注「已入仓」
    const rows = o.items.map((it) => {
      const isCrop = it.type === 'crop';
      return `<li class="${isCrop ? 'crop-row' : ''}">
        <span>${it.icon} ${it.text}${isCrop ? '<i class="warehouse-tag">已入仓</i>' : ''}</span>
        <b>+${it.coin}${it.token ? ' +' + it.token + ' Token' : ''}</b>
      </li>`;
    }).join('');

    const rateText = o.rate < 1
      ? `宠物/工作按 ${Math.round(o.rate * 100)}% 结算，作物全额 · 管家 8 级可全额`
      : '离线收益全额结算';

    const hasClaimable = o.coin > 0 || o.token > 0;
    const totalLine = hasClaimable
      ? `<p class="offline-total">可领取 +${o.coin} 金币${o.token ? ' +' + o.token + ' Token' : ''}</p>`
      : '<p class="offline-total muted">没有待领的离线收益</p>';
    const btn = hasClaimable
      ? '<button class="btn primary wide" data-act="claimOffline">全部领取</button>'
      : '<button class="btn wide" data-act="dismissOffline">知道了</button>';

    $('#welcome').innerHTML = `
      <h3>欢迎回来</h3>
      <p>你离开了 ${fmtAgo(o.awayMs)}</p>
      <ul class="welcome-list">${rows}</ul>
      ${totalLine}
      <div class="welcome-actions">${btn}</div>
      <small class="offline-note">${rateText}</small>`;
    $('#welcome').classList.add('show');
  }

  // 挂件形态：内容高度变化时通知主进程，让窗口贴着内容
  let lastFit = 0;
  function fitCompactHeight() {
    requestAnimationFrame(() => {
      const shell = document.querySelector('#shell');
      const view = document.querySelector('#view');
      if (!shell || !view) return;

      const body = document.querySelector('.compact-body');
      if (!body) return;

      // 窗口总高 = 顶栏 + 页签 + 内容区（含 view 的边距和内边距）
      // 之前只算了 .compact-body，漏掉顶栏和页签，导致窗口比内容矮一截
      const top = document.querySelector('#top');
      const tabs = document.querySelector('#tabs');
      const topH = top ? top.getBoundingClientRect().height : 0;
      const tabsH = tabs ? tabs.getBoundingClientRect().height : 0;

      const viewCs = getComputedStyle(view);
      const viewPad = (parseFloat(viewCs.paddingTop) || 0) + (parseFloat(viewCs.paddingBottom) || 0);
      const viewMargin = (parseFloat(viewCs.marginTop) || 0) + (parseFloat(viewCs.marginBottom) || 0);
      const bodyCs = getComputedStyle(body);
      const bodyPad = (parseFloat(bodyCs.paddingTop) || 0) + (parseFloat(bodyCs.paddingBottom) || 0);

      const h = Math.ceil(
        topH + tabsH +
        viewMargin + viewPad + bodyPad +
        body.getBoundingClientRect().height
      );

      if (!h || Math.abs(h - lastFit) < 2) return;
      lastFit = h;

      if (api && api.fitHeight) {
        api.fitHeight(h);
      } else {
        // 浏览器预览：把 body 高度设成内容高度，避免被固定视口裁切
        document.body.style.height = h + 'px';
      }
    });
  }

  // ---------- 事件 ----------
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act],[data-tab],[data-more]');
    if (!t) return;
    if (t.dataset.more) { moreTab = t.dataset.more; render(); return; }
    if (t.dataset.tab) { tab = t.dataset.tab; render(); return; }
    const i = Number(t.dataset.i);
    const actions = {
      'mini-open': () => { setMode('compact'); return null; },
      expand: () => { setMode('full'); return null; },
      pick: () => { selectedCrop = t.dataset.crop; render(); return null; },
      plant: () => F.plant(s, i, selectedCrop),
      harvest: () => {
        const el = t.closest('.plot');
        const res = F.harvest(s, i);
        if (res.ok && el) burstCoins(el, res.msg);
        return res;
      },
      harvestAll: () => F.harvestAll(s),
      plantAll: () => F.plantAll(s, selectedCrop),
      unlock: () => F.unlockPlot(s),
      upSoil: () => F.upgradeSoil(s, i),
      exchange: () => F.exchange(s, Number(t.dataset.n)),
      upgrade: () => F.upgradeModel(s),
      startJob: () => F.startJob(s, t.dataset.id),
      claimJob: () => F.claimJob(s),
      adopt: () => F.adoptPet(s, t.dataset.id),
      send: () => F.sendPet(s, i),
      collect: () => F.collectPet(s, i),
      feed: () => F.feedPet(s, i),
      daily: () => F.claimDaily(s),
      claimAch: () => F.claimAchievement(s, t.dataset.id),
      claimQuest: () => F.claimQuest(s, t.dataset.id),
      drawEgg: () => F.drawEgg(s),
      sellStore: () => F.sellFromStore(s, t.dataset.crop, 1),
      startCraft: () => F.startCraft(s, t.dataset.id),
      collectCraft: () => F.collectCraft(s, t.dataset.id),
      sellMade: () => F.sellMade(s, t.dataset.id),
      buyTheme: () => F.buyTheme(s, t.dataset.id),
      useTheme: () => F.useTheme(s, t.dataset.id),
      claimOffline: () => F.claimOffline(s),
      dismissOffline: () => {
        // 只关闭提示面板，不影响地里的作物
        s.offline = null;
        F.save(s);
        render();
        return { ok: true, msg: '去看看你的菜地吧' };
      },
      claimCodex: () => F.claimCodexReward(s, t.dataset.key),
      saveTab: () => { saveTab = t.dataset.savetab; render(); return null; },
      buyExp: () => F.buyExpansion(s, t.dataset.id),
      claimChallenge: () => F.claimChallenge(s),
      deliverOrder: () => F.deliverOrder(s, t.dataset.id),
      cross: () => F.crossBreed(s, t.dataset.a, t.dataset.b),
      claimEvent: () => F.claimEvent(s),
      // 仓库
      sellStore: () => F.sellFromStore(s, t.dataset.crop, Number(t.dataset.n)),
      sellAllStore: () => F.sellAllStore(s),
      upgradeStore: () => F.upgradeStore(s),
      // 浇水 / 天气
      waterAll: () => F.waterAll(s),
      waterOne: () => F.waterPlot(s, Number(t.dataset.i)),
      // 种子
      extractSeed: () => F.extractSeed(s, t.dataset.crop, t.dataset.q),
      upGene: () => F.upgradeGene(s, t.dataset.crop, t.dataset.q),
      useSeed: () => {
        // 找到第一块空地种下
        const emptyIdx = s.plots.findIndex((p) => !p.crop);
        if (emptyIdx < 0) return { ok: false, msg: '没有空地' };
        return F.plantWithSeed(s, emptyIdx, t.dataset.crop, t.dataset.q);
      },
      // 兑换
      exchange: () => F.doExchange(s, t.dataset.id),
      eventChoice: () => {
        const ev = pendingEvent();
        if (!ev) return { ok: false, msg: '没有待处理事件' };
        const res = F.resolveEvent(s, ev.id, Number(t.dataset.i));
        renderEvent();
        return res;
      },
      claimFestival: () => F.claimFestival(s),
      recycleOne: () => F.recycleTrash(s, t.dataset.type),
      recycleAll: () => F.recycleAll(s),
      useFert: () => F.useFertilizer(s, Number(t.dataset.i)),
      restoreFert: () => F.restoreFertility(s, Number(t.dataset.i)),
      ovGo: () => {
        const target = t.dataset.target;
        const map = {
          farm: { tab: 'farm' }, pets: { tab: 'pets' }, craft: { tab: 'more', more: 'craft' },
          ach: { tab: 'more', more: 'ach' }, quest: { tab: 'more', more: 'quest' },
          recycle: { tab: 'more', more: 'recycle' }, neighbor: { tab: 'more', more: 'neighbor' },
          daily: { tab: 'work' },
        };
        const dest = map[target];
        if (dest) {
          if (dest.tab) tab = dest.tab;
          if (dest.more) moreTab = dest.more;
          render();
        }
        return null;
      },
      exportSave: () => {
        const code = F.exportSave(s);
        if (!code) return { ok: false, msg: '生成失败' };
        saveCode = code;
        render();
        return { ok: true, msg: '存档码已生成，请复制保存' };
      },
      copySave: () => {
        const el = document.getElementById('saveCode');
        if (!el) return { ok: false, msg: '没有可复制的存档' };
        el.select();
        try {
          document.execCommand('copy');
          return { ok: true, msg: '已复制到剪贴板' };
        } catch (e) {
          return { ok: false, msg: '复制失败，请手动全选复制' };
        }
      },
      importSave: () => {
        const box = document.getElementById('importBox');
        if (!box) return { ok: false, msg: '找不到输入框' };
        const res = F.importSave(box.value);
        if (!res.ok) return res;
        // 覆盖当前状态
        Object.keys(s).forEach((k) => { delete s[k]; });
        Object.assign(s, res.state);
        F.save(s);
        render();
        return { ok: true, msg: '存档已恢复' };
      },
      steal: () => F.stealCrop(s, t.dataset.id, Number(t.dataset.i)),
      help: () => F.helpNeighbor(s, t.dataset.id),
      gift: () => F.claimFriendGift(s, t.dataset.id),
      musicToggle: () => {
        const S = window.FarmSound;
        if (!S) return { ok: false, msg: '音乐不可用' };
        const on = S.toggleMusic();
        render();
        return { ok: true, msg: on ? '开始播放' : '已暂停' };
      },
      musicNext: () => { window.FarmSound && window.FarmSound.next(); render(); return { ok: true, msg: '下一首' }; },
      musicPrev: () => { window.FarmSound && window.FarmSound.prev(); render(); return { ok: true, msg: '上一首' }; },
      pickMusic: () => { document.getElementById('musicInput').click(); return null; },
      pickFolder: () => {
        // Electron 里用原生目录选择（能记住路径），浏览器里退回 input
        if (api && api.pickMusicFolder) { pickMusicFolderElectron(); return null; }
        document.getElementById('musicFolder').click();
        return null;
      },
      clearMusic: () => {
        musicFiles = [];
        musicFromFolder = false;
        saveMusicList([]);
        if (window.FarmSound) window.FarmSound.setPlaylist([]);
        if (api && api.clearSavedMusic) api.clearSavedMusic();
        render();
        return { ok: true, msg: '已清空播放列表' };
      },
      playTrack: () => {
        const i = Number(t.dataset.i);
        const S = window.FarmSound;
        if (!S || !musicFiles.length) return { ok: false, msg: '请重新选择音乐文件' };
        S.setPlaylist(musicFiles);
        S.next();
        render();
        return { ok: true, msg: '播放中' };
      },
      removeTrack: () => {
        const i = Number(t.dataset.i);
        const list = musicList();
        list.splice(i, 1);
        saveMusicList(list);
        musicFiles.splice(i, 1);
        if (window.FarmSound) window.FarmSound.setPlaylist(musicFiles);
        render();
        return { ok: true, msg: '已移除' };
      },
      toggleSound: () => {
        const on = window.FarmSound ? window.FarmSound.toggle() : false;
        render();
        return { ok: true, msg: on ? '音效已开' : '音效已关' };
      },
    };
    const fn = actions[t.dataset.act];
    if (!fn) return;
    const res = fn();
    if (res) {
      sfx(SFX[t.dataset.act]);
      act(() => res);
    }
  });

  // 音乐文件
  let musicFiles = [];
  let musicFromFolder = false;   // true 表示来自 Electron 文件夹（可持久化）
  let saveCode = '';             // 最近生成的存档码
  let saveTab = 'export';        // 存档页当前分栏

  // Electron 里能记住文件夹，启动时自动恢复
  async function restoreMusicFolder() {
    if (!api || !api.loadSavedMusic) return;
    try {
      const res = await api.loadSavedMusic();
      if (res && res.ok && res.files && res.files.length) {
        musicFiles = res.files.map((f) => f.url);
        musicFromFolder = true;
        if (window.FarmSound) window.FarmSound.setPlaylist(musicFiles);
        if (moreTab === 'music') render();
      }
    } catch (e) { /* 忽略 */ }
  }

  async function pickMusicFolderElectron() {
    if (!api || !api.pickMusicFolder) return false;
    const res = await api.pickMusicFolder();
    if (!res || !res.ok) return false;
    if (!res.files.length) {
      toast({ ok: false, msg: '这个文件夹里没有音频文件' });
      return true;
    }
    musicFiles = res.files.map((f) => f.url);
    musicFromFolder = true;
    if (window.FarmSound) {
      window.FarmSound.setPlaylist(musicFiles);
      window.FarmSound.playMusic();
    }
    render();
    toast({ ok: true, msg: '已导入 ' + res.files.length + ' 首（下次启动自动恢复）' });
    return true;
  }

  function handleMusicFiles(files) {
    const audio = Array.from(files).filter((f) => /^audio\//.test(f.type) || /\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(f.name));
    if (!audio.length) {
      toast({ ok: false, msg: '没有找到音频文件' });
      return;
    }
    const list = musicList();
    audio.forEach((f) => {
      musicFiles.push(URL.createObjectURL(f));
      list.push({ name: f.name, size: f.size });
    });
    saveMusicList(list);
    if (window.FarmSound) {
      window.FarmSound.setPlaylist(musicFiles);
      window.FarmSound.playMusic();
    }
    render();
    toast({ ok: true, msg: '已添加 ' + audio.length + ' 首音乐' });
  }

  document.addEventListener('change', (e) => {
    if (e.target.id === 'musicInput' || e.target.id === 'musicFolder') {
      handleMusicFiles(e.target.files);
      e.target.value = '';
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.dataset && e.target.dataset.act === 'musicVolume') {
      const v = Number(e.target.value) / 100;
      if (window.FarmSound) window.FarmSound.setVolume(v);
      const label = e.target.previousElementSibling && e.target.previousElementSibling.querySelector('small');
      if (label) label.textContent = Math.round(v * 100) + '%';
    }
  });

  // 窗口控制
  $('#btn-mode')?.addEventListener('click', () => setMode(mode === 'compact' ? 'full' : 'compact'));
  $('#btn-hide')?.addEventListener('click', () => (api ? api.hide() : null));
  $('#btn-close')?.addEventListener('click', () => (api ? api.hide() : null));

  // 窗口尺寸变化时重排地块列数
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (mode !== 'mini') render();
    }, 120);
  });

  // ---------- 启动 ----------
  // 浏览器预览下刷新会丢模式，用 localStorage 记住上次形态
  if (!api) {
    const savedMode = localStorage.getItem('desktop-farm-mode');
    if (savedMode === 'compact' || savedMode === 'full' || savedMode === 'mini') mode = savedMode;
  }
  document.body.className = 'mode-' + mode + (api ? '' : ' in-browser');
  render();

  // 启动时结算离线收益（真正发放，需要玩家领取）
  F.settleOffline(s);
  // 换季提示
  const seasonChange = F.checkSeasonChange(s);
  if (seasonChange) {
    setTimeout(() => {
      toast({ ok: true, msg: '换季了：' + seasonChange.from.full + ' → ' + seasonChange.to.full });
    }, 800);
  }
  // 检查隐藏内容
  const foundSecrets = F.checkSecrets(s);
  if (foundSecrets.length) {
    setTimeout(() => {
      toast({ ok: true, msg: '发现隐藏内容：' + foundSecrets[0].name + '！' });
    }, 1600);
  }
  // 随机事件（每天最多一次）
  F.rollRandomEvent(s);
  renderEvent();
  // 天气影响：降雪会暂停露地作物生长
  F.applyWeatherEffects(s);
  F.save(s);
  renderOffline();
  restoreMusicFolder();   // Electron 里恢复上次的音乐文件夹

  F.save(s);
  window.__farmReady = true;

  // ---------- 轻量刷新 ----------
  // 每秒只更新倒计时文本和进度条宽度，不重建 DOM
  // （之前每秒全量 render 会让入场动画重播、窗口高度反复测量，画面就会抖）
  function tickTimers() {
    // 地块倒计时
    document.querySelectorAll('[data-timer]').forEach((el) => {
      const at = Number(el.dataset.timer);
      const left = at - Date.now();
      if (el.dataset.ready === '1') return;         // 已成熟，保持「收」
      el.textContent = fmtMs(left);
    });

    // 地块进度条 + 成熟切换
    document.querySelectorAll('.plot[data-prog]').forEach((el) => {
      const i = Number(el.dataset.i);
      const p = s.plots[i];
      if (!p || !p.crop) return;
      const prog = F.cropProgress(p, s);
      const bar = el.querySelector('.bar i');
      if (bar) bar.style.width = (prog * 100) + '%';
      const readyNow = prog >= 1;
      const wasReady = el.classList.contains('ready');
      if (readyNow && !wasReady) {
        // 刚成熟：切状态 + 闪光圈（这个需要重建一次该地块）
        render();
        return;
      }
    });

    // 宠物打工倒计时
    document.querySelectorAll('[data-pet-timer]').forEach((el) => {
      const i = Number(el.dataset.petTimer);
      const pet = s.pets[i];
      if (!pet) return;
      if (F.petJobDone(pet)) { render(); return; }
      el.textContent = fmtMs(F.petJobEnd(pet) - Date.now());
    });

    // 工作倒计时
    const jobEl = document.querySelector('[data-job-timer]');
    if (jobEl && s.job) {
      if (F.jobDone(s)) { render(); return; }
      const job = F.JOBS.find((j) => j.id === s.job.id);
      jobEl.textContent = fmtMs(job.ms - (Date.now() - s.job.start));
    }

    // 加工倒计时
    document.querySelectorAll('[data-craft-timer]').forEach((el) => {
      const id = el.dataset.craftTimer;
      const entry = (s.crafting || []).find((c) => c.id === id);
      if (!entry) return;
      if (F.craftDone(s, entry)) { render(); return; }
      el.textContent = fmtMs(F.craftLeftMs(s, entry));
    });
  }

  setInterval(() => {
    // 6 级解锁自动收获：定时检查，成熟就自动收
    if (F.hasPerk(s, 'autoHarvest')) {
      const r = F.autoHarvest(s);
      if (r.ok && r.collected > 0) {
        F.save(s);
        toast({ ok: true, msg: r.msg });
        sfx('harvest');
        render();
      }
    }
    if (mode !== 'mini') {
      tickTimers();
      checkRipeRings();
    }
    if (Date.now() - lastTick > 10000) { lastTick = Date.now(); F.save(s); }
  }, 1000);
  window.addEventListener('beforeunload', () => F.save(s));
})();
