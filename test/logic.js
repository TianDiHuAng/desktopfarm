// 逻辑自检：不打开窗口，直接跑一遍游戏规则
const assert = require('assert');
const F = require('../game/engine.js');

let now = 1000000000000;
const RealDate = Date.now;
Date.now = () => now;
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

function fresh() {
  const s = F.freshState();
  return s;
}

// 让指定地块的作物成熟：按实际生长时间推进时钟
// （季节/天气/土地/管家都会影响生长时间，不能写死秒数）
function growUp(s, i) {
  const p = s.plots[i];
  if (!p || !p.crop) return 0;
  const need = F.growMsOf(p, s) + 1500;
  now += Math.ceil(need);
  return need;
}

// 让所有地块的作物成熟
function growAllUp(s) {
  let max = 0;
  s.plots.forEach((p, i) => {
    if (p && p.crop) {
      const need = F.growMsOf(p, s) + 1500;
      if (need > max) max = need;
    }
  });
  if (max) now += Math.ceil(max);
  return max;
}

// 固定随机数，让品质结果可复现（否则测试会因随机波动而偶发失败）
// 0.99 → 落在普通品质区间，保证收益等于基础价
const realRandom = Math.random;
let forcedRandom = null;
Math.random = () => (forcedRandom === null ? realRandom() : forcedRandom);

try {
  // ========== 种地 ==========
  let s = fresh();
  assert.strictEqual(s.land, 4, '初始应有 4 块地');
  assert.strictEqual(s.plots.length, 4, 'plots 应与 land 对齐');

  assert.strictEqual(F.plant(s, 0, 'carrot').ok, true, '应当能种胡萝卜');
  assert.strictEqual(F.harvest(s, 0).ok, false, '未成熟不能收获');
  growUp(s, 0);
  // 新设计：收获先进仓库，不直接给钱
  const baseGain = F.sellOf(s.plots[0], s);
  const coinBeforeHarvest = s.coin;
  const storeBefore = F.storeUsed(s);
  const h = F.harvest(s, 0);
  assert.strictEqual(h.ok, true, '成熟后应当能收获');
  assert.strictEqual(s.coin, coinBeforeHarvest, '收获不应直接给金币（改为入仓）');
  assert.ok(F.storeUsed(s) > storeBefore, '收获应让仓库数量增加');
  assert.strictEqual(s.plots[0].crop, null, '收获后地块应清空');

  // 从仓库卖出才拿到钱
  const coinB4Sell = s.coin;
  const sellRes = F.sellFromStore(s, 'carrot', 1);
  assert.strictEqual(sellRes.ok, true, '应能从仓库卖出：' + sellRes.msg);
  const soldGain = s.coin - coinB4Sell;
  assert.ok(soldGain >= baseGain, '卖出应至少拿到基础价 ' + baseGain + '，实际 ' + soldGain);
  assert.ok(soldGain <= Math.round(baseGain * 2.6), '卖出不应超过极品上限，实际 ' + soldGain);

  // ========== 土地等级加成 ==========
  // 只验证相对关系：同条件下，红土地收益应高于普通土地
  s = fresh();
  s.plots[0].soil = 'normal';
  F.plant(s, 0, 'carrot');
  const normalGain = F.sellOf(s.plots[0], s);

  s = fresh();
  s.plots[0].soil = 'red';
  F.plant(s, 0, 'carrot');
  const redGain = F.sellOf(s.plots[0], s);
  assert.ok(redGain > normalGain, '红土地收益应高于普通土地：' + normalGain + ' → ' + redGain);
  // 红土地产量倍率 1.5，允许四舍五入误差
  assert.ok(Math.abs(redGain / normalGain - 1.5) < 0.05, '红土地应为普通土地的 1.5 倍');

  growUp(s, 0);
  const coinBefore = s.coin;
  const hres = F.harvest(s, 0);
  // 新设计：收获入仓，金币不变
  assert.strictEqual(s.coin, coinBefore, '收获不直接给金币');
  assert.ok(hres.quality, '收获结果应带品质信息');
  // 卖出后才拿钱，且金额在基础价 ~ 极品之间
  const coinB4SellRed = s.coin;
  F.sellFromStore(s, 'carrot', 1);
  const gainedFromSell = s.coin - coinB4SellRed;
  assert.ok(gainedFromSell >= redGain, '卖出应不低于基础价：' + gainedFromSell + ' vs ' + redGain);
  assert.ok(gainedFromSell <= Math.round(redGain * 2.6), '卖出不应超过极品上限：' + gainedFromSell);

  // ========== 管家收益倍率 ==========
  s = fresh();
  s.plots[0].soil = 'red';
  s.model = 1;
  F.plant(s, 0, 'carrot');
  const gainLv1 = F.sellOf(s.plots[0], s);

  s = fresh();
  s.plots[0].soil = 'red';
  s.model = 3;  // yield 1.30
  F.plant(s, 0, 'carrot');
  const gainLv3 = F.sellOf(s.plots[0], s);

  assert.ok(gainLv3 > gainLv1, '3 级管家收益应高于 1 级：' + gainLv1 + ' → ' + gainLv3);
  assert.strictEqual(F.modelYield(s), 1.3, '3 级管家售价倍率应为 1.3');
  assert.ok(F.modelSpeed(s) > 1, '3 级管家应提速');

  // 管家越高售价倍率越高
  s.model = 1;
  const y1 = F.modelYield(s);
  s.model = 8;
  const y8 = F.modelYield(s);
  assert.ok(y8 > y1, '8 级倍率应高于 1 级：' + y1 + ' → ' + y8);
  assert.strictEqual(y8, 3.2, '8 级管家售价倍率应为 3.2');

  // 管家提速应缩短成熟时间
  s = fresh();
  s.model = 1;
  s.plots[0].crop = 'carrot';
  s.plots[0].plantedAt = now;
  const slow = F.growMsOf(s.plots[0], s);
  s.model = 8;
  const fast = F.growMsOf(s.plots[0], s);
  assert.ok(fast < slow, '8 级应比 1 级熟得快：' + slow + ' vs ' + fast);

  // ========== 升级即时奖励 ==========
  s = fresh();
  s.token = 100;
  const coinB4Up = s.coin;
  const tokenB4Up = s.token;
  assert.strictEqual(F.upgradeModel(s).ok, true);
  // 升到 2 级：花 3 Token，奖励 200 金币
  assert.strictEqual(s.coin, coinB4Up + 200, '升 2 级应奖励 200 金币');
  assert.strictEqual(s.token, tokenB4Up - 3, '升 2 级应花 3 Token（本级无 Token 奖励）');
  // 升到 4 级有 Token 奖励
  s.token = 100;
  const t4 = s.token;
  F.upgradeModel(s);  // → 3
  F.upgradeModel(s);  // → 4
  assert.strictEqual(s.model, 4);
  assert.strictEqual(s.token, t4 - 6 - 12 + 1, '3 级花 6、4 级花 12 并奖励 1 Token');

  // ========== 功能解锁 ==========
  s = fresh();
  assert.strictEqual(F.hasPerk(s, 'plantAll'), false, '1 级没有一键播种');
  assert.strictEqual(F.plantAll(s, 'carrot').ok, false, '未解锁不能一键播种');
  s.model = 4;
  assert.strictEqual(F.hasPerk(s, 'plantAll'), true, '4 级解锁一键播种');
  s.coin = 1000;
  const plantAllRes = F.plantAll(s, 'carrot');
  assert.strictEqual(plantAllRes.ok, true, '应能一键播种');
  assert.strictEqual(s.plots.filter((p) => p.crop).length, 4, '4 块地应全种上');
  assert.strictEqual(s.coin, 1000 - 40, '4 块 × 10 金币 = 40');

  // 自动收获
  s = fresh();
  assert.strictEqual(F.autoHarvest(s).ok, false, '1 级没有自动收获');
  s.model = 6;
  assert.strictEqual(F.hasPerk(s, 'autoHarvest'), true, '6 级解锁自动收获');
  F.plant(s, 0, 'carrot');
  growUp(s, 0);
  const auto = F.autoHarvest(s);
  assert.strictEqual(auto.ok, true, '自动收获应成功');
  assert.strictEqual(auto.collected, 1, '应自动收 1 块');
  assert.ok(auto.gain > 0, '应获得金币');
  assert.strictEqual(s.plots[0].crop, null, '收完地块应清空');

  s = fresh();
  s.plots[0].soil = 'black';
  F.plant(s, 0, 'carrot');
  assert.ok(F.growMsOf(s.plots[0]) < F.CROPS.carrot.growMs, '黑土地应缩短成熟时间');
  now += Math.ceil(F.CROPS.carrot.growMs / 1.2) + 100;
  assert.strictEqual(F.cropReady(s.plots[0]), true, '黑土地应更早成熟');

  s = fresh();
  s.plots[0].soil = 'gold';
  F.plant(s, 0, 'carrot');
  assert.strictEqual(F.sellOf(s.plots[0]), 54, '金土地 x3，18→54');

  // ========== 土地升级 ==========
  s = fresh();
  s.coin = 30000;
  assert.strictEqual(F.upgradeSoil(s, 0).ok, true, '应能升到红土地');
  assert.strictEqual(s.plots[0].soil, 'red');
  assert.strictEqual(s.coin, 30000 - 500, '红土地花 500');
  assert.strictEqual(F.upgradeSoil(s, 0).ok, true, '应能升到黑土地');
  assert.strictEqual(s.coin, 30000 - 500 - 3000, '黑土地花 3000');
  assert.strictEqual(F.upgradeSoil(s, 0).ok, true, '应能升到金土地');
  assert.strictEqual(s.coin, 30000 - 500 - 3000 - 15000, '金土地花 15000');
  assert.strictEqual(F.upgradeSoil(s, 0).ok, false, '金土地已是最高级');
  assert.strictEqual(F.nextSoil('gold'), null, '金土地没有下一级');

  // 金币不足时应拒绝
  s = fresh();
  assert.strictEqual(F.upgradeSoil(s, 0).ok, false, '60 金币不够升红土地');

  // ========== 开垦 ==========
  s = fresh();
  s.coin = 100000;
  const landBefore = s.land;
  assert.strictEqual(F.unlockPlot(s).ok, true, '应能开垦新地');
  assert.strictEqual(s.land, landBefore + 1, '土地数应 +1');
  assert.strictEqual(s.plots.length, landBefore + 1, 'plots 应同步增长');
  // 一路开满
  while (s.land < F.MAX_PLOTS) {
    s.coin = 1000000;
    assert.strictEqual(F.unlockPlot(s).ok, true, '应能继续开垦到 24 块');
  }
  assert.strictEqual(s.land, 24, '最多 24 块');
  assert.strictEqual(F.unlockPlot(s).ok, false, '满了不能再开');

  // ========== 一键收获 ==========
  s = fresh();
  s.model = 2;  // yield 1.15
  for (let i = 0; i < 4; i++) F.plant(s, i, 'carrot');
  growAllUp(s);
  const beforeAll = s.coin;
  // 单块、无连片的基准价（用于校验收益区间）
  const solo = fresh();
  solo.model = 2;
  solo.plots[0] = { soil: 'normal', crop: 'carrot', plantedAt: s.plots[0].plantedAt, fertility: 100 };
  const baseSolo = F.sellOf(solo.plots[0], solo, 0);

  const resAll = F.harvestAll(s);
  assert.strictEqual(resAll.ok, true, '一键收获应成功');
  // 新设计：一键收获全部入仓，不给钱
  assert.strictEqual(s.coin, beforeAll, '一键收获不直接给金币');
  assert.strictEqual(F.storeUsed(s), 4, '4 块地应收进仓库 4 份');
  assert.strictEqual(F.harvestAll(s).ok, false, '没有可收的应失败');

  // 全部卖出后才拿钱
  const coinB4SellAll = s.coin;
  const sellAllRes = F.sellAllStore(s);
  assert.strictEqual(sellAllRes.ok, true, '应能一键卖出：' + sellAllRes.msg);
  const gainAll = s.coin - coinB4SellAll;
  // 4 块地连片收获时，连片数会逐块递减（4→3→2→1），所以总收益低于「4×满连片」
  assert.ok(gainAll >= baseSolo * 4,
    '卖出应至少拿到 4 份单块基础收益：' + gainAll + ' vs ' + (baseSolo * 4));
  assert.ok(gainAll <= Math.round(baseSolo * 2.6 * 1.35) * 4,
    '卖出不应超过极品+满连片上限：' + gainAll);
  assert.strictEqual(F.storeUsed(s), 0, '卖完仓库应清空');

  // ========== 管家解锁 ==========
  s = fresh();
  assert.strictEqual(F.plant(s, 0, 'corn').ok, false, '1 级不能种玉米');
  s.coin = 300;
  assert.strictEqual(F.exchange(s, 3).ok, true, '300 金币换 3 Token');
  assert.strictEqual(F.upgradeModel(s).ok, true, '应能升到 2 级');
  assert.strictEqual(s.model, 2);
  assert.strictEqual(F.tokenPrice(s), 93, '2 级兑换价 93');
  // 升到 2 级会奖励 200 金币，此时金币足够种玉米，所以验证能种
  assert.ok(s.coin >= 24, '升级奖励后金币应够种玉米：' + s.coin);
  assert.strictEqual(F.plant(s, 0, 'corn').ok, true, '2 级应能种玉米');
  // 金币清零后应不能种
  s.coin = 0;
  assert.strictEqual(F.plant(s, 1, 'corn').ok, false, '金币不足不能种');

  // ========== 工作 ==========
  s = fresh();
  assert.strictEqual(F.startJob(s, 'water').ok, true);
  assert.strictEqual(F.claimJob(s).ok, false, '没做完不能领');
  now += 61000;
  assert.strictEqual(F.claimJob(s).ok, true, '做完能领');
  assert.strictEqual(s.coin, 60 + 15);
  assert.strictEqual(s.job, null);

  // ========== 牧场动物（产出产物） ==========
  s = fresh();
  s.coin = 1000;
  assert.strictEqual(F.adoptPet(s, 'chick').ok, true);
  assert.strictEqual(F.adoptPet(s, 'chick').ok, false, '不能重复领养');

  const chick = F.PETS.chick;
  assert.ok(chick.product, '动物应有产物定义');
  assert.strictEqual(F.collectPet(s, 0).ok, false, '没开始产出不能收');
  assert.strictEqual(F.sendPet(s, 0).ok, true, '应能开始产出');
  assert.strictEqual(F.sendPet(s, 0).ok, false, '产出中不能重复开始');
  assert.strictEqual(F.collectPet(s, 0).ok, false, '产物还没成熟');

  now += chick.productMs + 1000;
  assert.strictEqual(F.petProductReady(s.pets[0]), true, '产物应成熟');
  const coinB4Pet = s.coin;
  assert.strictEqual(F.collectPet(s, 0).ok, true, '应能收取产物');
  assert.ok(s.coin > coinB4Pet, '收产物应得金币');
  assert.ok(F.storeCount(s, 'chick') >= 1, '产物应进仓库');
  // 收完后重新开始计时，还能继续产
  assert.ok(s.pets[0].lastCollect, '收完应重新开始计时');

  // 心情下降影响产量
  now += 5 * 3600000;
  assert.ok(F.petMood(s.pets[0]) < 80, '5 小时后心情应下降');
  const lowMoodMul = 0.5 + 0.5 * (F.petMood(s.pets[0]) / 100);
  assert.ok(lowMoodMul < 1, '心情低时产量倍率应小于 1');
  assert.strictEqual(F.feedPet(s, 0).ok, true);
  assert.strictEqual(F.petMood(s.pets[0]), 100, '喂食后心情应回满');

  // ========== 签到 ==========
  s = fresh();
  assert.strictEqual(F.claimDaily(s).ok, true);
  assert.strictEqual(F.claimDaily(s).ok, false, '同一天不能重复签到');

  // ========== 存档迁移 ==========
  // 旧版存档：plots 里是 null 或 {crop, plantedAt}，没有 soil/land 字段
  const old = { coin: 500, plots: [null, { crop: 'carrot', plantedAt: now }, null, null], pets: [] };
  const m = F.migrate(old);
  assert.strictEqual(m.coin, 500, '迁移应保留金币');
  assert.strictEqual(m.land, 4, '迁移应推断出 4 块地');
  assert.strictEqual(m.plots[1].crop, 'carrot', '迁移应保留作物');
  assert.strictEqual(m.plots[1].soil, 'normal', '旧地块默认普通土');
  assert.strictEqual(m.plots[0].crop, null, 'null 应转成空地块对象');

  // 非法土壤类型应回退
  const bad = F.migrate({ plots: [{ soil: 'diamond', crop: 'nope' }], land: 4 });
  assert.strictEqual(bad.plots[0].soil, 'normal', '非法土壤应回退普通');
  assert.strictEqual(bad.plots[0].crop, null, '非法作物应清空');

  // ========== 离线报告 ==========
  s = fresh();
  F.plant(s, 0, 'carrot');
  s.lastSeen = now;
  now += 10 * 60000;
  assert.strictEqual(F.offlineReport(s).items.length, 1, '离线后应报告 1 条');

  // ========== 作物收益递增（升级要有意义，按净利润/分钟算） ==========
  const perMin = (id) => {
    const c = F.CROPS[id];
    return (c.sell - c.cost) / (c.growMs / 60000);
  };
  // 只对比普通作物（稀有作物收益本来就更高，且受季节限制）
  const normalCrops = Object.keys(F.CROPS).filter((id) => !F.CROPS[id].rarity && F.CROPS[id].regrow === 0);
  assert.ok(perMin('corn') > perMin('carrot'), '玉米净利润/分应高于胡萝卜');
  assert.ok(perMin('tomato') > perMin('corn'), '番茄应高于玉米');
  assert.ok(perMin('pumpkin') > perMin('tomato'), '南瓜应高于番茄');

  // 稀有作物：收益应显著高于同等级普通作物，但受季节限制
  Object.keys(F.CROPS).forEach((id) => {
    const c = F.CROPS[id];
    if (!c.rarity) return;
    assert.ok(c.seasonLock, c.name + ' 稀有作物应有季节限制');
    assert.ok(F.SEASONS[c.seasonLock], c.name + ' 季节限制应有效');
    // 同等级普通作物的最高收益
    const sameLevel = normalCrops.filter((x) => F.CROPS[x].level === c.level);
    if (sameLevel.length) {
      const bestNormal = Math.max(...sameLevel.map(perMin));
      assert.ok(perMin(id) > bestNormal,
        c.name + '(' + perMin(id).toFixed(0) + '/分) 应高于同等级普通作物(' + bestNormal.toFixed(0) + '/分)');
    }
  });

  // ========== 成就 ==========
  s = fresh();
  const achList = F.listAchievements(s);
  assert.strictEqual(achList.length, F.ACHIEVEMENTS.length, '成就数量应与配置一致');
  const firstAch = achList.find((a) => a.id === 'h1');
  assert.strictEqual(firstAch.done, false, '刚开始应未达成');
  assert.strictEqual(F.claimAchievement(s, 'h1').ok, false, '未达成不能领');
  s.stats.harvests = 1;
  const afterAch = F.listAchievements(s).find((a) => a.id === 'h1');
  assert.strictEqual(afterAch.done, true, '收获 1 次后应达成');
  const coinBeforeAch = s.coin;
  assert.strictEqual(F.claimAchievement(s, 'h1').ok, true, '达成后应能领取');
  assert.strictEqual(s.coin, coinBeforeAch + firstAch.coin, '应发放金币');
  assert.strictEqual(F.claimAchievement(s, 'h1').ok, false, '不能重复领');
  assert.strictEqual(F.pendingAchievements(s), 0, '领完后没有待领的');

  // ========== 每日任务 ==========
  s = fresh();
  const qs = F.listQuests(s);
  assert.strictEqual(qs.length, 3, '每天应有 3 个任务');
  // 同一天多次调用应该稳定
  const qs2 = F.listQuests(s);
  assert.deepStrictEqual(qs.map((q) => q.id), qs2.map((q) => q.id), '同一天任务不应变化');
  // 完成任务并领取
  const q0 = qs[0];
  s.stats[q0.id === 'harvest' ? 'harvests' : 'harvests'] = 999; // 先给个大数确保推进
  const qState = F.listQuests(s).find((q) => q.id === q0.id);
  if (!qState.done) {
    // 根据任务的 stat 补足进度
    const raw = s.quests.list.find((x) => x.id === q0.id);
    s.stats[raw.stat] = raw.base + raw.n;
  }
  const qNow = F.listQuests(s).find((q) => q.id === q0.id);
  assert.strictEqual(qNow.done, true, '任务进度应达成');
  assert.strictEqual(F.claimQuest(s, q0.id).ok, true, '应能领取任务奖励');
  assert.strictEqual(F.claimQuest(s, q0.id).ok, false, '不能重复领任务');

  // ========== 抽蛋 ==========
  s = fresh();
  assert.strictEqual(F.drawEgg(s).ok, false, '60 金币不够抽蛋');
  s.coin = 100000;
  const beforeEgg = s.coin;
  const r1 = F.drawEgg(s, () => 0);   // 固定随机数 → 必出第一个（普通蛋）
  assert.strictEqual(r1.ok, true, '应该能抽蛋');
  assert.strictEqual(r1.egg.key, 'common', '随机数 0 应出普通蛋');
  assert.strictEqual(s.coin, beforeEgg - F.EGG_COST + r1.egg.coin, '抽蛋应扣费并返奖');
  assert.strictEqual(s.stats.eggs, 1, '应记录抽蛋次数');
  assert.strictEqual(s.eggLog.length, 1, '应记录到抽蛋历史');

  // 随机数 0.999 应出最后一个（神话蛋）
  const r2 = F.drawEgg(s, () => 0.999);
  assert.strictEqual(r2.egg.key, 'myth', '随机数接近 1 应出神话蛋');

  // 权重分布检查：概率总和为 1，且顺序正确
  // 累计权重：普通 0-60 / 好蛋 60-85 / 稀有 85-95 / 传说 95-99 / 神话 99-100
  const total = F.eggTotalWeight();
  assert.strictEqual(total, 100, '权重总和应为 100');
  assert.strictEqual(F.rollEgg(() => 0).key, 'common', '0 应落在普通蛋');
  assert.strictEqual(F.rollEgg(() => 0.61).key, 'good', '0.61 应落在好蛋区间');
  assert.strictEqual(F.rollEgg(() => 0.90).key, 'rare', '0.90 应落在稀有蛋区间');
  assert.strictEqual(F.rollEgg(() => 0.97).key, 'epic', '0.97 应落在传说蛋区间');
  assert.strictEqual(F.rollEgg(() => 0.995).key, 'myth', '0.995 应落在神话蛋区间');

  // 抽蛋期望值应低于成本（不能变成刷钱漏洞）
  const ev = F.EGG_POOL.reduce((sum, e) => sum + (e.weight / total) * e.coin, 0);
  assert.ok(ev < F.EGG_COST, '抽蛋期望值 ' + ev.toFixed(0) + ' 应低于成本 ' + F.EGG_COST);

  // ========== 仓库 ==========
  s = fresh();
  F.plant(s, 0, 'carrot');
  growUp(s, 0);
  F.harvest(s, 0);
  assert.strictEqual(F.storeCount(s, 'carrot'), 1, '收获应留 1 个胡萝卜在仓库');
  // 卖仓库
  const coinB4Sell2 = s.coin;
  assert.strictEqual(F.sellFromStore(s, 'carrot', 1).ok, true, '应能卖仓库里的作物');
  assert.strictEqual(F.storeCount(s, 'carrot'), 0, '卖完仓库应清空');
  assert.ok(s.coin > coinB4Sell2, '卖作物应得金币');
  assert.strictEqual(F.sellFromStore(s, 'carrot', 1).ok, false, '仓库没货不能卖');

  // ========== 加工坊 ==========
  s = fresh();
  s.coin = 1000;
  const r = F.recipeById('juice');
  assert.ok(r, '应有果汁配方');
  assert.strictEqual(F.canCraft(s, 'juice').ok, false, '没原料不能加工');
  // 给 3 个胡萝卜
  s.store.carrot = 3;
  assert.strictEqual(F.canCraft(s, 'juice').ok, true, '有原料应能加工');
  const coinB4Craft = s.coin;
  assert.strictEqual(F.startCraft(s, 'juice').ok, true, '应能开始加工');
  assert.strictEqual(s.store.carrot, undefined, '原料应被消耗');
  assert.strictEqual(s.coin, coinB4Craft - r.cost, '应扣加工费');
  assert.strictEqual(s.crafting.length, 1, '应有 1 个加工任务');
  assert.strictEqual(F.collectCraft(s, 'juice').ok, false, '没做好不能收');
  now += r.ms + 1000;
  assert.strictEqual(F.craftDone(s, s.crafting[0]), true, '到时间应做好');
  assert.strictEqual(F.collectCraft(s, 'juice').ok, true, '应能收取成品');
  assert.strictEqual(s.made.juice, 1, '成品应进库存');
  // 卖成品
  const coinB4Made = s.coin;
  assert.strictEqual(F.sellMade(s, 'juice').ok, true, '应能卖成品');
  assert.ok(s.coin > coinB4Made, '卖成品应得金币');
  assert.strictEqual(s.made.juice, undefined, '卖完成品应清空');

  // 加工成品比原料更值钱
  const juiceRecipe = F.recipeById('juice');
  const rawValue = F.CROPS.carrot.sell * 3;
  assert.ok(juiceRecipe.sell > rawValue, '果汁卖价应高于 3 个胡萝卜：' + juiceRecipe.sell + ' vs ' + rawValue);

  // ========== 皮肤 ==========
  s = fresh();
  assert.strictEqual(s.theme, 'classic', '默认经典皮肤');
  assert.strictEqual(s.themes.classic, true, '经典皮肤默认拥有');
  const sakura = F.themeById('sakura');
  assert.ok(sakura, '应有樱花皮肤');
  assert.strictEqual(F.useTheme(s, 'sakura').ok, false, '没买不能换');
  assert.strictEqual(F.buyTheme(s, 'sakura').ok, true, '免费皮肤应能解锁');
  assert.strictEqual(s.theme, 'sakura', '解锁后自动切换');
  // 付费皮肤需要 Token
  s.token = 0;
  assert.strictEqual(F.buyTheme(s, 'night').ok, false, 'Token 不够不能买付费皮肤');
  s.token = 10;
  assert.strictEqual(F.buyTheme(s, 'night').ok, true, 'Token 够应能买');
  assert.strictEqual(s.token, 10 - F.themeById('night').cost, '应扣 Token');
  assert.strictEqual(s.theme, 'night');
  // 切回已拥有的
  assert.strictEqual(F.useTheme(s, 'sakura').ok, true, '已拥有的皮肤应能切换');
  assert.strictEqual(s.theme, 'sakura');

  // ========== 图鉴 ==========
  s = fresh();
  const prog0 = F.codexProgress(s);
  assert.strictEqual(prog0.all.got, 0, '初始图鉴全空');
  assert.strictEqual(prog0.crop.total, Object.keys(F.CROPS).length, '作物图鉴总数应等于作物数');
  assert.strictEqual(prog0.recipe.total, F.RECIPES.length, '成品图鉴总数应等于配方数');

  // 收获解锁作物图鉴
  F.plant(s, 0, 'carrot');
  growUp(s, 0);
  F.harvest(s, 0);
  assert.ok(s.codex.crop.carrot, '收获后应解锁胡萝卜图鉴');
  const prog1 = F.codexProgress(s);
  assert.strictEqual(prog1.crop.got, 1, '作物图鉴应有 1 个');

  // 领养解锁宠物图鉴
  s.coin = 1000;
  F.adoptPet(s, 'chick');
  assert.ok(s.codex.pet.chick, '领养后应解锁宠物图鉴');

  // 抽蛋解锁蛋图鉴
  s.coin = 10000;
  F.drawEgg(s, () => 0);
  assert.ok(s.codex.egg.common, '抽蛋后应解锁蛋图鉴');

  // 加工解锁成品图鉴
  s.store.carrot = 3;
  s.coin = 1000;
  F.startCraft(s, 'juice');
  now += F.recipeById('juice').ms + 1000;
  F.collectCraft(s, 'juice');
  assert.ok(s.codex.recipe.juice, '加工完成后应解锁成品图鉴');

  // ========== 离线结算 ==========
  s = fresh();
  // 离线太短不结算
  s.lastSeen = now - 30000;
  assert.strictEqual(F.settleOffline(s), null, '离线不足 1 分钟不结算');

  // 种下作物，模拟离开 10 分钟
  s = fresh();
  F.plant(s, 0, 'carrot');
  F.plant(s, 1, 'carrot');
  s.lastSeen = now;        // 离开时刻 = 现在
  now += 10 * 60000;       // 时间前进 10 分钟，作物在这期间成熟
  const off = F.settleOffline(s);
  assert.ok(off, '离线应有结算结果');
  assert.ok(off.items.length >= 1, '应有结算条目');

  // 新设计：离线期间系统自动收菜（和 6 级自动收获一致），全额结算
  assert.strictEqual(s.plots[0].crop, null, '离线后作物应被自动收获');
  assert.strictEqual(s.plots[1].crop, null, '离线后作物应被自动收获');
  const cropItems = off.items.filter((x) => x.type === 'crop');
  assert.strictEqual(cropItems.length, 1, '应有 1 条作物收获记录');
  assert.ok(cropItems[0].coin > 0, '作物应折成金币：' + cropItems[0].coin);
  assert.ok(off.coin > 0, '离线应有金币收益');
  // 作物是全额，不打折
  assert.ok(F.storeCount(s, 'carrot') >= 2, '收获的作物应进仓库');

  const coinB4Claim = s.coin;
  assert.ok(s.offline, '应有待领池');
  assert.strictEqual(s.coin, coinB4Claim, '未领取前金币不变');
  assert.strictEqual(F.claimOffline(s).ok, true, '应能领取离线收益');
  assert.ok(s.coin > coinB4Claim, '领取后金币增加');
  assert.strictEqual(s.offline, null, '领取后待领池清空');
  assert.strictEqual(F.claimOffline(s).ok, false, '没有待领时不能领');

  // 关键：领完之后地里没作物了，不会再有「收菜」重复收入
  const coinAfterClaim = s.coin;
  const harvestAfter = F.harvestAll(s);
  assert.strictEqual(harvestAfter.ok, false, '领完离线后不应还有作物可收');
  assert.strictEqual(s.coin, coinAfterClaim, '不应再有收入');

  // 管家等级越高，离线比例越高
  s = fresh();
  const offRate1 = F.offlineRate(s);
  s.model = 5;
  const offRate5 = F.offlineRate(s);
  s.model = 8;
  const offRate8 = F.offlineRate(s);
  assert.ok(offRate5 > offRate1, '5 级离线比例应高于 1 级：' + offRate1 + ' → ' + offRate5);
  assert.strictEqual(offRate8, 1, '8 级应全额结算');

  // 动物产物也能离线结算
  s = fresh();
  s.coin = 1000;
  F.adoptPet(s, 'chick');
  F.sendPet(s, 0);
  s.lastSeen = now;
  now += 10 * 60000;   // 小鸡 8 分钟一轮，10 分钟后应有产物
  const offPet = F.settleOffline(s);
  assert.ok(offPet, '动物产物也应有离线结算');
  assert.ok(offPet.items.some((x) => x.type === 'pet'), '应有动物产物条目');
  assert.ok(offPet.items.some((x) => x.text.indexOf('鸡蛋') > -1), '应提示收取鸡蛋');
  // 收完后应重新开始计时
  assert.ok(s.pets[0].lastCollect, '结算后应重新开始产出计时');

  // ========== 音乐（引擎无关，只验证不报错） ==========
  // 音乐逻辑在 sound.js 里，依赖浏览器 API，这里只确认引擎导出完整
  assert.ok(typeof F.settleOffline === 'function', '应导出 settleOffline');
  assert.ok(typeof F.claimOffline === 'function', '应导出 claimOffline');
  assert.ok(typeof F.offlineRate === 'function', '应导出 offlineRate');

  // ========== 邻居 ==========
  s = fresh();
  assert.strictEqual(F.NEIGHBORS.length, 4, '应有 4 个邻居');
  assert.strictEqual(F.stealLeft(s), F.STEAL_PER_DAY, '初始偷菜次数应为上限');

  // 邻居农场应生成 4 块地
  const farm = F.neighborFarm(s, 'lin');
  assert.ok(farm, '应能取到邻居农场');
  assert.strictEqual(farm.plots.length, F.NEIGHBOR_PLOTS, '邻居应有 4 块地');
  assert.ok(farm.plots.every((p) => F.CROPS[p.crop]), '每块地都应种着有效作物');

  // 同一天多次调用应稳定（不会每次刷新都变）
  const farm2 = F.neighborFarm(s, 'lin');
  assert.strictEqual(farm.plots[0].crop, farm2.plots[0].crop, '同一天邻居作物应稳定');

  // 偷菜：找到一块成熟的
  now += 200000;   // 让作物成熟
  let stealTarget = -1;
  for (let i = 0; i < F.NEIGHBOR_PLOTS; i++) {
    if (F.neighborPlotReady(s, 'lin', i)) { stealTarget = i; break; }
  }
  assert.ok(stealTarget >= 0, '时间推进后应有成熟作物');
  const coinB4Steal = s.coin;
  const stealRes = F.stealCrop(s, 'lin', stealTarget);
  assert.strictEqual(stealRes.ok, true, '应能偷菜');
  assert.ok(s.coin > coinB4Steal, '偷菜应得金币');
  assert.strictEqual(F.stealLeft(s), F.STEAL_PER_DAY - 1, '偷菜次数应减 1');
  assert.strictEqual(F.neighborPlotReady(s, 'lin', stealTarget), false, '被偷后该地块应重新生长');

  // 偷菜次数用完后不能再偷
  s.steal.count = F.STEAL_PER_DAY;
  assert.strictEqual(F.stealLeft(s), 0, '次数用完应为 0');
  assert.strictEqual(F.stealCrop(s, 'lin', 0).ok, false, '次数用完不能偷');

  // 帮忙浇水：得金币 + 涨好感
  s = fresh();
  const coinB4Help = s.coin;
  const helpRes = F.helpNeighbor(s, 'zhou');
  assert.strictEqual(helpRes.ok, true, '应能帮邻居浇水');
  assert.ok(s.coin > coinB4Help, '帮忙应得金币');
  assert.ok((s.friend.zhou || 0) > 0, '帮忙应涨好感度');

  // 好感度等级与礼物
  s = fresh();
  assert.strictEqual(F.friendLevel(s, 'lin'), 0, '初始好感 0 级');
  assert.strictEqual(F.claimFriendGift(s, 'lin').ok, false, '0 级没有礼物');
  s.friend.lin = 3;   // 达到 1 级门槛
  assert.strictEqual(F.friendLevel(s, 'lin'), 1, '3 点应到 1 级');
  const coinB4Gift = s.coin;
  const tokenB4Gift = s.token;
  assert.strictEqual(F.claimFriendGift(s, 'lin').ok, true, '1 级应能领礼物');
  assert.ok(s.coin > coinB4Gift, '礼物应给金币');
  assert.ok(s.token > tokenB4Gift, '礼物应给 Token');
  assert.strictEqual(F.claimFriendGift(s, 'lin').ok, false, '同一级礼物不能重复领');

  // 好感升级后能再领
  s.friend.lin = 8;
  assert.strictEqual(F.friendLevel(s, 'lin'), 2, '8 点应到 2 级');
  assert.strictEqual(F.claimFriendGift(s, 'lin').ok, true, '升到 2 级应能再领礼物');

  // ========== 季节 ==========
  assert.strictEqual(F.SEASON_ORDER.length, 4, '应有四季');
  assert.strictEqual(F.SEASON_DAYS, 3, '每季应持续 3 天');

  // 游戏内季节：每 3 天换一季，12 天一年（不按真实月份）
  // 从季节起点开始测，避免起始点落在季节中间
  const baseTs = Date.now();
  const progBase = F.seasonProgress(baseTs);
  // 回退到本季第 1 天
  const seasonStartTs = baseTs - (progBase.day - 1) * 86400000;
  const seasonAt = (daysLater) => F.currentSeason(seasonStartTs + daysLater * 86400000);

  // 连续 12 天应完整走完四季循环
  const seen = [];
  for (let d = 0; d < 12; d++) {
    const sk = seasonAt(d);
    if (!seen.length || seen[seen.length - 1] !== sk) seen.push(sk);
  }
  assert.strictEqual(seen.length, 4, '从季节起点算 12 天应经历 4 个季节，实际 ' + seen.length + '：' + seen.join('→'));
  // 循环顺序应是 春夏秋冬 的轮转（起点可能是任一季）
  const ORDER = ['spring', 'summer', 'autumn', 'winter'];
  const startIdx = ORDER.indexOf(seen[0]);
  const expectedOrder = ORDER.slice(startIdx).concat(ORDER.slice(0, startIdx));
  assert.deepStrictEqual(seen, expectedOrder,
    '季节应按春夏秋冬循环，实际 ' + seen.join('→') + '，期望 ' + expectedOrder.join('→'));
  // 每季恰好 3 天
  assert.strictEqual(seasonAt(0), seasonAt(1), '同一季节内相邻两天应相同');
  assert.strictEqual(seasonAt(0), seasonAt(2), '第 3 天仍是同一季');
  assert.notStrictEqual(seasonAt(0), seasonAt(3), '第 4 天应换季');
  // 12 天后回到同一季
  assert.strictEqual(seasonAt(0), seasonAt(12), '12 天后应回到同一季节');

  // 季节进度
  const progNow = F.seasonProgress(baseTs);
  assert.ok(progNow.day >= 1 && progNow.day <= 3, '季节进度天数应在 1-3 之间：' + progNow.day);
  assert.strictEqual(progNow.total, 3, '季节总天数应为 3');
  assert.strictEqual(progNow.day + progNow.left, 3, '已过天数 + 剩余天数应等于总天数');

  // 当季 / 平季 / 反季
  // 胡萝卜属春：春天当季，夏天相邻（平季），秋天隔季（反季）
  const carrotSpring = F.seasonBonusFor('carrot', 'spring');
  const carrotSummer = F.seasonBonusFor('carrot', 'summer');
  const carrotAutumn = F.seasonBonusFor('carrot', 'autumn');

  // 当季：长得好（生长提速），售价不变
  assert.strictEqual(carrotSpring.tag, '当季');
  assert.ok(carrotSpring.speed > 1, '当季应生长提速：' + carrotSpring.speed);
  assert.strictEqual(carrotSpring.mul, 1, '当季售价应正常');

  // 平季：都不变
  assert.strictEqual(carrotSummer.tag, '');
  assert.strictEqual(carrotSummer.mul, 1, '平季售价应正常');
  assert.strictEqual(carrotSummer.speed, 1, '平季生长应正常');

  // 反季：稀缺但难种 —— 更贵，但长得慢
  assert.strictEqual(carrotAutumn.tag, '反季');
  assert.ok(carrotAutumn.mul > 1, '反季应卖得更贵：' + carrotAutumn.mul);
  assert.ok(carrotAutumn.speed < 1, '反季应长得更慢：' + carrotAutumn.speed);

  // 反季的收益提升应能被生长变慢抵消一部分（不是纯赚）
  const reverseValuePerMs = carrotAutumn.mul * carrotAutumn.speed;
  assert.ok(reverseValuePerMs < carrotAutumn.mul, '生长变慢应抵消部分反季溢价');

  // 每种作物都有季节归属
  Object.keys(F.CROPS).forEach((id) => {
    assert.ok(F.CROPS[id].season, id + ' 应有 season 属性');
    assert.ok(F.SEASONS[F.CROPS[id].season], id + ' 的季节应有效');
  });

  // ========== 天气 ==========
  assert.ok(Object.keys(F.WEATHERS).length >= 5, '天气种类应足够多');
  // 同一天同一季节，天气应稳定
  const w1 = F.weatherFor('2026-07-15', 'summer');
  const w2 = F.weatherFor('2026-07-15', 'summer');
  assert.strictEqual(w1.key, w2.key, '同一天天气应稳定');
  // 不同日期应能出现不同天气
  const set = new Set();
  for (let d = 1; d <= 28; d++) {
    set.add(F.weatherFor('2026-07-' + String(d).padStart(2, '0'), 'summer').key);
  }
  assert.ok(set.size >= 2, '一个月内应出现多种天气，实际 ' + set.size + ' 种');
  // 冬季应该会下雪
  const winterSet = new Set();
  for (let d = 1; d <= 28; d++) {
    winterSet.add(F.weatherFor('2026-01-' + String(d).padStart(2, '0'), 'winter').key);
  }
  assert.ok(winterSet.has('snow'), '冬季应出现降雪');

  // environment 汇总
  s = fresh();
  const env = F.environment(s);
  assert.ok(env.season, '应有季节');
  assert.ok(env.weather && env.weather.key, '应有天气');
  assert.ok(typeof env.yieldMul === 'number' && env.yieldMul > 0, '产量倍率应为正数');
  assert.ok(typeof env.speedMul === 'number' && env.speedMul > 0, '速度倍率应为正数');

  // 天气应真实影响收益：干旱天产量低于晴天
  s = fresh();
  F.plant(s, 0, 'carrot');
  const sunnyYield = F.WEATHERS.sunny.yield;
  const droughtYield = F.WEATHERS.drought.yield;
  assert.ok(droughtYield < sunnyYield, '干旱产量应低于晴天');

  // ========== 作物与宠物扩充 ==========
  const cropIds = Object.keys(F.CROPS);
  const petIds = Object.keys(F.PETS);
  assert.ok(cropIds.length >= 10, '作物应有 10 种以上，实际 ' + cropIds.length);
  assert.ok(petIds.length >= 10, '宠物应有 10 种以上，实际 ' + petIds.length);

  // 四季都至少有一种作物
  F.SEASON_ORDER.forEach((sk) => {
    const has = cropIds.some((id) => F.CROPS[id].season === sk);
    assert.ok(has, sk + ' 季节应至少有一种作物');
  });

  // 所有作物/宠物字段完整
  cropIds.forEach((id) => {
    const c = F.CROPS[id];
    ['name', 'icon', 'level', 'cost', 'growMs', 'sell'].forEach((k) => {
      assert.ok(c[k] !== undefined, '作物 ' + id + ' 缺少字段 ' + k);
    });
    assert.ok(c.sell > c.cost, '作物 ' + id + ' 卖价应高于成本');
  });
  petIds.forEach((id) => {
    const p = F.PETS[id];
    ['name', 'icon', 'cost', 'level', 'product', 'productIcon', 'productMs', 'productSell'].forEach((k) => {
      assert.ok(p[k] !== undefined, '动物 ' + id + ' 缺少字段 ' + k);
    });
    assert.ok(p.productSell > 0, '动物 ' + id + ' 产物应有价值');
    assert.ok(p.productMs > 0, '动物 ' + id + ' 应有产出周期');
  });

  // 普通作物收益应随等级递增（按净利润/分钟）—— 排除可重复/稀有作物
  const sorted = cropIds
    .filter((id) => !F.CROPS[id].rarity && F.CROPS[id].regrow === 0)
    .sort((a, b) => F.CROPS[a].level - F.CROPS[b].level);
  for (let i = 1; i < sorted.length; i++) {
    const lo = sorted[i - 1], hi = sorted[i];
    if (F.CROPS[hi].level > F.CROPS[lo].level) {
      assert.ok(perMin(hi) > perMin(lo),
        hi + '(' + perMin(hi).toFixed(0) + '/分) 应高于 ' + lo + '(' + perMin(lo).toFixed(0) + '/分)');
    }
  }

  // ========== 存档导出导入 ==========
  s = fresh();
  F.plant(s, 0, 'carrot');      // 先种，会扣钱
  s.coin = 54321;               // 再设成固定值，避免被种地扣费影响
  s.token = 99;
  s.model = 6;
  s.land = 9;
  s.stats.harvests = 77;

  const code = F.exportSave(s);
  assert.ok(typeof code === 'string' && code.length > 20, '应能生成存档码');
  assert.ok(/^[A-Za-z0-9+/=]+$/.test(code), '存档码应是 base64');

  const imported = F.importSave(code);
  assert.strictEqual(imported.ok, true, '应能读回存档：' + imported.msg);
  assert.strictEqual(imported.state.coin, 54321, '金币应还原');
  assert.strictEqual(imported.state.token, 99, 'Token 应还原');
  assert.strictEqual(imported.state.model, 6, '管家等级应还原');
  assert.strictEqual(imported.state.land, 9, '土地数应还原');
  assert.strictEqual(imported.state.stats.harvests, 77, '统计应还原');
  assert.strictEqual(imported.state.plots[0].crop, 'carrot', '作物应还原');

  // 非法输入应被拒绝而不是崩溃
  assert.strictEqual(F.importSave('').ok, false, '空字符串应拒绝');
  assert.strictEqual(F.importSave('not-base64!!!').ok, false, '非法字符应拒绝');
  assert.strictEqual(F.importSave(null).ok, false, 'null 应拒绝');
  // 合法 base64 但不是存档
  const junk = Buffer.from(JSON.stringify({ hello: 'world' })).toString('base64');
  assert.strictEqual(F.importSave(junk).ok, false, '非存档内容应拒绝');

  // 存档摘要
  const sum = F.saveSummary(s);
  assert.strictEqual(sum.coin, 54321);
  assert.strictEqual(sum.land, 9);

  // ========== 图鉴奖励 ==========
  s = fresh();
  assert.strictEqual(F.codexRewardReady(s, 'crop'), false, '初始作物图鉴未集齐');
  assert.strictEqual(F.claimCodexReward(s, 'crop').ok, false, '未集齐不能领');

  // 集齐所有作物
  Object.keys(F.CROPS).forEach((id) => { F.unlockCodex(s, 'crop', id); });
  assert.strictEqual(F.codexRewardReady(s, 'crop'), true, '集齐后应可领');
  const coinB4Codex = s.coin;
  const tokenB4Codex = s.token;
  assert.strictEqual(F.claimCodexReward(s, 'crop').ok, true, '应能领取作物图鉴奖励');
  assert.strictEqual(s.coin, coinB4Codex + F.CODEX_REWARDS.crop.coin, '应发放金币');
  assert.strictEqual(s.token, tokenB4Codex + F.CODEX_REWARDS.crop.token, '应发放 Token');
  assert.strictEqual(F.claimCodexReward(s, 'crop').ok, false, '不能重复领');

  // 全部集齐
  s = fresh();
  Object.keys(F.CROPS).forEach((id) => F.unlockCodex(s, 'crop', id));
  Object.keys(F.PETS).forEach((id) => F.unlockCodex(s, 'pet', id));
  F.EGG_POOL.forEach((e) => F.unlockCodex(s, 'egg', e.key));
  F.RECIPES.forEach((r) => F.unlockCodex(s, 'recipe', r.id));
  assert.strictEqual(F.codexRewardReady(s, 'all'), true, '全部集齐应可领');
  assert.strictEqual(F.claimCodexReward(s, 'all').ok, true, '应能领取全图鉴奖励');

  // ========== 换季检测 ==========
  s = fresh();
  // 首次调用只记录，不提示
  const first = F.checkSeasonChange(s);
  assert.strictEqual(first, null, '首次不应提示换季');
  assert.ok(s.lastSeason, '应记录当前季节');
  // 同季再调不提示
  assert.strictEqual(F.checkSeasonChange(s), null, '同季不应重复提示');
  // 手动改成别的季节，应检测到变化
  const cur = s.lastSeason;
  s.lastSeason = cur === 'spring' ? 'summer' : 'spring';
  const changed = F.checkSeasonChange(s);
  assert.ok(changed, '跨季应检测到');
  assert.ok(changed.from && changed.to, '应包含前后季节');
  assert.strictEqual(s.lastSeason, cur, '应更新为新季节');

  // ========== 离线收益防重复（旧存档残留） ==========
  // 场景：旧存档里 offline 混进了作物金币，同时地里还有作物
  // 新设计下，合法条目必须带 type；旧的纯文本作物条目会被过滤掉
  s = fresh();
  s.coin = 1000;
  s.plots[0] = { soil: 'normal', crop: 'carrot', plantedAt: now - 600000 };
  s.plots[1] = { soil: 'normal', crop: 'carrot', plantedAt: now - 600000 };
  const cropFull = F.sellOf(s.plots[0], s, 0) + F.sellOf(s.plots[1], s, 1);
  s.offline = {
    items: [
      { icon: '🌾', text: '2 块地的作物成熟', coin: Math.round(cropFull * 0.5), token: 0 },  // 旧格式，无 type
      { icon: '🐣', text: '小鸡打工回来', coin: 30, token: 0 },
    ],
    coin: Math.round(cropFull * 0.5) + 30,
    token: 0, awayMs: 600000, rate: 0.5, at: now,
  };
  // 单块基准价（不含连片加成，因为收获时连片会逐块递减）
  const soloStale = fresh();
  soloStale.plots[0] = { soil: 'normal', crop: 'carrot', plantedAt: s.plots[0].plantedAt, fertility: 100 };
  const baseSoloStale = F.sellOf(soloStale.plots[0], soloStale, 0);

  const coinStartStale = s.coin;
  // 先收菜（入仓，不给钱）
  F.harvest(s, 0);
  F.harvest(s, 1);
  const afterHarvest = s.coin;
  assert.strictEqual(afterHarvest, coinStartStale, '收获入仓，金币不变');
  assert.strictEqual(F.storeUsed(s), 2, '两块地应入仓 2 份');
  // 再领离线：旧的作物条目应被过滤，只发宠物 30
  F.claimOffline(s);
  assert.strictEqual(s.coin - afterHarvest, 30,
    '旧存档的作物条目应被过滤，只发宠物收益：实际 ' + (s.coin - afterHarvest));
  // 卖出仓库的 2 份作物
  const coinB4StaleSell = s.coin;
  F.sellAllStore(s);
  const soldStale = s.coin - coinB4StaleSell;
  assert.ok(soldStale >= baseSoloStale * 2,
    '卖出应至少为 2 份单块基础：' + soldStale + ' vs ' + (baseSoloStale * 2));
  assert.ok(soldStale <= Math.round(baseSoloStale * 2.6 * 1.35) * 2,
    '卖出不应超过极品+满连片上限：' + soldStale);

  // 只有旧格式作物条目时，应拒绝领取
  s = fresh();
  s.coin = 500;
  s.offline = {
    items: [{ icon: '🌾', text: '3 块地的作物已成熟（等你来收）', coin: 99, token: 0, keep: true }],
    coin: 99, token: 0, awayMs: 600000, rate: 0.5, at: now,
  };
  const coinB4PureCrop = s.coin;
  const rPureCrop = F.claimOffline(s);
  assert.strictEqual(rPureCrop.ok, false, '只有旧作物条目时应拒绝领取');
  assert.strictEqual(s.coin, coinB4PureCrop, '拒绝时不应发钱');

  // 带 type 的合法作物条目应正常发放（新格式）
  s = fresh();
  s.coin = 500;
  s.offline = {
    items: [
      { type: 'crop', icon: '🌾', text: '自动收获 2 块地', coin: 50, token: 0 },
      { type: 'pet', icon: '🐣', text: '小鸡打工回来', coin: 30, token: 1 },
    ],
    coin: 80, token: 1, awayMs: 600000, rate: 0.5, at: now,
  };
  const coinB4New = s.coin;
  assert.strictEqual(F.claimOffline(s).ok, true, '新格式应能正常领取');
  assert.strictEqual(s.coin - coinB4New, 80, '新格式应发全部 80 金币');

  // ========== 健壮性：非法数据不崩溃 ==========
  s = fresh();
  s.plots[0] = { soil: 'normal', crop: 'NOT_A_CROP', plantedAt: now };
  // 不应抛异常
  assert.strictEqual(F.sellOf(s.plots[0], s), 0, '非法作物售价应为 0');
  assert.strictEqual(F.cropReady(s.plots[0], s), false, '非法作物永远不成熟');
  assert.strictEqual(F.cropProgress(s.plots[0], s), 0, '非法作物进度为 0');
  assert.ok(!isFinite(F.growMsOf(s.plots[0], s)), '非法作物成长时间为 Infinity');
  // 收获也应安全失败
  assert.strictEqual(F.harvest(s, 0).ok, false, '非法作物不能收获');

  // 非法土壤回退到普通土地
  s = fresh();
  s.plots[0] = { soil: 'NOT_A_SOIL', crop: 'carrot', plantedAt: now };
  assert.ok(F.sellOf(s.plots[0], s) > 0, '非法土壤应回退为普通土地，仍能算出售价');

  // 缺失 crop 字段
  s = fresh();
  s.plots[0] = { soil: 'normal', plantedAt: now };
  assert.strictEqual(F.sellOf(s.plots[0], s), 0, '缺 crop 字段应为 0');
  assert.strictEqual(F.cropReady(s.plots[0], s), false);

  // ========== 时间回拨保护 ==========
  s = fresh();
  F.plant(s, 0, 'carrot');
  s.lastSeen = now + 3600000;   // lastSeen 在未来
  assert.strictEqual(F.settleOffline(s), null, '时间回拨时不结算');
  assert.strictEqual(s.lastSeen, now, 'lastSeen 应被修正为当前时间');
  // 修正后正常离线应能触发
  now += 10 * 60000;
  const afterFix = F.settleOffline(s);
  assert.ok(afterFix, '修正后离线应能正常结算');
  assert.ok(afterFix.coin > 0, '应有收益');

  // ========== 数值平衡 ==========
  // 同等级「一次性普通作物」收益不应倒挂（可重复/稀有作物模型不同，单独校验）
  const byLevel = {};
  Object.keys(F.CROPS).forEach((id) => {
    const c = F.CROPS[id];
    if (c.regrow > 0 || c.rarity) return;   // 跳过特殊作物
    const rate = (c.sell - c.cost) / (c.growMs / 60000);
    if (!byLevel[c.level]) byLevel[c.level] = [];
    byLevel[c.level].push({ id, name: c.name, rate });
  });
  Object.keys(byLevel).forEach((lv) => {
    const arr = byLevel[lv];
    if (arr.length < 2) return;
    const max = Math.max(...arr.map((x) => x.rate));
    const min = Math.min(...arr.map((x) => x.rate));
    assert.ok(min >= max * 0.7,
      'Lv.' + lv + ' 一次性作物收益差距过大：' + min.toFixed(0) + ' vs ' + max.toFixed(0));
  });

  // 可重复收获作物：总收益（含多轮）应高于同等级一次性作物
  Object.keys(F.CROPS).forEach((id) => {
    const c = F.CROPS[id];
    if (!c.regrow) return;
    // 总产出 = 首轮 + (regrow-1) 轮后续
    const totalGain = c.sell * c.regrow - c.cost;
    const totalTime = c.growMs + c.regrowMs * (c.regrow - 1);
    const rate = totalGain / (totalTime / 60000);
    assert.ok(rate > 0, c.name + ' 重复收获应有正收益');
    assert.ok(c.regrowMs < c.growMs, c.name + ' 后续轮次应比首轮快');
  });

  // 每个等级都应该比上一等级有提升（按该等级最高收益作物比）
  const levelBest = {};
  Object.keys(F.CROPS).forEach((id) => {
    const c = F.CROPS[id];
    const rate = c.regrow > 0
      ? (c.sell * c.regrow - c.cost) / ((c.growMs + c.regrowMs * (c.regrow - 1)) / 60000)
      : (c.sell - c.cost) / (c.growMs / 60000);
    if (!levelBest[c.level] || rate > levelBest[c.level]) levelBest[c.level] = rate;
  });
  const levels = Object.keys(levelBest).map(Number).sort((a, b) => a - b);
  for (let i = 1; i < levels.length; i++) {
    const prev = levels[i - 1], cur = levels[i];
    assert.ok(levelBest[cur] > levelBest[prev],
      'Lv.' + cur + ' 最高收益(' + levelBest[cur].toFixed(0) + ') 应高于 Lv.' + prev + '(' + levelBest[prev].toFixed(0) + ')');
  }

  // 管家最后一级的收益提升应足够吸引（>= 30%）
  s = fresh();
  s.model = 7;
  const yieldLv7 = F.modelYield(s);
  s.model = 8;
  const yieldLv8 = F.modelYield(s);
  assert.ok(yieldLv8 / yieldLv7 >= 1.3,
    'Lv.8 相对 Lv.7 收益提升应 >= 30%，实际 ' + ((yieldLv8 / yieldLv7 - 1) * 100).toFixed(0) + '%');
  // 最后一级成本不应过高（<= 100 Token）
  assert.ok(F.MODELS[8].cost <= 100, 'Lv.8 升级成本应 <= 100 Token，实际 ' + F.MODELS[8].cost);

  // ========== 作物品质 ==========
  assert.strictEqual(F.QUALITY_ORDER.length, 4, '应有 4 档品质');
  // 权重总和应为 100
  const qWeights = F.QUALITY_ORDER.reduce((s2, k) => s2 + F.QUALITIES[k].weight, 0);
  assert.strictEqual(qWeights, 100, '品质权重总和应为 100');
  // 品质倍率递增
  for (let i = 1; i < F.QUALITY_ORDER.length; i++) {
    const prev = F.QUALITIES[F.QUALITY_ORDER[i - 1]];
    const cur = F.QUALITIES[F.QUALITY_ORDER[i]];
    assert.ok(cur.mul > prev.mul, cur.name + ' 倍率应高于 ' + prev.name);
  }
  // 肥力影响品质分布：高肥力出好品质更多
  let highGood = 0, lowGood = 0;
  for (let i = 0; i < 3000; i++) {
    if (F.rollQuality(100) !== 'normal') highGood++;
    if (F.rollQuality(0) !== 'normal') lowGood++;
  }
  assert.ok(highGood > lowGood, '肥力高时好品质应更多：' + highGood + ' vs ' + lowGood);

  // ========== 每日订单 ==========
  s = fresh();
  s.model = 5;
  const orders = F.rollOrders(s);
  assert.strictEqual(orders.list.length, 3, '每天应有 3 个订单');
  // 同一天应稳定
  const orders2 = F.rollOrders(s);
  assert.deepStrictEqual(orders.list.map((o) => o.id), orders2.list.map((o) => o.id), '同一天订单应稳定');
  // 每个订单字段完整
  orders.list.forEach((o) => {
    assert.ok(F.CROPS[o.crop], '订单作物应有效：' + o.crop);
    assert.ok(o.qty > 0, '订单数量应为正');
    assert.ok(o.reward > 0, '订单奖励应为正');
    assert.ok(o.qty <= 10, '订单数量不应超过 10：' + o.qty);
  });
  // 订单不应都是同一个作物
  const uniqueCrops = new Set(orders.list.map((o) => o.crop));
  assert.ok(uniqueCrops.size >= 2, '订单应有至少 2 种不同作物，实际 ' + uniqueCrops.size);

  // 交付订单：仓库不够时应失败
  s = fresh();
  const o0 = F.rollOrders(s).list[0];
  assert.strictEqual(F.deliverOrder(s, o0.id).ok, false, '仓库不够不能交付');
  // 给足仓库后应能交付
  s.store[o0.crop] = o0.qty + 2;
  const coinB4Order = s.coin;
  const orderRes = F.deliverOrder(s, o0.id);
  assert.strictEqual(orderRes.ok, true, '仓库足够应能交付：' + orderRes.msg);
  assert.ok(s.coin > coinB4Order, '交付应得金币');
  assert.strictEqual(s.store[o0.crop], 2, '应从仓库扣掉订单数量');
  assert.strictEqual(F.deliverOrder(s, o0.id).ok, false, '同一订单不能重复交付');

  // ========== 天气预报 ==========
  const fc = F.forecast(3);
  assert.strictEqual(fc.length, 3, '应预报 3 天');
  fc.forEach((f, i) => {
    assert.ok(f.weather && f.weather.key, '第 ' + (i + 1) + ' 天应有天气');
    assert.ok(f.label, '应有日期标签');
    assert.ok(f.season, '应有季节信息');
  });
  // 预报应与实际天气一致（明天的预报 = 明天的实际天气）
  const tomorrow = new Date(Date.now() + 86400000);
  const tSeason = F.currentSeason(tomorrow.getTime());
  const tWeather = F.weatherFor(tomorrow.toDateString(), tSeason);
  assert.strictEqual(fc[0].weather.key, tWeather.key, '明天的预报应与实际天气一致');

  // ========== 土地连片加成 ==========
  s = fresh();
  s.model = 5;
  s.coin = 99999;
  s.land = 8;
  s.plotCols = 8;   // 8 列布局：索引 0,1,2,3 是同一行
  while (s.plots.length < 8) s.plots.push({ soil: 'normal', crop: null, plantedAt: 0, fertility: 100 });

  F.plant(s, 0, 'carrot');
  F.plant(s, 1, 'carrot');
  F.plant(s, 2, 'carrot');
  assert.strictEqual(F.clusterSize(s, 0), 3, '三块相连应算 3 块');
  assert.strictEqual(F.clusterBonus(s, 0).mul, 1.2, '3 连片倍率应为 1.2');

  F.plant(s, 3, 'carrot');
  assert.strictEqual(F.clusterSize(s, 0), 4, '四块相连应算 4 块');
  assert.strictEqual(F.clusterBonus(s, 0).mul, 1.35, '4 连片倍率应为 1.35');

  // 隔离的地块没有加成（用同一种作物，排除价格差异）
  F.plant(s, 6, 'carrot');
  assert.strictEqual(F.clusterSize(s, 6), 1, '隔离地块应算 1 块');
  assert.strictEqual(F.clusterBonus(s, 6).mul, 1, '单块无加成');

  // 同种作物：连片收益应高于单块
  const clusterSell = F.sellOf(s.plots[0], s, 0);
  const singleSell = F.sellOf(s.plots[6], s, 6);
  assert.ok(clusterSell > singleSell, '连片收益应高于单块：' + clusterSell + ' vs ' + singleSell);

  // 列数变化会影响相邻关系
  s.plotCols = 4;
  // 4 列时索引 0 和 4 上下相邻
  F.plant(s, 4, 'carrot');
  assert.ok(F.clusterSize(s, 0) >= 4, '4 列布局下索引 4 应与索引 0 相邻');

  // ========== 作物杂交 ==========
  assert.ok(F.HYBRIDS.length >= 3, '应有至少 3 个杂交品种');
  F.HYBRIDS.forEach((h) => {
    assert.ok(h.parents.length === 2, h.name + ' 应有两个亲本');
    h.parents.forEach((pid) => assert.ok(F.CROPS[pid], h.name + ' 亲本应存在：' + pid));
    assert.ok(h.sell > 0, h.name + ' 应有售价');
    assert.ok(h.level > 0, h.name + ' 应有等级要求');
  });

  // 仓库不够时不能杂交
  s = fresh();
  s.model = 5;
  const hy = F.HYBRIDS[0];
  assert.strictEqual(F.crossBreed(s, hy.parents[0], hy.parents[1]).ok, false, '缺原料不能杂交');
  // 给足原料
  s.store[hy.parents[0]] = 1;
  s.store[hy.parents[1]] = 1;
  const crossRes = F.crossBreed(s, hy.parents[0], hy.parents[1]);
  assert.strictEqual(crossRes.ok, true, '原料足够应能杂交：' + crossRes.msg);
  assert.strictEqual(F.hasHybrid(s, hy.id), true, '杂交后应解锁新品种');
  assert.ok(F.CROPS[hy.id], '杂交品种应注册进作物表');
  // 亲本应被消耗
  assert.strictEqual(F.storeCount(s, hy.parents[0]), 0, '应消耗亲本 A');
  assert.strictEqual(F.storeCount(s, hy.parents[1]), 0, '应消耗亲本 B');
  // 不能重复解锁
  s.store[hy.parents[0]] = 1;
  s.store[hy.parents[1]] = 1;
  assert.strictEqual(F.crossBreed(s, hy.parents[0], hy.parents[1]).ok, false, '不能重复杂交同一品种');

  // 杂交品种能种、能收
  s.coin = 99999;
  s.land = 4;
  while (s.plots.length < 4) s.plots.push({ soil: 'normal', crop: null, plantedAt: 0, fertility: 100 });
  assert.strictEqual(F.plant(s, 0, hy.id).ok, true, '杂交品种应能种植');
  s.plots[0].plantedAt = now - 999999;
  assert.strictEqual(F.cropReady(s.plots[0], s), true, '杂交品种应能成熟');
  assert.strictEqual(F.harvest(s, 0).ok, true, '杂交品种应能收获');

  // ========== 季节活动 ==========
  const seEv = F.currentEvent(s);
  assert.ok(seEv, '当前季节应有活动');
  assert.ok(seEv.name && seEv.desc, '活动应有名称和描述');
  assert.ok(seEv.goal > 0, '活动应有目标');
  assert.ok(seEv.reward.coin > 0, '活动应有金币奖励');
  // 未完成时不能领
  if (!seEv.done) {
    assert.strictEqual(F.claimEvent(s).ok, false, '未完成不能领活动奖励');
  }
  // 完成后再领
  s.stats[seEv.stat] = (s.eventBase ? s.eventBase.base : 0) + seEv.goal;
  const evNow = F.currentEvent(s);
  assert.strictEqual(evNow.done, true, '达成目标后应标记完成');
  const coinB4Ev = s.coin;
  const evRes = F.claimEvent(s);
  assert.strictEqual(evRes.ok, true, '完成后应能领取：' + evRes.msg);
  assert.ok(s.coin > coinB4Ev, '领取后金币应增加');
  assert.strictEqual(F.claimEvent(s).ok, false, '同一活动不能重复领');

  // ========== 仓库容量 ==========
  s = fresh();
  assert.strictEqual(F.storeCapacity(s), F.STORE_BASE_CAP, '初始容量应为基准值');
  assert.strictEqual(F.storeUsed(s), 0, '初始仓库应为空');
  assert.strictEqual(F.storeFree(s), F.STORE_BASE_CAP, '初始空余应为满容量');

  // 升级扩容
  const upCost = F.storeUpgradeCost(s);
  assert.ok(upCost > 0, '应有升级费用');
  assert.strictEqual(F.upgradeStore(s).ok, false, '金币不够不能升级');
  s.coin = upCost;
  assert.strictEqual(F.upgradeStore(s).ok, true, '金币够应能升级');
  assert.strictEqual(F.storeCapacity(s), F.STORE_BASE_CAP + F.STORE_CAP_STEP, '升级后容量应增加');

  // 入库到满
  s = fresh();
  const cap = F.storeCapacity(s);
  const putFull = F.addToStoreWithQuality(s, 'carrot', cap + 10, 'normal', 20);
  assert.strictEqual(putFull.added, cap, '应只装入容量上限');
  assert.strictEqual(putFull.overflow, 10, '超出的部分应标记为溢出');
  assert.strictEqual(F.storeUsed(s), cap, '仓库应正好装满');
  assert.strictEqual(F.storeFree(s), 0, '满仓后没有空余');

  // ========== 仓库出售 ==========
  s = fresh();
  F.addToStoreWithQuality(s, 'carrot', 5, 'normal', 20);
  F.addToStoreWithQuality(s, 'carrot', 3, 'perfect', 52);
  assert.strictEqual(F.storeCount(s, 'carrot'), 8, '应能累加同种作物');
  // 卖 1 个（应优先卖低品质）
  const coinB4S1 = s.coin;
  F.sellFromStore(s, 'carrot', 1);
  assert.strictEqual(s.coin - coinB4S1, 20, '应优先卖普通品质（20 金币）');
  // 卖全部
  const coinB4S2 = s.coin;
  const sellAllR = F.sellFromStore(s, 'carrot', 0);
  assert.strictEqual(sellAllR.ok, true, '全卖应成功');
  assert.strictEqual(F.storeCount(s, 'carrot'), 0, '卖完仓库应清空');
  assert.ok(s.coin - coinB4S2 > 0, '全卖应得金币');

  // ========== 种子 ==========
  s = fresh();
  s.model = 3;
  assert.strictEqual(F.seedTotal(s), 0, '初始没有种子');
  assert.strictEqual(F.extractSeed(s, 'carrot', 'normal').ok, false, '仓库没货不能提种');
  F.addToStoreWithQuality(s, 'carrot', F.SEED_EXTRACT_COST, 'normal', 20);
  assert.strictEqual(F.extractSeed(s, 'carrot', 'normal').ok, true, '够 3 个应能提种');
  assert.strictEqual(F.seedTotal(s), 1, '应得到 1 颗种子');
  assert.strictEqual(F.storeCount(s, 'carrot'), 0, '提种应消耗 3 个作物');

  // 用种子种植（不花金币）
  s.coin = 0;
  const coinB4SeedPlant = s.coin;
  const seedPlantRes = F.plantWithSeed(s, 0, 'carrot', 'normal');
  assert.strictEqual(seedPlantRes.ok, true, '应能用种子种植：' + seedPlantRes.msg);
  assert.strictEqual(s.coin, coinB4SeedPlant, '用种子种植不花金币');
  assert.strictEqual(F.seedTotal(s), 0, '种下后种子应消耗');

  // 基因提纯
  s = fresh();
  s.seeds[F.seedKey('carrot', 'normal')] = { crop: 'carrot', quality: 'normal', n: 2, gene: 0 };
  assert.strictEqual(F.upgradeGene(s, 'carrot', 'normal').ok, true, '2 颗种子应能提纯');
  assert.strictEqual(s.seeds[F.seedKey('carrot', 'normal')].gene, 1, '基因应升到 1 级');
  assert.ok(F.geneBonus(1) > 1, '基因应有产量加成');
  assert.ok(F.geneBonus(3) > F.geneBonus(1), '基因越高加成越大');
  assert.strictEqual(F.upgradeGene(s, 'carrot', 'normal').ok, false, '种子不够不能继续提纯');

  // ========== 随机事件 ==========
  assert.ok(F.RANDOM_EVENTS.length >= 5, '应有至少 5 个随机事件');
  F.RANDOM_EVENTS.forEach((e) => {
    assert.ok(e.name && e.desc, '事件应有名称和描述');
    assert.ok(e.choices.length >= 1, e.name + ' 应至少有一个选项');
    e.choices.forEach((c) => assert.ok(c.text, e.name + ' 的选项应有文字'));
  });

  // 处理事件：选无副作用的选项
  s = fresh();
  s.coin = 99999;
  const noneEv = F.RANDOM_EVENTS.find((e) => e.choices.some((c) => c.effect === 'none'));
  const noneIdx = noneEv.choices.findIndex((c) => c.effect === 'none');
  const evRes2 = F.resolveEvent(s, noneEv.id, noneIdx);
  assert.strictEqual(evRes2.ok, true, '应能处理事件：' + evRes2.msg);

  // 金币不够时不能选付费选项
  s = fresh();
  s.coin = 0;
  const costEv = F.RANDOM_EVENTS.find((e) => e.choices.some((c) => c.cost));
  if (costEv) {
    const costIdx = costEv.choices.findIndex((c) => c.cost);
    assert.strictEqual(F.resolveEvent(s, costEv.id, costIdx).ok, false, '金币不够不能选付费选项');
  }

  // ========== 节日 ==========
  assert.ok(Object.keys(F.FESTIVALS).length >= 3, '应有至少 3 个节日');
  const fest = F.todayFestival();
  if (fest) {
    s = fresh();
    const coinB4Fest = s.coin;
    const festRes = F.claimFestival(s);
    assert.strictEqual(festRes.ok, true, '节日应能领取：' + festRes.msg);
    assert.ok(s.coin > coinB4Fest, '领节日应得金币');
    assert.strictEqual(F.claimFestival(s).ok, false, '同一天不能重复领节日');
  }

  // ========== 隐藏内容 ==========
  assert.ok(F.SECRETS.length >= 3, '应有至少 3 个隐藏内容');
  s = fresh();
  const st0 = F.secretStatus(s);
  assert.strictEqual(st0.length, F.SECRETS.length, '隐藏内容状态应完整');
  assert.ok(st0.every((x) => !x.found), '初始应全部未发现');
  assert.ok(st0.every((x) => x.hint), '未发现时应显示提示');
  // 满足条件后应能解锁（黄金苹果：收获 1000 次）
  s.stats.harvests = 1000;
  const found = F.checkSecrets(s);
  assert.ok(found.length > 0, '满足条件应解锁隐藏内容');
  assert.ok(F.secretStatus(s).some((x) => x.found), '解锁后状态应更新');

  // ========== 兑换商店（每日刷新） ==========
  assert.ok(F.EXCHANGE_POOL.length >= 6, '兑换模板池应有至少 6 项');
  s = fresh();
  s.model = 5;
  const shop = F.rollShop(s);
  assert.strictEqual(shop.list.length, 4, '每天应上架 4 件商品');
  // 同一天应稳定
  const shop2 = F.rollShop(s);
  assert.deepStrictEqual(shop.list.map((x) => x.uid), shop2.list.map((x) => x.uid), '同一天商店应稳定');
  // 每件商品字段完整
  shop.list.forEach((it) => {
    assert.ok(it.name && it.icon, '商品应有名称和图标');
    assert.ok(['common', 'rare', 'epic'].includes(it.rarity), '稀有度应合法：' + it.rarity);
    assert.ok(Object.keys(it.need).length >= 1, '商品应有需求');
    Object.keys(it.need).forEach((crop) => {
      assert.ok(F.CROPS[crop], '需求作物应存在：' + crop);
      assert.ok(it.need[crop] > 0, '需求数量应为正');
      assert.ok(it.need[crop] <= 60, '需求数量不应超过 60：' + it.need[crop]);
    });
  });
  // 商品不应重复
  const uids = new Set(shop.list.map((x) => x.uid));
  assert.strictEqual(uids.size, 4, '4 件商品应互不重复');

  // 兑换流程
  const ex0 = shop.list[0];
  assert.strictEqual(F.canExchange(s, ex0.uid).ok, false, '仓库没货不能兑换');
  Object.keys(ex0.need).forEach((crop) => {
    F.addToStoreWithQuality(s, crop, ex0.need[crop], 'normal', 20);
  });
  assert.strictEqual(F.canExchange(s, ex0.uid).ok, true, '材料够了应能兑换');
  const exRes = F.doExchange(s, ex0.uid);
  assert.strictEqual(exRes.ok, true, '兑换应成功：' + exRes.msg);
  Object.keys(ex0.need).forEach((crop) => {
    assert.strictEqual(F.storeCount(s, crop), 0, '兑换应消耗 ' + crop);
  });
  // 同一件商品每天只能买一次
  Object.keys(ex0.need).forEach((crop) => {
    F.addToStoreWithQuality(s, crop, ex0.need[crop], 'normal', 20);
  });
  assert.strictEqual(F.canExchange(s, ex0.uid).ok, false, '同一商品不能重复购买');

  // 不同日期应刷新出不同商品
  const realNow2 = Date.now;
  const days = [];
  for (let d = 0; d < 5; d++) {
    Date.now = () => realNow2() + d * 86400000;
    const sd = F.freshState();
    sd.model = 5;
    days.push(F.rollShop(sd).list.map((x) => x.tplId).sort().join(','));
  }
  Date.now = realNow2;
  const uniqueDays = new Set(days);
  assert.ok(uniqueDays.size >= 3, '5 天里应有至少 3 种不同的商品组合，实际 ' + uniqueDays.size);

  // ========== 浇水照料 ==========
  s = fresh();
  s.model = 3;
  s.coin = 9999;
  assert.ok(F.waterLimit(s) > 0, '应有浇水上限');
  assert.strictEqual(F.waterLeft(s), F.waterLimit(s), '初始剩余应等于上限');

  F.plant(s, 0, 'carrot');
  const readyB4Water = F.cropReadyAt(s.plots[0], s);
  const waterRes = F.waterPlot(s, 0);
  assert.strictEqual(waterRes.ok, true, '应能浇水：' + waterRes.msg);
  const readyAfterWater = F.cropReadyAt(s.plots[0], s);
  assert.ok(readyAfterWater < readyB4Water, '浇水应提前成熟时间');
  assert.strictEqual(s.plots[0].watered, true, '应标记为已浇水');
  assert.strictEqual(F.waterPlot(s, 0).ok, false, '同一块地不能重复浇水');

  // 空地和已成熟不能浇
  F.plant(s, 1, 'carrot');
  growUp(s, 1);
  assert.strictEqual(F.waterPlot(s, 1).ok, false, '已成熟不能浇水');
  assert.strictEqual(F.waterPlot(s, 3).ok, false, '空地不能浇水');

  // 浇水次数会被消耗（非雨天时）
  if (!F.isRainyWeather()) {
    const leftB4 = F.waterLeft(s);
    F.plant(s, 2, 'carrot');
    F.waterPlot(s, 2);
    assert.strictEqual(F.waterLeft(s), leftB4 - 1, '浇水应消耗次数');
  }

  // 浇水次数用完时不能浇
  s = fresh();
  s.model = 3;
  s.coin = 9999;
  s.waterLog = { day: F.today(), used: F.waterLimit(s) };
  assert.strictEqual(F.waterLeft(s), 0, '次数用完应为 0');
  if (!F.isRainyWeather()) {
    F.plant(s, 0, 'carrot');
    assert.strictEqual(F.waterPlot(s, 0).ok, false, '次数用完不能浇水');
  }

  // 一键浇水
  s = fresh();
  s.model = 3;
  s.coin = 9999;
  for (let k = 0; k < 3; k++) F.plant(s, k, 'carrot');
  const waterAllRes = F.waterAll(s);
  assert.strictEqual(waterAllRes.ok, true, '一键浇水应成功：' + waterAllRes.msg);
  assert.strictEqual(s.plots.filter((p) => p.watered).length, 3, '3 块地都应浇水');
  assert.strictEqual(F.waterAll(s).ok, false, '都浇过了不能再浇');

  // ========== 天气影响 ==========
  // 大风不再吹倒作物，只影响产量（通过 weather yield 倍率）
  s = fresh();
  s.model = 3;
  F.plant(s, 0, 'carrot');
  assert.ok(!('blownDown' in s.plots[0]) || s.plots[0].blownDown === false,
    '不应再有吹倒状态');

  // 降雪会暂停露地作物生长，但温室扩建免疫
  s = fresh();
  s.model = 3;
  F.plant(s, 0, 'carrot');
  // 直接测 growthPaused 逻辑：只有在降雪且无温室时才为 true
  const pausedNow = F.growthPaused(s.plots[0], s);
  assert.strictEqual(typeof pausedNow, 'boolean', 'growthPaused 应返回布尔值');
  if (pausedNow) {
    // 当前是降雪天，验证温室免疫
    s.expansions = { greenhouse: Date.now() };
    assert.strictEqual(F.growthPaused(s.plots[0], s), false, '有温室应免疫降雪');
  }

  // 天气影响是确定性的（同一天结果不变）
  s = fresh();
  s.model = 3;
  F.plant(s, 0, 'carrot');
  F.plant(s, 1, 'carrot');
  const fx1 = F.applyWeatherEffects(s);
  const frozen1 = fx1.frozen;
  // 重置后再跑一次
  s.weatherLog = null;
  const fx2 = F.applyWeatherEffects(s);
  assert.strictEqual(frozen1, fx2.frozen, '同一天的天气影响应确定性，实际 ' + frozen1 + ' vs ' + fx2.frozen);

  // 浇水次数固定为 10 次（不随等级提升）
  s = fresh();
  s.model = 1;
  const limitLv1 = F.waterLimit(s);
  s.model = 8;
  const limitLv8 = F.waterLimit(s);
  assert.strictEqual(limitLv1, F.WATER_PER_DAY_BASE, '浇水上限应为固定值');
  assert.strictEqual(limitLv8, limitLv1, '浇水上限不应随管家等级变化');
  assert.strictEqual(limitLv1, 10, '每日浇水应为 10 次');
  // 浇水加速幅度应为 10%
  assert.strictEqual(F.WATER_BOOST, 0.1, '浇水加速应为 10%');

  // ========== 存档恢复：杂交品种 ==========
  // 回归测试：杂交品种是运行时注册进 CROPS 的，
  // 重启后必须由 migrate 恢复，否则地块上的杂交作物会变成非法 id
  s = fresh();
  s.model = 5;
  s.coin = 99999;
  const hy2 = F.HYBRIDS[0];
  // 解锁并清除运行时注册，模拟重启
  s.hybrids = {};
  s.hybrids[hy2.id] = Date.now();
  delete F.CROPS[hy2.id];
  assert.strictEqual(F.CROPS[hy2.id], undefined, '前置条件：品种应已从 CROPS 移除');
  // 走 migrate 恢复
  const restored = F.migrate(JSON.parse(JSON.stringify(s)));
  assert.ok(F.CROPS[hy2.id], 'migrate 后杂交品种应重新注册');
  assert.ok(restored.hybrids[hy2.id], '存档应保留解锁记录');
  // 恢复后能正常种植
  restored.coin = 99999;
  restored.land = 4;
  while (restored.plots.length < 4) restored.plots.push(F.migrate({}).plots[0] || { soil: 'normal', crop: null, plantedAt: 0, fertility: 100 });
  const plantHy = F.plant(restored, 0, hy2.id);
  assert.strictEqual(plantHy.ok, true, '恢复后应能种杂交品种：' + plantHy.msg);

  // ========== 存档恢复：每日杂草 ==========
  // 回归测试：每天应自动长出杂草进回收站
  s = fresh();
  s.lastWeedDay = '';          // 模拟很久没上线
  s.trash = {};
  const withWeeds = F.migrate(JSON.parse(JSON.stringify(s)));
  assert.ok(withWeeds.trash.weed > 0, '加载存档应补算今日杂草，实际 ' + (withWeeds.trash.weed || 0));
  assert.ok(withWeeds.lastWeedDay, '应记录杂草生成日期');
  // 同一天重复加载不应重复长草
  const weedCount = withWeeds.trash.weed;
  const again = F.migrate(JSON.parse(JSON.stringify(withWeeds)));
  assert.strictEqual(again.trash.weed, weedCount, '同一天不应重复生成杂草');

  // ========== 降雪不应完全阻止收获 ==========
  // 回归测试：之前降雪会让 cropReady 永远返回 false，
  // 玩家会卡住一整天无法收获。正确行为是「减速」而非「停止」。
  s = fresh();
  s.model = 3;
  F.plant(s, 0, 'carrot');
  const p0 = s.plots[0];
  const baseMs = F.growMsOf(p0, s);
  const actualMs = F.cropReadyAt(p0, s) - p0.plantedAt;

  if (F.growthPaused(p0, s)) {
    // 降雪：实际时间应是基础时间的 2 倍（减速 50%）
    assert.ok(actualMs > baseMs, '降雪时应变慢：' + actualMs + ' vs ' + baseMs);
    assert.strictEqual(Math.round(actualMs / baseMs), 2, '降雪应恰好减速 50%');
  }
  // 关键：给足时间后一定能成熟（不能永远 false）
  p0.plantedAt = Date.now() - actualMs - 1000;
  assert.strictEqual(F.cropReady(p0, s), true, '降雪时给足时间应能成熟（不能卡死）');
  assert.strictEqual(F.harvest(s, 0).ok, true, '降雪时也应能收获');

  // 温室扩建应免疫降雪减速
  s = fresh();
  s.model = 3;
  s.expansions = { greenhouse: Date.now() };
  F.plant(s, 0, 'carrot');
  const p1 = s.plots[0];
  assert.strictEqual(F.growthPaused(p1, s), false, '有温室应免疫降雪');
  const greenMs = F.cropReadyAt(p1, s) - p1.plantedAt;
  assert.strictEqual(Math.round(greenMs), Math.round(F.growMsOf(p1, s)),
    '有温室时成熟时间应等于基础时间');

  // ========== 肥料恢复肥力 ==========
  // 回归测试：restoreFertility 之前没接到 UI，肥料只能加速不能补肥力
  s = fresh();
  s.fertilizer = 0;
  s.plots[0].fertility = 30;
  assert.strictEqual(F.restoreFertility(s, 0).ok, false, '没有肥料不能补肥力');

  s.fertilizer = 2;
  const fertB4 = s.plots[0].fertility;
  const restRes = F.restoreFertility(s, 0);
  assert.strictEqual(restRes.ok, true, '有肥料应能补肥力：' + restRes.msg);
  assert.ok(s.plots[0].fertility > fertB4,
    '肥力应提升：' + fertB4 + ' → ' + s.plots[0].fertility);
  assert.strictEqual(s.fertilizer, 1, '应消耗 1 份肥料');

  // 肥力满了不能再补
  s.plots[0].fertility = F.FERTILITY_MAX;
  assert.strictEqual(F.restoreFertility(s, 0).ok, false, '肥力已满不能再补');

  // 补肥力后产量应提高
  s = fresh();
  s.model = 3;
  F.plant(s, 0, 'carrot');
  s.plots[0].fertility = 20;
  const lowSell = F.sellOf(s.plots[0], s, 0);
  s.plots[0].fertility = 100;
  const highSell = F.sellOf(s.plots[0], s, 0);
  assert.ok(highSell > lowSell,
    '肥力高时产量应更高：' + lowSell + ' → ' + highSell);

  // ========== 开局作物多样性 ==========
  // 回归测试：Lv.1 只有胡萝卜一种选择，开局太单调。
  // 现在有胡萝卜（快利薄）和土豆（慢利厚），且两者在不同季节各有优势。
  const lv1Crops = Object.keys(F.CROPS).filter((id) => F.CROPS[id].level <= 1 && !F.CROPS[id].rarity);
  assert.ok(lv1Crops.length >= 2, 'Lv.1 应有至少 2 种作物，实际 ' + lv1Crops.length);

  const perMinIn = (id, season) => {
    const c = F.CROPS[id];
    const sb = F.seasonBonusFor(id, season);
    const sell = Math.round(c.sell * sb.mul);
    const grow = (c.growMs / 60000) / sb.speed;
    return (sell - c.cost) / grow;
  };
  // 胡萝卜与土豆应有各自的优势季节
  // 注意：反季售价 ×1.6 但速度 ×0.6，净收益与当季接近；
  // 所以不能断言「当季一定比反季高」，而是验证两者各有相对优势
  const cSpr = perMinIn('carrot', 'spring');   // 胡萝卜当季
  const cAut = perMinIn('carrot', 'autumn');   // 胡萝卜反季
  const pAut = perMinIn('potato', 'autumn');   // 土豆当季
  const pSpr = perMinIn('potato', 'spring');   // 土豆反季

  // 土豆在秋季（当季）应优于胡萝卜在秋季（反季）
  assert.ok(pAut > cAut,
    '土豆秋季当季应优于胡萝卜秋季反季：' + pAut.toFixed(1) + ' vs ' + cAut.toFixed(1));
  // 胡萝卜在春季（当季）应优于土豆在春季（反季）
  assert.ok(cSpr > pSpr,
    '胡萝卜春季当季应优于土豆春季反季：' + cSpr.toFixed(1) + ' vs ' + pSpr.toFixed(1));
  // 两者都不应被对方完全压制（各自至少有一个季节更优）
  assert.ok(Math.min(pAut, pSpr) < Math.max(cSpr, cAut) &&
            Math.min(cSpr, cAut) < Math.max(pAut, pSpr),
    '两种作物应各有优势季节，不能一边倒');

  // ========== 数值倒挂检查 ==========
  // 回归测试：高级内容不应比低级内容更差（成本更低 / 收益更低）

  // 1. 动物：等级越高，成本与收益都应递增
  const petIdList = Object.keys(F.PETS);
  const petStats = petIdList.map((id) => {
    const p = F.PETS[id];
    return { id, name: p.name, level: p.level, cost: p.cost, rate: p.productSell / (p.productMs / 60000) };
  }).sort((a, b) => a.level - b.level || a.cost - b.cost);
  for (let i = 1; i < petStats.length; i++) {
    const prev = petStats[i - 1];
    const cur = petStats[i];
    if (cur.level > prev.level) {
      assert.ok(cur.cost >= prev.cost,
        '动物 ' + cur.name + '(Lv.' + cur.level + ') 成本应不低于 ' + prev.name + '(Lv.' + prev.level + ')');
      assert.ok(cur.rate > prev.rate,
        '动物 ' + cur.name + ' 收益应高于 ' + prev.name + '：' + cur.rate.toFixed(1) + ' vs ' + prev.rate.toFixed(1));
    }
  }

  // 2. 加工：等级越高，每分钟净收益应越高
  const recipeStats = F.RECIPES.map((r) => {
    const matValue = Object.keys(r.need).reduce((a, k) => a + F.CROPS[k].sell * r.need[k], 0);
    const cropLv = Math.max(...Object.keys(r.need).map((k) => F.CROPS[k].level));
    return { name: r.name, lv: cropLv, rate: (r.sell - matValue) / (r.ms / 60000) };
  }).sort((a, b) => a.lv - b.lv);
  for (let i = 1; i < recipeStats.length; i++) {
    const prev = recipeStats[i - 1];
    const cur = recipeStats[i];
    if (cur.lv > prev.lv) {
      assert.ok(cur.rate > prev.rate,
        '配方 ' + cur.name + '(Lv.' + cur.lv + ') 收益应高于 ' + prev.name + '(Lv.' + prev.lv + ')：' +
        cur.rate.toFixed(1) + ' vs ' + prev.rate.toFixed(1));
    }
  }

  console.log('LOGIC OK · 全部断言通过');
} finally {
  Date.now = RealDate;
  Math.random = realRandom;
}
