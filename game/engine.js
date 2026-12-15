// 桌面农场 · 游戏数据与核心逻辑（纯函数，浏览器与 Electron 通用）
(function (root) {
  'use strict';

  const MINUTE = 60000;
  const HOUR = 3600000;
  const SAVE_KEY = 'desktop-farm-save-v1';
  const MAX_PLOTS = 24;
  const START_PLOTS = 4;
  const FEED_COST = 20;

  // ---------- 季节 ----------
  // 按现实月份划分四季；每个季节有「当季作物」（加成）与「反季作物」（减产）
  // ---------- 季节 ----------
  // 游戏内季节：每 3 天换一季，12 天一年（不按真实月份）
  const SEASONS = {
    spring: { name: '春', full: '春天', icon: '🌸', color: '#F8C8D8', tip: '万物生长的季节' },
    summer: { name: '夏', full: '夏天', icon: '☀️', color: '#FFE08A', tip: '阳光充足，作物长得快' },
    autumn: { name: '秋', full: '秋天', icon: '🍂', color: '#F5B571', tip: '丰收的季节' },
    winter: { name: '冬', full: '冬天', icon: '❄️', color: '#C8E4F5', tip: '天寒地冻，只有耐寒作物能长' },
  };
  const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'];

  // ---------- 天气 ----------
  // 每天按日期确定性生成，同一天刷新不会变
  const WEATHERS = {
    sunny:  { name: '晴天', icon: '☀️', desc: '一切正常',        yield: 1.00, speed: 1.00 },
    cloudy: { name: '多云', icon: '⛅', desc: '平平淡淡',        yield: 1.00, speed: 1.00 },
    rain:   { name: '下雨', icon: '🌧️', desc: '作物长得更快',    yield: 1.00, speed: 1.20 },
    wind:   { name: '大风', icon: '🌬️', desc: '收成会少一些',    yield: 0.90, speed: 1.00 },
    drought:{ name: '干旱', icon: '🔥', desc: '产量下降',        yield: 0.75, speed: 0.90 },
    storm:  { name: '暴雨', icon: '⛈️', desc: '产量明显下降',    yield: 0.70, speed: 1.30 },
    snow:   { name: '降雪', icon: '🌨️', desc: '天寒地冻',        yield: 0.85, speed: 0.85 },
  };

  // ---------- 作物 ----------
  // 按净利润/分钟递增
  // season: 当季生长提速，反季售价更高但长得慢
  // regrow: 可重复收获次数（>0 时，收获后不铲除，进入下一轮结果期）
  const CROPS = {
    // 一次性作物（收完要重新种）
    carrot:  { name: '胡萝卜', icon: '🥕', level: 1, cost: 10,   growMs: 0.5 * MINUTE, sell: 18,    color: '#f59e0b', season: 'spring', regrow: 0 },
    corn:    { name: '玉米',   icon: '🌽', level: 2, cost: 24,   growMs: 1.5 * MINUTE, sell: 60,    color: '#eab308', season: 'summer', regrow: 0 },
    tomato:  { name: '番茄',   icon: '🍅', level: 3, cost: 60,   growMs: 4 * MINUTE,   sell: 180,   color: '#ef4444', season: 'summer', regrow: 0 },
    pumpkin: { name: '南瓜',   icon: '🎃', level: 4, cost: 150,  growMs: 10 * MINUTE,  sell: 520,   color: '#f97316', season: 'autumn', regrow: 0 },
    star:    { name: '星星果', icon: '🌟', level: 6, cost: 400,  growMs: 30 * MINUTE,  sell: 2200,  color: '#a855f7', season: 'winter', regrow: 0 },
    strawberry: { name: '草莓',   icon: '🍓', level: 2, cost: 40,   growMs: 2 * MINUTE,   sell: 96,    color: '#e8557a', season: 'spring', regrow: 0 },
    rice:       { name: '水稻',   icon: '🌾', level: 3, cost: 90,   growMs: 5 * MINUTE,   sell: 260,   color: '#d4b062', season: 'summer', regrow: 0 },
    grape:      { name: '葡萄',   icon: '🍇', level: 5, cost: 260,  growMs: 15 * MINUTE,  sell: 940,   color: '#8b5cf6', season: 'autumn', regrow: 0 },
    mushroom:   { name: '蘑菇',   icon: '🍄', level: 5, cost: 220,  growMs: 12 * MINUTE,  sell: 760,   color: '#c2622e', season: 'autumn', regrow: 0 },
    snowpear:   { name: '雪梨',   icon: '🍐', level: 7, cost: 700,  growMs: 45 * MINUTE,  sell: 3600,  color: '#b8e0a8', season: 'winter', regrow: 0 },
    goldmelon:  { name: '金瓜',   icon: '🍈', level: 8, cost: 1500, growMs: 90 * MINUTE,  sell: 7500,  color: '#f0c419', season: 'summer', regrow: 0 },
    rainbow:    { name: '彩虹花', icon: '🌈', level: 8, cost: 2200, growMs: 120 * MINUTE, sell: 11000, color: '#ec4899', season: 'spring', regrow: 0 },

    // 可重复收获作物：种一次能连续收多次，总收益应略高于同等级一次性作物
    // regrow = 可收次数；regrowMs = 每轮重新结果时间（比首轮短）
    eggplant: { name: '茄子',   icon: '🍆', level: 3, cost: 120, growMs: 6 * MINUTE, sell: 172, color: '#7c3aed', season: 'summer', regrow: 4, regrowMs: 3 * MINUTE },
    pepper:   { name: '辣椒',   icon: '🌶️', level: 4, cost: 200, growMs: 8 * MINUTE, sell: 256, color: '#dc2626', season: 'autumn', regrow: 5, regrowMs: 4 * MINUTE },
    bean:     { name: '四季豆', icon: '🫘', level: 5, cost: 320, growMs: 12 * MINUTE, sell: 403, color: '#65a30d', season: 'spring', regrow: 6, regrowMs: 6 * MINUTE },
    coffee:   { name: '咖啡豆', icon: '☕', level: 7, cost: 900, growMs: 40 * MINUTE, sell: 1316, color: '#78350f', season: 'summer', regrow: 8, regrowMs: 18 * MINUTE },
    tea:      { name: '茶树',   icon: '🍵', level: 8, cost: 2500, growMs: 90 * MINUTE, sell: 4075, color: '#166534', season: 'spring', regrow: 10, regrowMs: 40 * MINUTE },
    // 稀有作物：只能在指定季节种，收益远高于普通作物
    crystal:  { name: '水晶果', icon: '💎', level: 6, cost: 1200, growMs: 60 * MINUTE,  sell: 5200,  color: '#38bdf8', season: 'winter', regrow: 0, rarity: 1, seasonLock: 'winter' },
    phoenix:  { name: '凤凰花', icon: '🌺', level: 7, cost: 2800, growMs: 120 * MINUTE, sell: 13000, color: '#f43f5e', season: 'summer', regrow: 0, rarity: 2, seasonLock: 'summer' },
    moonlight:{ name: '月光草', icon: '🌙', level: 8, cost: 5000, growMs: 180 * MINUTE, sell: 26000, color: '#a78bfa', season: 'autumn', regrow: 0, rarity: 3, seasonLock: 'autumn' },
  };

  // ---------- 牧场动物 ----------
  // 动物不是「去打工」，而是持续产出农产品（像 QQ 牧场）
  // product: 产物名  productMs: 产出周期  productSell: 产物卖价
  // 动物心情影响产量；饿肚子会停产
  const PETS = {
    chick: {
      name: '小鸡', icon: '🐣', cost: 200, level: 1,
      product: '鸡蛋', productIcon: '🥚', productMs: 8 * MINUTE, productSell: 45, token: 0,
      desc: '下蛋勤快的小家伙',
    },
    duck: {
      name: '鸭子', icon: '🦆', cost: 350, level: 2,
      product: '鸭蛋', productIcon: '🥚', productMs: 12 * MINUTE, productSell: 80, token: 0,
      desc: '喜欢在池塘边晃悠',
    },
    bunny: {
      name: '兔子', icon: '🐰', cost: 600, level: 2,
      product: '兔毛', productIcon: '🧶', productMs: 18 * MINUTE, productSell: 130, token: 1,
      desc: '毛茸茸的，剪毛很温柔',
    },
    cat: {
      name: '小猫', icon: '🐱', cost: 1500, level: 3,
      product: '猫毛球', productIcon: '🧶', productMs: 25 * MINUTE, productSell: 320, token: 1,
      desc: '掉毛大户，但毛很值钱',
    },
    dog: {
      name: '小狗', icon: '🐶', cost: 2200, level: 4,
      product: '狗毛毡', productIcon: '🧸', productMs: 30 * MINUTE, productSell: 480, token: 2,
      desc: '换毛季能攒一大把',
    },
    sheep: {
      name: '绵羊', icon: '🐑', cost: 5000, level: 5,
      product: '羊毛', productIcon: '🧶', productMs: 45 * MINUTE, productSell: 1100, token: 3,
      desc: '羊毛厚实，剪一次很划算',
    },
    fox: {
      name: '狐狸', icon: '🦊', cost: 4000, level: 5,
      product: '狐绒', productIcon: '🧣', productMs: 40 * MINUTE, productSell: 950, token: 3,
      desc: '绒毛柔软，非常稀有',
    },
    owl: {
      name: '猫头鹰', icon: '🦉', cost: 12000, level: 6,
      product: '羽毛', productIcon: '🪶', productMs: 60 * MINUTE, productSell: 2200, token: 5,
      desc: '换下的羽毛是珍贵材料',
    },
    panda: {
      name: '熊猫', icon: '🐼', cost: 9000, level: 7,
      product: '竹笋', productIcon: '🎋', productMs: 50 * MINUTE, productSell: 2000, token: 5,
      desc: '吃竹子，也帮你种竹子',
    },
    deer: {
      name: '小鹿', icon: '🦌', cost: 20000, level: 7,
      product: '鹿茸', productIcon: '🌿', productMs: 75 * MINUTE, productSell: 3600, token: 8,
      desc: '珍贵药材，要耐心等',
    },
    dragon: {
      name: '小龙', icon: '🐲', cost: 50000, level: 8,
      product: '龙鳞', productIcon: '💎', productMs: 120 * MINUTE, productSell: 8000, token: 16,
      desc: '传说生物，鳞片价值连城',
    },
  };

  // ---------- 土地等级 ----------
  // 借鉴经典 QQ 农场：普通 → 红 → 黑 → 金，产量加成 + 成长提速
  const SOILS = {
    normal: { name: '普通土地', color: '#8b5a2b', yield: 1,   speed: 1,   cost: 0 },
    red:    { name: '红土地',   color: '#b34a3a', yield: 1.5, speed: 1,   cost: 500 },
    black:  { name: '黑土地',   color: '#3a3a3a', yield: 2,   speed: 1.2, cost: 3000 },
    gold:   { name: '金土地',   color: '#c9a227', yield: 3,   speed: 1.4, cost: 15000 },
  };
  const SOIL_ORDER = ['normal', 'red', 'black', 'gold'];

  // 开垦第 n 块地需要的金币（下标 = 地号，1 起）。前 4 块免费，之后约 1.3 倍递增
  const UNLOCK_COSTS = [
    0, 0, 0, 0, 0,
    150, 250, 400, 650, 1000,
    1500, 2200, 3200, 4500, 6200,
    8500, 11500, 15500, 20500, 27000,
    35000, 45000, 58000, 74000, 94000,
  ];

  // ---------- 智能农场管家 ----------
  // 每一级都有多重实际收益，不只是解锁门槛：
  //   yield  作物售价倍率（每次收获立刻体现）
  //   speed  成长提速倍率（熟得更快）
  //   reward 升级瞬间的即时奖励（金币 + Token）
  //   perk   功能性解锁（一键播种 / 自动收获 / 离线加成）
  const MODELS = [
    null,
    {
      name: '初耕', cost: 0,
      yield: 1.00, speed: 1.00, reward: { coin: 0, token: 0 },
      note: '初始管家',
      lore: '刚拿起锄头的新手',
      perks: [],
    },
    {
      name: '知时', cost: 3,
      yield: 1.15, speed: 1.05, reward: { coin: 200, token: 0 },
      note: '解锁玉米',
      lore: '懂得看天时播种',
      perks: ['作物售价 +15%', '成长提速 5%', '升级奖励 200 金币'],
    },
    {
      name: '农师', cost: 6,
      yield: 1.30, speed: 1.10, reward: { coin: 500, token: 0 },
      note: '解锁番茄 · 可领养小猫',
      lore: '能教人种地的老手',
      perks: ['作物售价 +30%', '成长提速 10%', '升级奖励 500 金币'],
    },
    {
      name: '劝农使', cost: 12,
      yield: 1.50, speed: 1.15, reward: { coin: 1200, token: 1 },
      note: '解锁南瓜',
      lore: '奉旨督导一方农事',
      perks: ['作物售价 +50%', '成长提速 15%', '升级奖励 1200 金币 +1 Token', '解锁「一键播种」'],
    },
    {
      name: '司农丞', cost: 22,
      yield: 1.75, speed: 1.20, reward: { coin: 3000, token: 2 },
      note: '可领养狐狸',
      lore: '掌管粮仓的副官',
      perks: ['作物售价 +75%', '成长提速 20%', '升级奖励 3000 金币 +2 Token', '动物产物收益 +25%'],
    },
    {
      name: '司农卿', cost: 40,
      yield: 2.00, speed: 1.25, reward: { coin: 7000, token: 3 },
      note: '解锁星星果',
      lore: '九卿之一，总领天下农政',
      perks: ['作物售价 +100%', '成长提速 25%', '升级奖励 7000 金币 +3 Token', '解锁「自动收获」'],
    },
    {
      name: '大司农', cost: 70,
      yield: 2.30, speed: 1.30, reward: { coin: 15000, token: 5 },
      note: '可领养熊猫',
      lore: '位列三公，执掌国计民生',
      perks: ['作物售价 +130%', '成长提速 30%', '升级奖励 15000 金币 +5 Token', '自动收获更快'],
    },
    {
      // 最后一级：成本降低、收益拉大，让终极目标值得追求
      name: '神农', cost: 90,
      yield: 3.20, speed: 1.55, reward: { coin: 60000, token: 15 },
      note: '终极形态',
      lore: '尝百草、教稼穑的农神',
      perks: ['作物售价 +220%', '成长提速 55%', '升级奖励 6 万金币 +15 Token', '动物产物收益 +50%', '解锁「离线全额结算」'],
    },
  ];

  // 功能性解锁的等级门槛
  const PERK_LEVEL = {
    plantAll: 4,      // 一键播种
    autoHarvest: 6,   // 自动收获
    autoFast: 7,      // 自动收获间隔更短
    offlineFull: 8,   // 离线全额结算
  };

  const JOBS = [
    { id: 'water',   name: '帮邻居浇水', icon: '🚿', ms: 1 * MINUTE, coin: 15 },
    { id: 'deliver', name: '送牛奶',     icon: '🥛', ms: 3 * MINUTE, coin: 52 },
    { id: 'market',  name: '去集市摆摊', icon: '🧺', ms: 8 * MINUTE, coin: 150 },
  ];

  // ---------- 成就 ----------
  // check(s) 返回当前进度，goal 是目标值；达成后可领奖励
  const ACHIEVEMENTS = [
    { id: 'h1',   name: '初次丰收', icon: '🌱', goal: 1,     coin: 50,    token: 0, desc: '收获 1 次',        check: (s) => s.stats.harvests },
    { id: 'h10',  name: '小农',     icon: '🌾', goal: 10,    coin: 200,   token: 1, desc: '收获 10 次',       check: (s) => s.stats.harvests },
    { id: 'h100', name: '老农',     icon: '🏅', goal: 100,   coin: 2000,  token: 5, desc: '收获 100 次',      check: (s) => s.stats.harvests },
    { id: 'e1k',  name: '小有积蓄', icon: '💰', goal: 1000,  coin: 100,   token: 1, desc: '累计赚 1000 金币', check: (s) => s.stats.earned },
    { id: 'e10k', name: '万元户',   icon: '💎', goal: 10000, coin: 1000,  token: 3, desc: '累计赚 1 万金币',  check: (s) => s.stats.earned },
    { id: 'e100k',name: '农场富翁', icon: '👑', goal: 100000,coin: 10000, token: 10,desc: '累计赚 10 万金币', check: (s) => s.stats.earned },
    { id: 'p3',   name: '宠物控',   icon: '🐾', goal: 3,     coin: 500,   token: 2, desc: '领养 3 只宠物',    check: (s) => s.stats.adopted },
    { id: 'p5',   name: '动物园',   icon: '🦁', goal: 5,     coin: 3000,  token: 6, desc: '领养全部 5 只宠物', check: (s) => s.stats.adopted },
    { id: 'l12',  name: '大地主',   icon: '🗺️', goal: 12,    coin: 1500,  token: 3, desc: '开垦 12 块地',     check: (s) => s.land },
    { id: 'l24',  name: '农场主',   icon: '🏰', goal: 24,    coin: 20000, token: 15,desc: '开垦全部 24 块地', check: (s) => s.land },
    { id: 'soilR',name: '红土初体验',icon: '🟥', goal: 1,    coin: 300,   token: 1, desc: '拥有 1 块红土地',  check: (s) => s.plots.filter((p) => p.soil === 'red').length },
    { id: 'soilB',name: '黑土专家', icon: '⬛', goal: 1,     coin: 2000,  token: 3, desc: '拥有 1 块黑土地',  check: (s) => s.plots.filter((p) => p.soil === 'black').length },
    { id: 'soilG',name: '金光闪闪', icon: '🟨', goal: 1,     coin: 8000,  token: 8, desc: '拥有 1 块金土地',  check: (s) => s.plots.filter((p) => p.soil === 'gold').length },
    { id: 'j50',  name: '打工达人', icon: '💼', goal: 50,    coin: 1500,  token: 4, desc: '打工 50 次',       check: (s) => s.stats.jobs },
    { id: 'm8',   name: '金牌管家', icon: '🤖', goal: 8,     coin: 5000,  token: 10,desc: '管家升到 8 级',    check: (s) => s.model },
    { id: 't100', name: 'Token 富翁',icon: '⚡', goal: 100,  coin: 3000,  token: 0, desc: '持有 100 Token',   check: (s) => s.token },
  ];

  // ---------- 每日任务 ----------
  // 每天按日期确定性地生成 3 个任务，进度存进 state.quests
  const QUEST_POOL = [
    { id: 'harvest', name: '收获 {n} 次作物', icon: '🌾', n: 8,  coin: 120, token: 0, stat: 'harvests' },
    { id: 'work',    name: '完成 {n} 次工作', icon: '💼', n: 2,  coin: 80,  token: 1, stat: 'jobs' },
    { id: 'pet',     name: '派宠物打工 {n} 次', icon: '🐾', n: 1, coin: 100, token: 0, stat: 'petJobs' },
    { id: 'plant',   name: '种下 {n} 次作物', icon: '🌱', n: 5,  coin: 90,  token: 0, stat: 'planted' },
    { id: 'soil',    name: '升级 {n} 块土地', icon: '🟫', n: 1,  coin: 200, token: 1, stat: 'soilUps' },
    { id: 'egg',     name: '抽 {n} 次蛋',     icon: '🥚', n: 1,  coin: 150, token: 0, stat: 'eggs' },
  ];

  // ---------- 抽蛋 ----------
  // 期望值刻意低于成本，避免变成刷钱漏洞；乐趣来自波动
  const EGG_COST = 700;
  const EGG_POOL = [
    { key: 'common', name: '普通蛋',   weight: 60, coin: 250,  token: 0, color: '#c9b28a' },
    { key: 'good',   name: '好蛋',     weight: 25, coin: 600,  token: 0, color: '#7cc242' },
    { key: 'rare',   name: '稀有蛋',   weight: 10, coin: 1200, token: 1, color: '#3aa7e0' },
    { key: 'epic',   name: '传说蛋',   weight: 4,  coin: 3000, token: 3, color: '#a855f7' },
    { key: 'myth',   name: '神话蛋',   weight: 1,  coin: 8000, token: 8, color: '#f6b21b' },
  ];

  // ---------- 加工坊 ----------
  // 把收获的作物加工成更值钱的成品，需要消耗原料 + 时间
  // 原料从「仓库」取（收获时自动入仓，也可以直接卖）
  const RECIPES = [
    {
      id: 'juice', name: '胡萝卜汁', icon: '🧃', need: { carrot: 3 }, ms: 1 * MINUTE,
      cost: 30, sell: 130, desc: '3 胡萝卜 → 1 果汁',
    },
    {
      id: 'popcorn', name: '爆米花', icon: '🍿', need: { corn: 3 }, ms: 2 * MINUTE,
      cost: 60, sell: 320, desc: '3 玉米 → 1 爆米花',
    },
    {
      id: 'ketchup', name: '番茄酱', icon: '🥫', need: { tomato: 3 }, ms: 4 * MINUTE,
      cost: 150, sell: 850, desc: '3 番茄 → 1 番茄酱',
    },
    {
      id: 'pie', name: '南瓜派', icon: '🥧', need: { pumpkin: 2 }, ms: 8 * MINUTE,
      cost: 400, sell: 2100, desc: '2 南瓜 → 1 南瓜派',
    },
    {
      id: 'jam', name: '星星果酱', icon: '🍯', need: { star: 2 }, ms: 15 * MINUTE,
      cost: 1000, sell: 6200, desc: '2 星星果 → 1 果酱',
    },
  ];

  // ---------- 皮肤（主题） ----------
  const THEMES = [
    { id: 'classic', name: '经典田园', desc: '默认的绿野暖阳', cost: 0,  sky: '#bfe9ff', ground: '#7cc242', paper: '#fffdf5', ink: '#4a3520', accent: '#4f9a2a' },
    { id: 'sakura',  name: '樱花小径', desc: '粉白柔和',       cost: 0,  sky: '#ffe4ec', ground: '#f7b8c8', paper: '#fffafc', ink: '#5a3d47', accent: '#d96a8a' },
    { id: 'night',   name: '星空农场', desc: '深蓝夜色',       cost: 5,  sky: '#2b3a67', ground: '#3d5a80', paper: '#f4f7fb', ink: '#2f3b52', accent: '#5b7fb5' },
    { id: 'autumn',  name: '秋日丰收', desc: '暖橙金黄',       cost: 5,  sky: '#ffe0b2', ground: '#e08a3c', paper: '#fffaf0', ink: '#5a3d20', accent: '#c96a1e' },
    { id: 'mint',    name: '薄荷清凉', desc: '青绿通透',       cost: 8,  sky: '#d4f5ec', ground: '#5ec4a8', paper: '#f6fffd', ink: '#2f4f47', accent: '#2f9e83' },
    { id: 'neon',    name: '赛博霓虹', desc: '紫青撞色',       cost: 12, sky: '#1a1030', ground: '#5b2a86', paper: '#f7f2ff', ink: '#3a2a55', accent: '#a855f7' },
  ];

  // ---------- 图鉴 ----------
  // 记录每种作物 / 宠物 / 蛋的收集情况
  const CODEX_TYPES = ['crop', 'pet', 'egg', 'recipe'];


  // ---------- 邻居（NPC 农场，模拟经典偷菜） ----------
  // 单机也能有社交感：邻居的农场会自己长东西，你可以去偷；邻居也会偶尔偷你的
  const NEIGHBORS = [
    { id: 'lin',  name: '林小满', avatar: '👩‍🌾', desc: '隔壁的种菜好手', crops: ['carrot', 'corn', 'tomato'] },
    { id: 'zhou', name: '周大叔', avatar: '👨‍🌾', desc: '种了一辈子地', crops: ['corn', 'pumpkin', 'tomato'] },
    { id: 'yu',   name: '于小鱼', avatar: '🧑‍🎨', desc: '爱种花的年轻人', crops: ['carrot', 'tomato', 'star'] },
    { id: 'mao',  name: '猫奶奶', avatar: '👵', desc: '总在晒太阳', crops: ['carrot', 'pumpkin'] },
  ];

  const NEIGHBOR_PLOTS = 4;
  const STEAL_PER_DAY = 3;      // 每天最多偷 3 次
  const HELP_COIN = 40;         // 帮邻居浇水奖励
  const FRIEND_STEPS = [0, 3, 8, 15, 25];   // 好感度等级门槛

  // ---------- 土地肥力 ----------
  // 连续种植同一块地会消耗肥力；轮作（换作物）能恢复
  // fertility: 0-100，满值 100。影响产量。
  const FERTILITY_MAX = 100;
  const FERTILITY_START = 100;
  // 每次收获消耗：同一作物连续种消耗更多
  const FERTILITY_COST_SAME = 12;    // 连续种同一种
  const FERTILITY_COST_DIFF = 5;     // 换了作物
  const FERTILITY_RECOVER = 4;       // 每收获一次其他作物，其他地块自然恢复

  // 肥力对产量的影响：100 → x1.0，0 → x0.5
  function fertilityMul(p) {
    const f = typeof p.fertility === 'number' ? p.fertility : FERTILITY_START;
    return 0.5 + 0.5 * (f / FERTILITY_MAX);
  }

  function emptyPlot() {
    return {
      soil: 'normal',
      crop: null,
      plantedAt: 0,
      fertility: FERTILITY_START,   // 肥力 0-100
      lastCrop: null,               // 上次种的作物（判断是否连作）
      rounds: 0,                    // 可重复收获的轮次
      regrowMode: false,
      watered: false,               // 今天是否浇过水
    };
  }

  function freshState() {
    const st = {
      version: 5,
      coin: 60,
      token: 0,
      model: 1,
      exp: 0,
      land: START_PLOTS,
      plots: [],
      pets: [],
      job: null,
      daily: { day: '', claimed: false },
      stats: { harvests: 0, earned: 0, jobs: 0, adopted: 0, planted: 0, petJobs: 0, soilUps: 0, eggs: 0 },
      quests: { day: '', list: [], claimed: [] },
      achievements: {},   // id -> true（已领取）
      eggLog: [],         // 最近抽到的蛋
      store: {},          // 仓库：作物 id -> 数量（用于加工）
      storeQ: {},         // 带品质的仓库：'crop:quality' -> {crop,quality,n,value}
      storeLevel: 0,      // 仓库等级（容量 = 60 + 50*level）
      seeds: {},          // 种子：'crop:quality' -> {crop,quality,n,gene}
      trash: {},          // 垃圾：type -> 数量
      compost: 0,         // 堆肥点数
      fertilizer: 0,      // 肥料数量
      lastWeedDay: '',    // 上次产生杂草的日期
      expansions: {},     // 已建成的扩建：id -> 时间戳
      challenge: null,    // 每日挑战
      orders: null,       // 每日订单
      hybrids: {},        // 已解锁的杂交品种
      eventBase: null,    // 季节活动统计基线
      eventClaimed: {},   // 已领取的季节活动
      eventLog: null,     // 随机事件记录
      eventBoost: null,   // 事件带来的临时增益
      unlocked: {},       // 已发现的隐藏内容
      shop: null,         // 每日兑换商店
      waterLog: null,     // 浇水记录 {day, used}
      weatherLog: null,   // 天气影响记录 {day, blown, frozen}
      crafting: [],       // 加工中：[{ id, start }]
      made: {},           // 已加工成品：id -> 数量
      theme: 'classic',   // 当前皮肤
      themes: { classic: true },  // 已解锁的皮肤
      codex: { crop: {}, pet: {}, egg: {}, recipe: {} },  // 图鉴收集
      codexReward: {},    // 已领取的图鉴奖励
      lastSeason: '',     // 上次看到的季节（用于换季提示）
      offline: null,      // 待领的离线收益
      neighbors: {},      // 邻居农场状态
      steal: { day: '', count: 0 },   // 今日偷菜次数
      friend: {},         // 好感度：邻居 id -> 点数
      log: [],
      lastSeen: Date.now(),
    };
    for (let i = 0; i < START_PLOTS; i++) st.plots.push(emptyPlot());
    return st;
  }

  function migrate(raw) {
    const out = Object.assign(freshState(), raw || {});

    // 统一 plots 结构：旧存档里可能是 null 或 { crop, plantedAt }
    const src = Array.isArray(raw && raw.plots) ? raw.plots : out.plots;
    out.plots = src.map((p) => {
      if (!p || typeof p !== 'object') return emptyPlot();
      return {
        soil: SOILS[p.soil] ? p.soil : 'normal',
        crop: CROPS[p.crop] ? p.crop : null,
        plantedAt: Number(p.plantedAt) || 0,
        // 新增字段：老存档补默认值
        fertility: typeof p.fertility === 'number' ? p.fertility : FERTILITY_START,
        lastCrop: CROPS[p.lastCrop] ? p.lastCrop : null,
        rounds: Number(p.rounds) || 0,
        regrowMode: !!p.regrowMode,
        watered: !!p.watered,
      };
    });

    // 地块数量以 land 为准，两边对齐
    const want = Math.min(MAX_PLOTS, Math.max(START_PLOTS, Number(raw && raw.land) || out.plots.length || START_PLOTS));
    while (out.plots.length < want) out.plots.push(emptyPlot());
    out.plots.length = want;
    out.land = want;

    out.version = 3;
    if (!Array.isArray(out.pets)) out.pets = [];
    if (!Array.isArray(out.log)) out.log = [];
    if (!Array.isArray(out.eggLog)) out.eggLog = [];
    if (!out.daily) out.daily = { day: '', claimed: false };
    if (!out.achievements || typeof out.achievements !== 'object') out.achievements = {};
    if (!out.quests || typeof out.quests !== 'object') out.quests = { day: '', list: [], claimed: [] };
    if (!Array.isArray(out.quests.list)) out.quests.list = [];
    if (!Array.isArray(out.quests.claimed)) out.quests.claimed = [];
    out.stats = Object.assign(
      { harvests: 0, earned: 0, jobs: 0, adopted: 0, planted: 0, petJobs: 0, soilUps: 0, eggs: 0 },
      out.stats || {}
    );

    // v4 新增：仓库 / 加工 / 皮肤 / 图鉴
    if (!out.store || typeof out.store !== 'object') out.store = {};
    if (!out.storeQ || typeof out.storeQ !== 'object') out.storeQ = {};
    if (typeof out.storeLevel !== 'number') out.storeLevel = 0;
    if (!out.seeds || typeof out.seeds !== 'object') out.seeds = {};
    if (!out.trash || typeof out.trash !== 'object') out.trash = {};
    if (typeof out.compost !== 'number') out.compost = 0;
    if (typeof out.fertilizer !== 'number') out.fertilizer = 0;
    if (typeof out.lastWeedDay !== 'string') out.lastWeedDay = '';
    if (!out.expansions || typeof out.expansions !== 'object') out.expansions = {};
    if (!out.challenge || typeof out.challenge !== 'object') out.challenge = null;
    if (!out.orders || typeof out.orders !== 'object') out.orders = null;
    if (!out.hybrids || typeof out.hybrids !== 'object') out.hybrids = {};
    if (!out.eventBase || typeof out.eventBase !== 'object') out.eventBase = null;
    if (!out.eventClaimed || typeof out.eventClaimed !== 'object') out.eventClaimed = {};
    if (!out.eventLog || typeof out.eventLog !== 'object') out.eventLog = null;
    if (!out.eventBoost || typeof out.eventBoost !== 'object') out.eventBoost = null;
    if (!out.unlocked || typeof out.unlocked !== 'object') out.unlocked = {};
    if (!out.shop || typeof out.shop !== 'object') out.shop = null;
    if (!out.waterLog || typeof out.waterLog !== 'object') out.waterLog = null;
    if (!out.weatherLog || typeof out.weatherLog !== 'object') out.weatherLog = null;
    if (!out.stats.qualities) out.stats.qualities = { normal: 0, fine: 0, great: 0, perfect: 0 };
    if (!Array.isArray(out.crafting)) out.crafting = [];
    if (!out.made || typeof out.made !== 'object') out.made = {};
    if (typeof out.theme !== 'string') out.theme = 'classic';
    if (!out.themes || typeof out.themes !== 'object') out.themes = { classic: true };
    out.themes.classic = true;
    if (!out.codex || typeof out.codex !== 'object') out.codex = { crop: {}, pet: {}, egg: {}, recipe: {} };
    CODEX_TYPES.forEach((t) => { if (!out.codex[t]) out.codex[t] = {}; });
    if (!out.codexReward || typeof out.codexReward !== 'object') out.codexReward = {};
    if (typeof out.lastSeason !== 'string') out.lastSeason = '';
    if (out.offline && (!Array.isArray(out.offline.items) || !out.offline.items.length)) out.offline = null;

    // v5 修复：旧版离线结算的两种遗留问题
    //   a) 作物金币塞进 offline 但作物还在地里 → 收菜后重复领钱
    //   b) 纯提示条目（keep:true）没有金额却占位
    // 统一处理：只保留带合法 type 的条目（crop/pet/job），并按条目重算总额
    if (out.offline && Array.isArray(out.offline.items)) {
      const VALID = { crop: 1, pet: 1, job: 1 };
      const CROP_WORDS = /块地的作物|作物已成熟|作物成熟/;
      out.offline.items = out.offline.items.filter((it) => {
        if (it.type) return !!VALID[it.type];
        if (it.keep === true) return false;                    // 纯提示，丢弃
        if (CROP_WORDS.test(it.text || '')) return false;      // 旧作物条目，丢弃
        return true;
      });
      out.offline.coin = out.offline.items.reduce((sum, it) => sum + (Number(it.coin) || 0), 0);
      out.offline.token = out.offline.items.reduce((sum, it) => sum + (Number(it.token) || 0), 0);
      if (!out.offline.items.length) out.offline = null;
    }

    if (!out.codexReward || typeof out.codexReward !== 'object') out.codexReward = {};
    // v5 新增：邻居
    if (!out.neighbors || typeof out.neighbors !== 'object') out.neighbors = {};
    if (!out.steal || typeof out.steal !== 'object') out.steal = { day: '', count: 0 };
    if (!out.friend || typeof out.friend !== 'object') out.friend = {};
    out.version = 5;

    // 恢复已解锁的杂交品种：把它们重新注册进 CROPS
    // 否则重启后存档里的杂交作物会变成非法 id，地块被清空
    if (out.hybrids && typeof out.hybrids === 'object') {
      Object.keys(out.hybrids).forEach((id) => {
        const h = HYBRIDS.find((x) => x.id === id);
        if (h && !CROPS[id]) CROPS[id] = h;
      });
    }

    // 每天自然长出杂草（进回收站）
    // 放在 migrate 里，这样每次加载存档都会补算漏掉的日期
    const todayKey = new Date(Date.now()).toDateString();
    if (out.lastWeedDay !== todayKey) {
      out.lastWeedDay = todayKey;
      if (!out.trash || typeof out.trash !== 'object') out.trash = {};
      // 1-3 株，用日期做种子保证同一天刷新结果一致
      let wh = 0;
      for (let i = 0; i < todayKey.length; i++) wh = (wh * 31 + todayKey.charCodeAt(i)) >>> 0;
      const weedN = 1 + (wh % 3);
      out.trash.weed = (out.trash.weed || 0) + weedN;
    }

    return out;
  }

  function load() {
    try {
      const raw = root.localStorage.getItem(SAVE_KEY);
      return raw ? migrate(JSON.parse(raw)) : freshState();
    } catch (e) {
      return freshState();
    }
  }

  function save(state) {
    state.lastSeen = Date.now();
    try { root.localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  function log(state, text) {
    state.log.unshift({ t: Date.now(), text: text });
    if (state.log.length > 30) state.log.length = 30;
  }

  // ---------- 派生数据 ----------
  function plotCount(s) { return s.land; }

  function modelDef(s) { return MODELS[s.model] || MODELS[1]; }

  // 管家等级带来的作物售价倍率
  function modelYield(s) { return modelDef(s).yield; }

  // 管家等级带来的成长提速（越大多越快）
  function modelSpeed(s) { return modelDef(s).speed; }

  // 某个功能是否已解锁
  function hasPerk(s, perk) {
    const need = PERK_LEVEL[perk];
    return !!need && s.model >= need;
  }

  function jobBonus(s) {
    if (s.model >= 8) return 1.5;
    if (s.model >= 5) return 1.25;
    return 1;
  }

  function tokenPrice(s) {
    return Math.max(50, 100 - (s.model - 1) * 7);
  }

  function playerLevel(s) {
    return 1 + Math.floor(s.exp / 100);
  }

  function soilOf(p) { return SOILS[p.soil] || SOILS.normal; }

  // 作物定义：非法/缺失的 crop id 返回 null，避免整页渲染崩溃
  function cropOf(p) { return (p && CROPS[p.crop]) || null; }

  // 成长时间 = 作物基础时间 ÷ 土地提速 ÷ 管家提速 ÷ 天气提速 ÷ 季节速度 ÷ 扩建加成
  function growMsOf(p, s) {
    const def = cropOf(p);
    if (!def) return Infinity;
    const soilSpeed = soilOf(p).speed;
    const modelSpd = s ? modelSpeed(s) : 1;
    const weatherSpd = s ? environment(s).speedMul : 1;
    const seasonSpd = s ? seasonBonusFor(p.crop, currentSeason()).speed : 1;
    const expSpd = s ? expansionBonus(s).speed : 1;
    const baseMs = (p.regrowMode && def.regrowMs) ? def.regrowMs : def.growMs;
    return baseMs / soilSpeed / modelSpd / weatherSpd / seasonSpd / expSpd;
  }

  // 售价 = 作物基础价 × 土地产量 × 管家倍率 × 季节 × 天气 × 肥力 × 扩建 × 连片
  // idx 可选：传入地块索引时计算连片加成；不传则自动查找
  function sellOf(p, s, idx) {
    const def = cropOf(p);
    if (!def) return 0;
    const base = def.sell * soilOf(p).yield;
    const envMul = s ? environment(s).yieldMul : 1;
    const seasonMul = s ? seasonBonusFor(p.crop, currentSeason()).mul : 1;
    const fertMul = fertilityMul(p);
    const expMul = s ? expansionBonus(s).yield : 1;
    // 连片加成：相邻同种作物
    let clusterMul = 1;
    if (s && Array.isArray(s.plots)) {
      let i = typeof idx === 'number' ? idx : s.plots.indexOf(p);
      if (i >= 0) clusterMul = clusterBonus(s, i).mul;
    }
    // 种子基因加成
    const geneMul = p.seedGene ? geneBonus(p.seedGene) : 1;
    return Math.round(base * (s ? modelYield(s) : 1) * seasonMul * envMul * fertMul * expMul * clusterMul * geneMul);
  }

  // 成熟时间点：降雪时露地作物需要的时间翻倍（减速 50%，不是完全停止）
  function cropReadyAt(p, s) {
    let total = growMsOf(p, s);
    if (growthPaused(p, s)) total *= 2;
    return p.plantedAt + total;
  }
  function cropReady(p, s) {
    if (!cropOf(p)) return false;
    return Date.now() >= cropReadyAt(p, s);
  }
  function cropProgress(p, s) {
    if (!cropOf(p)) return 0;
    const total = growMsOf(p, s);
    if (!isFinite(total) || total <= 0) return 0;
    return Math.max(0, Math.min(1, (Date.now() - p.plantedAt) / total));
  }

  function nextSoil(soil) {
    const i = SOIL_ORDER.indexOf(soil);
    if (i < 0 || i >= SOIL_ORDER.length - 1) return null;
    return Object.assign({ key: SOIL_ORDER[i + 1] }, SOILS[SOIL_ORDER[i + 1]]);
  }

  function unlockCost(s) {
    if (s.land >= MAX_PLOTS) return 0;
    return UNLOCK_COSTS[s.land + 1] || 0;
  }

  function petMood(pet) {
    const decayed = pet.mood - ((Date.now() - pet.moodAt) / HOUR) * 6;
    return Math.max(0, Math.min(100, decayed));
  }

  function settleMood(pet) {
    pet.mood = petMood(pet);
    pet.moodAt = Date.now();
  }

  // 宠物产出：产出周期到了就能收产物
  function petProductEnd(pet) {
    const def = PETS[pet.id];
    return (pet.lastCollect || 0) + def.productMs;
  }
  function petProductReady(pet) {
    if (!pet.lastCollect) return false;
    const def = PETS[pet.id];
    if (!def) return false;
    return Date.now() >= petProductEnd(pet);
  }
  // 兼容旧接口名
  function petJobEnd(pet) { return petProductEnd(pet); }
  function petWorking(pet) { return false; }
  function petJobDone(pet) { return petProductReady(pet); }

  // 产物价值：受心情和管家加成影响
  function petReward(s, pet) {
    const base = PETS[pet.id];
    if (!base) return { coin: 0, token: 0, name: '', product: '' };
    const moodMul = 0.5 + 0.5 * (petMood(pet) / 100);
    return {
      coin: Math.round(base.productSell * jobBonus(s) * moodMul),
      token: base.token,
      name: base.product,
      product: base.product,
    };
  }

  function jobDone(s) {
    const job = JOBS.find((j) => j.id === s.job.id);
    return Date.now() >= s.job.start + job.ms;
  }
  function jobReward(s) {
    const job = JOBS.find((j) => j.id === s.job.id);
    return Math.round(job.coin * jobBonus(s));
  }

  function ok(msg) { return { ok: true, msg: msg }; }
  function fail(msg) { return { ok: false, msg: msg }; }

  // ---------- 玩家动作 ----------
  function plant(s, i, crop) {
    const def = CROPS[crop];
    if (!def) return fail('没有这种作物');
    const p = s.plots[i];
    if (!p) return fail('这块地还没开垦');
    if (p.crop) return fail('这块地已经有作物了');
    if (s.model < def.level) return fail('管家等级不够，种不了' + def.name);
    // 季节限定作物
    if (def.seasonLock && currentSeason() !== def.seasonLock) {
      const need = SEASONS[def.seasonLock];
      return fail(def.name + '只能在' + need.full + '种植');
    }
    if (s.coin < def.cost) return fail('金币不够');
    s.coin -= def.cost;
    p.crop = crop;
    p.plantedAt = Date.now();
    p.rounds = 0;
    p.regrowMode = false;
    p.watered = false;
    // 肥力提醒
    const fert = typeof p.fertility === 'number' ? p.fertility : FERTILITY_START;
    if (fert < 40) return ok('种下了' + def.name + '（肥力偏低，产量会受影响）');
    return ok('种下了' + def.name);
  }

  function harvest(s, i) {
    const p = s.plots[i];
    if (!p || !p.crop) return fail('这里没有作物');
    if (!cropReady(p, s)) return fail('还没成熟');
    const def = CROPS[p.crop];
    // 品质随机：肥力越高，好品质概率越大
    const fertNow = typeof p.fertility === 'number' ? p.fertility : FERTILITY_START;
    const qualityKey = rollQuality(fertNow);
    const quality = QUALITIES[qualityKey];
    const baseGain = sellOf(p, s, i);
    const unitValue = Math.round(baseGain * quality.mul);

    s.exp += def.level * 8;
    s.stats.harvests += 1;
    // 品质统计
    if (!s.stats.qualities) s.stats.qualities = { normal: 0, fine: 0, great: 0, perfect: 0 };
    s.stats.qualities[qualityKey] = (s.stats.qualities[qualityKey] || 0) + 1;
    unlockCodex(s, 'crop', p.crop);

    // ---- 入库 ----
    // 收获的作物先进仓库（带品质）；仓库满了的部分才自动出售
    const put = addToStoreWithQuality(s, p.crop, 1, qualityKey, unitValue);
    let gain = 0;
    if (put.overflow > 0) {
      gain = unitValue * put.overflow;
      s.coin += gain;
      s.stats.earned += gain;
      s.stats.autoSold = (s.stats.autoSold || 0) + put.overflow;
    }

    // ---- 肥力消耗（自动灌溉可减半） ----
    const wasSame = p.lastCrop === p.crop;
    const fertSave = s ? expansionBonus(s).fertSave : 1;
    const cost = Math.round((wasSame ? FERTILITY_COST_SAME : FERTILITY_COST_DIFF) * fertSave);
    p.fertility = Math.max(0, (typeof p.fertility === 'number' ? p.fertility : FERTILITY_START) - cost);
    p.lastCrop = p.crop;
    // 其他地块自然恢复一点肥力
    s.plots.forEach((other, j) => {
      if (j !== i && other.crop) {
        other.fertility = Math.min(FERTILITY_MAX, (other.fertility || FERTILITY_START) + FERTILITY_RECOVER);
      }
    });

    // 可重复收获作物：收完不铲除，进入下一轮结果期
    const qTag = qualityKey !== 'normal' ? '【' + quality.name + '】' : '';
    if (def.regrow > 0) {
      p.rounds = (p.rounds || 0) + 1;
      if (p.rounds < def.regrow) {
        p.plantedAt = Date.now();
        p.regrowMode = true;
        const fertNote = p.fertility < 40 ? '（肥力低）' : '';
        log(s, '收获' + qTag + def.name + ' +' + gain + ' 金币（还可收 ' + (def.regrow - p.rounds) + ' 次）' + fertNote);
        return { ok: true, msg: '+' + gain + (qualityKey !== 'normal' ? ' ' + quality.icon : '') + '（剩 ' + (def.regrow - p.rounds) + ' 次）', quality: qualityKey, gain: gain };
      }
      log(s, '收获' + qTag + def.name + ' +' + gain + ' 金币（已收完）');
      p.crop = null;
      p.plantedAt = 0;
      p.rounds = 0;
      p.regrowMode = false;
      return { ok: true, msg: '+' + gain + (qualityKey !== 'normal' ? ' ' + quality.icon : '') + '（已收完）', quality: qualityKey, gain: gain };
    }

    // 一次性作物：直接铲除
    p.crop = null;
    p.plantedAt = 0;
    const fertNote = p.fertility < 40 ? '（肥力低）' : '';
    log(s, '收获' + qTag + def.name + ' +' + gain + ' 金币' + fertNote);
    return { ok: true, msg: '+' + gain + (qualityKey !== 'normal' ? ' ' + quality.icon : ''), quality: qualityKey, gain: gain };
  }

  // 施肥恢复肥力（用肥料）
  function restoreFertility(s, i) {
    const p = s.plots[i];
    if (!p) return fail('没有这块地');
    if ((s.fertilizer || 0) <= 0) return fail('没有肥料');
    const cur = typeof p.fertility === 'number' ? p.fertility : FERTILITY_START;
    if (cur >= FERTILITY_MAX) return fail('这块地肥力已满');
    s.fertilizer -= 1;
    p.fertility = Math.min(FERTILITY_MAX, cur + 40);
    return ok('肥力恢复到 ' + Math.round(p.fertility));
  }

  // 可重复收获作物：当前是第几轮 / 总共几轮
  function cropRoundInfo(p) {
    const def = cropOf(p);
    if (!def || !def.regrow) return null;
    const round = (p.rounds || 0) + 1;
    return { round: round, total: def.regrow, left: Math.max(0, def.regrow - (p.rounds || 0)) };
  }

  function harvestAll(s) {
    const ready = [];
    s.plots.forEach((p, i) => { if (cropReady(p, s)) ready.push(i); });
    if (!ready.length) return fail('没有可收获的作物');
    let gain = 0;
    ready.forEach((i) => {
      const p = s.plots[i];
      gain += sellOf(p, s, i);       // 先算钱，harvest 会清空作物
      harvest(s, i);
    });
    return ok('收了 ' + ready.length + ' 块地 +' + gain);
  }

  function exchange(s, n) {
    const price = tokenPrice(s) * n;
    if (s.coin < price) return fail('金币不够，需要 ' + price);
    s.coin -= price;
    s.token += n;
    log(s, '兑换 ' + n + ' Token，花费 ' + price + ' 金币');
    return ok('+' + n + ' Token');
  }

  function upgradeModel(s) {
    const next = MODELS[s.model + 1];
    if (!next) return fail('管家已经满级了');
    if (s.token < next.cost) return fail('Token 不够，需要 ' + next.cost);
    s.token -= next.cost;
    s.model += 1;

    // 升级瞬间的即时奖励，让升级马上有手感
    const r = next.reward || { coin: 0, token: 0 };
    s.coin += r.coin;
    s.token += r.token;
    s.stats.earned += r.coin;

    const parts = [];
    if (r.coin) parts.push('+' + r.coin + ' 金币');
    if (r.token) parts.push('+' + r.token + ' Token');
    const rewardText = parts.length ? '，奖励 ' + parts.join(' ') : '';

    log(s, '管家升级到 ' + next.name + rewardText);
    return ok('升级成功：' + next.name + rewardText);
  }

  // 一键播种：把所有空地都种上指定作物（4 级解锁）
  function plantAll(s, crop) {
    if (!hasPerk(s, 'plantAll')) return fail('管家 4 级解锁一键播种');
    const def = CROPS[crop];
    if (!def) return fail('没有这种作物');
    if (s.model < def.level) return fail('管家等级不够，种不了' + def.name);

    let n = 0;
    let cost = 0;
    s.plots.forEach((p) => {
      if (!p.crop && s.coin - cost >= def.cost) {
        cost += def.cost;
        n += 1;
      }
    });
    if (!n) return fail(s.coin < def.cost ? '金币不够' : '没有空地了');

    let filled = 0;
    s.plots.forEach((p) => {
      if (!p.crop && filled < n) {
        p.crop = crop;
        p.plantedAt = Date.now();
        filled += 1;
      }
    });
    s.coin -= cost;
    s.stats.planted = (s.stats.planted || 0) + filled;
    return ok('一键种下 ' + filled + ' 块 ' + def.name + '，花费 ' + cost + ' 金币');
  }

  // 自动收获：6 级解锁，成熟后自动收进仓库（这里直接进金币）
  // 由界面定时调用；返回这次自动收了多少
  function autoHarvest(s) {
    if (!hasPerk(s, 'autoHarvest')) return { ok: false, collected: 0, gain: 0, msg: '管家 6 级解锁自动收获' };
    const ready = [];
    s.plots.forEach((p, i) => { if (cropReady(p, s)) ready.push(i); });
    if (!ready.length) return { ok: true, collected: 0, gain: 0, msg: '' };

    let gain = 0;
    ready.forEach((i) => {
      gain += sellOf(s.plots[i], s, i);
      harvest(s, i);
    });
    return { ok: true, collected: ready.length, gain: gain, msg: '自动收获 ' + ready.length + ' 块 +' + gain };
  }

  // ---------- 土地 ----------
  function unlockPlot(s) {
    if (s.land >= MAX_PLOTS) return fail('已经没有更多土地了');
    const cost = unlockCost(s);
    if (s.coin < cost) return fail('金币不够，需要 ' + cost);
    s.coin -= cost;
    s.land += 1;
    s.plots.push(emptyPlot());
    log(s, '开垦第 ' + s.land + ' 块地，花费 ' + cost + ' 金币');
    return ok('开出第 ' + s.land + ' 块地');
  }

  function upgradeSoil(s, i) {
    const p = s.plots[i];
    if (!p) return fail('这块地还没开垦');
    const next = nextSoil(p.soil);
    if (!next) return fail('已经是最高级土地了');
    if (s.coin < next.cost) return fail('金币不够，需要 ' + next.cost);
    s.coin -= next.cost;
    p.soil = next.key;
    s.stats.soilUps = (s.stats.soilUps || 0) + 1;
    log(s, '第 ' + (i + 1) + ' 块地升级为' + next.name);
    return ok('升级为' + next.name);
  }

  // ---------- 工作 ----------
  function startJob(s, id) {
    if (s.job) return fail('正在工作中');
    if (!JOBS.some((j) => j.id === id)) return fail('没有这份工作');
    s.job = { id: id, start: Date.now() };
    return ok('开始工作');
  }

  function claimJob(s) {
    if (!s.job) return fail('没有进行中的工作');
    if (!jobDone(s)) return fail('还没做完');
    const job = JOBS.find((j) => j.id === s.job.id);
    const coin = jobReward(s);
    s.coin += coin;
    s.exp += 10;
    s.stats.jobs += 1;
    s.stats.earned += coin;
    s.job = null;
    log(s, job.name + ' 完成 +' + coin + ' 金币');
    return ok('+' + coin);
  }

  // ---------- 宠物 ----------
  function adoptPet(s, id) {
    const def = PETS[id];
    if (!def) return fail('没有这种宠物');
    if (s.model < def.level) return fail('管家等级不够');
    if (s.coin < def.cost) return fail('金币不够');
    if (s.pets.some((p) => p.id === id)) return fail('已经领养过啦');
    s.coin -= def.cost;
    s.pets.push({ id: id, mood: 100, moodAt: Date.now(), lastCollect: null });
    s.stats.adopted += 1;
    unlockCodex(s, 'pet', id);
    log(s, '领养了' + def.name);
    return ok('领养成功');
  }

  // 动物不需要「派去打工」，它们自己会产东西。
  // 这个函数保留是为了兼容旧调用，实际是「开始产出计时」。
  function sendPet(s, i) {
    const pet = s.pets[i];
    if (!pet) return fail('没有这只动物');
    if (pet.lastCollect) return fail('它正在产出中，等产物成熟吧');
    if (petMood(pet) < 20) return fail('它饿得没力气了，先喂点吃的吧');
    pet.lastCollect = Date.now();
    return ok(PETS[pet.id].name + '开始产' + PETS[pet.id].product + '了');
  }

  // 收取产物
  function collectPet(s, i) {
    const pet = s.pets[i];
    if (!pet) return fail('没有这只动物');
    if (!petProductReady(pet)) return fail('产物还没成熟');
    const r = petReward(s, pet);
    settleMood(pet);
    // 收完后重新开始计时，继续产出
    pet.lastCollect = Date.now();
    s.coin += r.coin;
    s.token += r.token;
    s.stats.jobs += 1;
    s.stats.petJobs = (s.stats.petJobs || 0) + 1;
    s.stats.earned += r.coin;
    addToStore(s, pet.id, 1);   // 产物进仓库（用动物 id 作 key）
    const text = '收' + PETS[pet.id].product + ' +' + r.coin + ' 金币' + (r.token ? ' +' + r.token + ' Token' : '');
    log(s, text);
    return ok(text);
  }

  function feedPet(s, i) {
    const pet = s.pets[i];
    if (!pet) return fail('没有这只宠物');
    if (s.coin < FEED_COST) return fail('金币不够');
    s.coin -= FEED_COST;
    pet.mood = 100;
    pet.moodAt = Date.now();
    return ok(PETS[pet.id].name + '吃饱了');
  }

  function claimDaily(s) {
    const day = new Date().toDateString();
    if (s.daily.day === day && s.daily.claimed) return fail('今天已经签到过了');
    s.daily = { day: day, claimed: true };
    s.coin += 50;
    s.token += 1;
    log(s, '每日签到 +50 金币 +1 Token');
    return ok('+50 金币 +1 Token');
  }

  // ---------- 成就 ----------
  function achievementState(s, a) {
    const progress = Math.min(a.goal, a.check(s) || 0);
    const done = progress >= a.goal;
    const claimed = !!s.achievements[a.id];
    return { id: a.id, name: a.name, icon: a.icon, desc: a.desc, goal: a.goal, progress: progress, done: done, claimed: claimed, coin: a.coin, token: a.token };
  }

  function listAchievements(s) {
    return ACHIEVEMENTS.map((a) => achievementState(s, a));
  }

  function claimAchievement(s, id) {
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return fail('没有这个成就');
    const st = achievementState(s, a);
    if (!st.done) return fail('还没达成');
    if (st.claimed) return fail('已经领过了');
    s.achievements[id] = true;
    s.coin += a.coin;
    s.token += a.token;
    log(s, '成就「' + a.name + '」+' + a.coin + ' 金币' + (a.token ? ' +' + a.token + ' Token' : ''));
    return ok('成就「' + a.name + '」已领取');
  }

  function pendingAchievements(s) {
    return listAchievements(s).filter((a) => a.done && !a.claimed).length;
  }

  // ---------- 每日任务 ----------
  // 用 Date.now() 而不是 new Date()，这样测试里 mock 时间也能生效
  function today() { return new Date(Date.now()).toDateString(); }

  // 用日期做种子，保证同一天刷新页面任务不变
  function seedFromDay(day) {
    let h = 0;
    for (let i = 0; i < day.length; i++) h = (h * 31 + day.charCodeAt(i)) >>> 0;
    return h;
  }

  function rollQuests(s) {
    const day = today();
    if (s.quests.day === day && s.quests.list.length) return s.quests;

    let seed = seedFromDay(day);
    const pool = QUEST_POOL.slice();
    const picked = [];
    for (let i = 0; i < 3 && pool.length; i++) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const idx = seed % pool.length;
      picked.push(pool.splice(idx, 1)[0]);
    }
    s.quests = {
      day: day,
      list: picked.map((q) => ({ id: q.id, name: q.name.replace('{n}', q.n), icon: q.icon, n: q.n, coin: q.coin, token: q.token, stat: q.stat, base: s.stats[q.stat] || 0 })),
      claimed: [],
    };
    return s.quests;
  }

  function questState(s, q) {
    const now = s.stats[q.stat] || 0;
    const progress = Math.min(q.n, now - q.base);
    return { id: q.id, name: q.name, icon: q.icon, n: q.n, progress: progress, done: progress >= q.n, claimed: s.quests.claimed.indexOf(q.id) >= 0, coin: q.coin, token: q.token };
  }

  function listQuests(s) {
    rollQuests(s);
    return s.quests.list.map((q) => questState(s, q));
  }

  function claimQuest(s, id) {
    rollQuests(s);
    const q = s.quests.list.find((x) => x.id === id);
    if (!q) return fail('没有这个任务');
    const st = questState(s, q);
    if (!st.done) return fail('还没完成');
    if (st.claimed) return fail('已经领过了');
    s.quests.claimed.push(id);
    s.coin += q.coin;
    s.token += q.token;
    log(s, '任务「' + q.name + '」+' + q.coin + ' 金币' + (q.token ? ' +' + q.token + ' Token' : ''));
    return ok('任务奖励已领取');
  }

  function pendingQuests(s) {
    return listQuests(s).filter((q) => q.done && !q.claimed).length;
  }

  // ---------- 抽蛋 ----------
  function eggTotalWeight() {
    return EGG_POOL.reduce((sum, e) => sum + e.weight, 0);
  }

  function rollEgg(rand) {
    const r = (typeof rand === 'function' ? rand() : Math.random()) * eggTotalWeight();
    let acc = 0;
    for (const e of EGG_POOL) {
      acc += e.weight;
      if (r < acc) return e;
    }
    return EGG_POOL[0];
  }

  // 抽一次蛋：扣钱 → 随机结果 → 发奖
  function drawEgg(s, rand) {
    if (s.coin < EGG_COST) return fail('金币不够，需要 ' + EGG_COST);
    s.coin -= EGG_COST;
    const got = rollEgg(rand);
    s.coin += got.coin;
    s.token += got.token;
    s.stats.eggs = (s.stats.eggs || 0) + 1;
    unlockCodex(s, 'egg', got.key);
    s.eggLog.unshift({ key: got.key, name: got.name, coin: got.coin, token: got.token, color: got.color, t: Date.now() });
    if (s.eggLog.length > 12) s.eggLog.length = 12;
    log(s, '抽到' + got.name + ' +' + got.coin + ' 金币' + (got.token ? ' +' + got.token + ' Token' : ''));
    return {
      ok: true,
      msg: got.name + '！+' + got.coin + ' 金币' + (got.token ? ' +' + got.token + ' Token' : ''),
      egg: got,
    };
  }

  // ---------- 仓库 ----------
  // ---------- 季节与天气逻辑 ----------
  // 游戏内季节：每 3 天换一季，12 天走完一年
  // 不按真实月份，避免稀有作物要等 3 个月
  const SEASON_DAYS = 3;                 // 每个季节持续的游戏天数
  const SEASON_EPOCH = Date.UTC(2024, 0, 1);   // 季节循环起点（固定，保证可复现）

  // 距离循环起点过了多少天
  function daysSinceEpoch(ts) {
    const ms = (ts || Date.now()) - SEASON_EPOCH;
    return Math.floor(ms / 86400000);
  }

  // 当前季节：按游戏天数循环
  function currentSeason(ts) {
    const days = daysSinceEpoch(ts);
    const idx = Math.floor(days / SEASON_DAYS) % SEASON_ORDER.length;
    return SEASON_ORDER[(idx + SEASON_ORDER.length) % SEASON_ORDER.length];
  }

  // 当前季节已经过了几天 / 还剩几天
  function seasonProgress(ts) {
    const days = daysSinceEpoch(ts);
    const dayInSeason = ((days % SEASON_DAYS) + SEASON_DAYS) % SEASON_DAYS;
    return {
      day: dayInSeason + 1,        // 第几天（1 起）
      total: SEASON_DAYS,
      left: SEASON_DAYS - dayInSeason - 1,   // 还剩几天
    };
  }

  function seasonDef(key) { return SEASONS[key] || SEASONS.spring; }

  // 作物在当前季节的表现
  //   当季：长得好 —— 生长提速，售价正常
  //   平季：正常
  //   反季：稀缺但难种 —— 售价更高，但生长很慢
  function seasonBonusFor(crop, seasonKey) {
    const c = CROPS[crop];
    if (!c || !c.season) return { mul: 1, speed: 1, tag: '' };
    if (c.season === seasonKey) return { mul: 1, speed: 1.35, tag: '当季' };
    const i = SEASON_ORDER.indexOf(c.season);
    const j = SEASON_ORDER.indexOf(seasonKey);
    const gap = Math.min(Math.abs(i - j), 4 - Math.abs(i - j));
    if (gap >= 2) return { mul: 1.6, speed: 0.6, tag: '反季' };
    return { mul: 1, speed: 1, tag: '' };
  }

  // 天气按日期确定性生成
  function weatherFor(dayKey, seasonKey) {
    const day = dayKey || today();
    let h = 0;
    const str = day + ':' + (seasonKey || currentSeason());
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;

    // 冬季更容易下雪，夏季更容易干旱/暴雨
    let pool;
    if (seasonKey === 'winter') pool = ['sunny', 'cloudy', 'snow', 'snow', 'wind', 'cloudy'];
    else if (seasonKey === 'summer') pool = ['sunny', 'sunny', 'cloudy', 'rain', 'storm', 'drought'];
    else if (seasonKey === 'autumn') pool = ['sunny', 'cloudy', 'wind', 'rain', 'cloudy', 'sunny'];
    else pool = ['sunny', 'cloudy', 'rain', 'rain', 'cloudy', 'sunny'];

    const key = pool[h % pool.length];
    return Object.assign({ key: key }, WEATHERS[key]);
  }

  // 当前环境：季节 + 天气，合并成收益倍率
  function environment(s) {
    const season = currentSeason();
    const weather = weatherFor(today(), season);
    return {
      season: season,
      seasonDef: seasonDef(season),
      weather: weather,
      // 天气对全局的产量/速度影响
      yieldMul: weather.yield,
      speedMul: weather.speed,
    };
  }

  // ---------- 仓库 ----------
  // 仓库有容量上限；满了之后收获的作物会直接自动出售
  // 容量可以用金币升级（每次 +50 格）
  const STORE_BASE_CAP = 60;
  const STORE_CAP_STEP = 50;
  const STORE_UPGRADE_COSTS = [2000, 8000, 25000, 60000, 150000, 400000, 1000000];

  function storeCapacity(s) {
    const lv = s.storeLevel || 0;
    return STORE_BASE_CAP + lv * STORE_CAP_STEP;
  }

  function storeUsed(s) {
    if (!s.store) return 0;
    return Object.keys(s.store).reduce((sum, k) => sum + (s.store[k] || 0), 0);
  }

  function storeFree(s) {
    return Math.max(0, storeCapacity(s) - storeUsed(s));
  }

  function storeUpgradeCost(s) {
    const lv = s.storeLevel || 0;
    return STORE_UPGRADE_COSTS[lv] || null;
  }

  function upgradeStore(s) {
    const cost = storeUpgradeCost(s);
    if (cost === null) return fail('仓库已满级');
    if (s.coin < cost) return fail('金币不够，需要 ' + cost);
    s.coin -= cost;
    s.storeLevel = (s.storeLevel || 0) + 1;
    log(s, '仓库升级到 ' + storeCapacity(s) + ' 格');
    return ok('仓库容量提升到 ' + storeCapacity(s) + ' 格');
  }

  // 放入仓库：返回 { added, overflow }
  // 满了就溢出（由调用方决定怎么处理）
  function addToStore(s, crop, n) {
    if (!s.store) s.store = {};
    const free = storeFree(s);
    const added = Math.min(n, free);
    const overflow = n - added;
    if (added > 0) s.store[crop] = (s.store[crop] || 0) + added;
    return { added: added, overflow: overflow };
  }

  function storeCount(s, crop) { return (s.store && s.store[crop]) || 0; }

  // ---------- 带品质的仓库 ----------
  // 仓库按「作物 + 品质」分格存放，便于后续出售/加工/提种
  // storeQ: { 'carrot:fine': { crop, quality, n, value } }
  function storeQKey(crop, quality) { return crop + ':' + (quality || 'normal'); }

  function storeQAdd(s, crop, quality, n, unitValue) {
    if (!s.storeQ) s.storeQ = {};
    const key = storeQKey(crop, quality);
    if (!s.storeQ[key]) s.storeQ[key] = { crop: crop, quality: quality || 'normal', n: 0, value: unitValue || 0 };
    s.storeQ[key].n += n;
    // 记录最近一次单价，出售时用
    if (unitValue) s.storeQ[key].value = unitValue;
  }

  // 入库（带品质），返回 { added, overflow }
  function addToStoreWithQuality(s, crop, n, quality, unitValue) {
    const free = storeFree(s);
    const added = Math.min(n, free);
    const overflow = n - added;
    if (added > 0) {
      storeQAdd(s, crop, quality, added, unitValue);
      // 同时维护旧的 store 计数（加工坊等地方还在用）
      if (!s.store) s.store = {};
      s.store[crop] = (s.store[crop] || 0) + added;
    }
    return { added: added, overflow: overflow };
  }

  // 从带品质仓库里扣数量（优先扣低品质）
  function storeQTake(s, crop, n) {
    if (!s.storeQ) return 0;
    const QO = ['normal', 'fine', 'great', 'perfect'];
    let left = n;
    for (const q of QO) {
      if (left <= 0) break;
      const key = storeQKey(crop, q);
      const cell = s.storeQ[key];
      if (!cell || cell.n <= 0) continue;
      const take = Math.min(left, cell.n);
      cell.n -= take;
      left -= take;
      s.store[crop] = Math.max(0, (s.store[crop] || 0) - take);
      if (s.store[crop] === 0) delete s.store[crop];
      if (cell.n === 0) delete s.storeQ[key];
    }
    return n - left;
  }

  // 仓库内容列表（按作物聚合，带品质明细）
  function storeList(s) {
    if (!s.storeQ) return [];
    const byCrop = {};
    Object.keys(s.storeQ).forEach((key) => {
      const cell = s.storeQ[key];
      if (!cell || cell.n <= 0) return;
      if (!byCrop[cell.crop]) byCrop[cell.crop] = { crop: cell.crop, total: 0, value: 0, items: [] };
      byCrop[cell.crop].total += cell.n;
      byCrop[cell.crop].value += cell.n * cell.value;
      byCrop[cell.crop].items.push({ quality: cell.quality, n: cell.n, value: cell.value });
    });
    return Object.keys(byCrop).map((k) => byCrop[k]);
  }

  // 卖仓库里的作物（按品质分别计价，先卖低品质）
  // n 不传或为 0 表示全卖
  function sellFromStore(s, crop, n) {
    const have = storeCount(s, crop);
    if (have <= 0) return fail('仓库里没有' + (CROPS[crop] ? CROPS[crop].name : '这个'));
    const amount = (!n || n <= 0) ? have : Math.min(n, have);

    // 计算这次卖出能拿多少钱（按品质单价）
    let gain = 0;
    let left = amount;
    const QO = ['normal', 'fine', 'great', 'perfect'];
    if (s.storeQ) {
      for (const q of QO) {
        if (left <= 0) break;
        const cell = s.storeQ[storeQKey(crop, q)];
        if (!cell || cell.n <= 0) continue;
        const take = Math.min(left, cell.n);
        gain += take * (cell.value || 0);
        left -= take;
      }
    }
    // 兜底：没有品质记录时按基础价算
    if (left > 0) gain += left * Math.round(CROPS[crop].sell * modelYield(s));

    storeQTake(s, crop, amount);
    s.coin += gain;
    s.stats.earned += gain;
    s.stats.sold = (s.stats.sold || 0) + amount;
    return ok('卖出 ' + amount + ' 个' + CROPS[crop].name + ' +' + gain + ' 金币');
  }

  // 一键卖出仓库全部作物
  function sellAllStore(s) {
    const list = storeList(s);
    if (!list.length) return fail('仓库是空的');
    let total = 0;
    let count = 0;
    list.forEach((row) => {
      const before = s.coin;
      const r = sellFromStore(s, row.crop, row.total);
      if (r.ok) {
        total += s.coin - before;
        count += row.total;
      }
    });
    return ok('卖出 ' + count + ' 份作物，+' + total + ' 金币');
  }

  // ---------- 种子系统 ----------
  // 从仓库作物提取种子；种子带品质，种下后影响产出品质
  // 种子可叠加「基因」（提纯），基因等级提升产量
  const SEED_EXTRACT_COST = 3;    // 每 3 个同种作物提 1 颗种子
  const GENE_MAX = 5;             // 基因最高 5 级

  function seedKey(crop, quality) { return crop + ':' + (quality || 'normal'); }

  function seedCount(s, crop, quality) {
    if (!s.seeds) return 0;
    const cell = s.seeds[seedKey(crop, quality)];
    return cell ? cell.n : 0;
  }

  function seedTotal(s) {
    if (!s.seeds) return 0;
    return Object.keys(s.seeds).reduce((sum, k) => sum + (s.seeds[k].n || 0), 0);
  }

  // 从仓库提取种子：消耗 3 个作物 → 1 颗对应品质的种子
  function extractSeed(s, crop, quality) {
    const q = quality || 'normal';
    const key = storeQKey(crop, q);
    const cell = s.storeQ && s.storeQ[key];
    if (!cell || cell.n < SEED_EXTRACT_COST) {
      const name = CROPS[crop] ? CROPS[crop].name : crop;
      return fail('需要 ' + SEED_EXTRACT_COST + ' 个' + QUALITIES[q].name + name + '才能提种');
    }
    storeQTake(s, crop, SEED_EXTRACT_COST);
    if (!s.seeds) s.seeds = {};
    const sk = seedKey(crop, q);
    if (!s.seeds[sk]) s.seeds[sk] = { crop: crop, quality: q, n: 0, gene: 0 };
    s.seeds[sk].n += 1;
    s.stats.seeds = (s.stats.seeds || 0) + 1;
    return ok('提取到 1 颗' + QUALITIES[q].name + CROPS[crop].name + '种子');
  }

  // 基因提纯：消耗同品质种子提升基因等级
  function geneBonus(gene) { return 1 + (gene || 0) * 0.08; }

  function upgradeGene(s, crop, quality) {
    const q = quality || 'normal';
    const sk = seedKey(crop, q);
    const cell = s.seeds && s.seeds[sk];
    if (!cell || cell.n < 2) return fail('需要至少 2 颗同种种子才能提纯');
    if ((cell.gene || 0) >= GENE_MAX) return fail('基因已达最高等级');
    cell.n -= 2;
    cell.gene = (cell.gene || 0) + 1;
    return ok('基因提纯成功，当前 ' + cell.gene + ' 级（产量 +' + Math.round(cell.gene * 8) + '%）');
  }

  // 用种子种植
  function plantWithSeed(s, i, crop, quality) {
    const q = quality || 'normal';
    const sk = seedKey(crop, q);
    const cell = s.seeds && s.seeds[sk];
    if (!cell || cell.n <= 0) return fail('没有这种种子');
    const p = s.plots[i];
    if (!p) return fail('这块地还没开垦');
    if (p.crop) return fail('这块地已经有作物了');
    const def = CROPS[crop];
    if (!def) return fail('没有这种作物');
    if (s.model < def.level) return fail('管家等级不够');
    if (def.seasonLock && currentSeason() !== def.seasonLock) {
      return fail(def.name + '只能在' + SEASONS[def.seasonLock].full + '种植');
    }
    cell.n -= 1;
    p.crop = crop;
    p.plantedAt = Date.now();
    p.rounds = 0;
    p.regrowMode = false;
    p.seedQuality = q;
    p.seedGene = cell.gene || 0;
    s.stats.planted = (s.stats.planted || 0) + 1;
    return ok('种下' + QUALITIES[q].name + def.name + (p.seedGene ? '（基因 ' + p.seedGene + ' 级）' : ''));
  }

  // ---------- 加工坊 ----------
  function recipeById(id) { return RECIPES.find((r) => r.id === id); }

  function canCraft(s, id) {
    const r = recipeById(id);
    if (!r) return { ok: false, reason: '没有这个配方' };
    for (const crop in r.need) {
      if (storeCount(s, crop) < r.need[crop]) {
        return { ok: false, reason: '缺少' + CROPS[crop].name + '（需 ' + r.need[crop] + '）' };
      }
    }
    if (s.coin < r.cost) return { ok: false, reason: '金币不够（需 ' + r.cost + '）' };
    const busy = s.crafting.some((c) => c.id === id);
    if (busy) return { ok: false, reason: '正在加工中' };
    return { ok: true };
  }

  function startCraft(s, id) {
    const r = recipeById(id);
    if (!r) return fail('没有这个配方');
    const check = canCraft(s, id);
    if (!check.ok) return fail(check.reason);

    for (const crop in r.need) {
      s.store[crop] -= r.need[crop];
      if (s.store[crop] <= 0) delete s.store[crop];
    }
    s.coin -= r.cost;
    s.crafting.push({ id: id, start: Date.now() });
    return ok('开始加工' + r.name);
  }

  function craftDone(s, entry) {
    const r = recipeById(entry.id);
    return Date.now() >= entry.start + r.ms;
  }

  function craftLeftMs(s, entry) {
    const r = recipeById(entry.id);
    return Math.max(0, entry.start + r.ms - Date.now());
  }

  // 领取加工成品
  function collectCraft(s, id) {
    const idx = s.crafting.findIndex((c) => c.id === id);
    if (idx < 0) return fail('没有这个加工任务');
    const entry = s.crafting[idx];
    if (!craftDone(s, entry)) return fail('还没做好');
    const r = recipeById(id);
    s.crafting.splice(idx, 1);
    s.made[id] = (s.made[id] || 0) + 1;
    unlockCodex(s, 'recipe', id);
    log(s, '加工完成：' + r.name);
    return ok('做好 1 个' + r.name);
  }

  // 卖成品
  function sellMade(s, id) {
    const have = s.made[id] || 0;
    if (have <= 0) return fail('没有可卖的成品');
    const r = recipeById(id);
    s.made[id] = have - 1;
    if (s.made[id] === 0) delete s.made[id];
    const gain = Math.round(r.sell * modelYield(s));
    s.coin += gain;
    s.stats.earned += gain;
    log(s, '卖出' + r.name + ' +' + gain + ' 金币');
    return ok('+' + gain + ' 金币');
  }

  // ---------- 皮肤 ----------
  function themeById(id) { return THEMES.find((t) => t.id === id); }

  function buyTheme(s, id) {
    const t = themeById(id);
    if (!t) return fail('没有这个皮肤');
    if (s.themes[id]) return fail('已经拥有了');
    if (s.token < t.cost) return fail('Token 不够，需要 ' + t.cost);
    s.token -= t.cost;
    s.themes[id] = true;
    s.theme = id;
    log(s, '解锁皮肤「' + t.name + '」');
    return ok('已解锁并切换到「' + t.name + '」');
  }

  function useTheme(s, id) {
    if (!s.themes[id]) return fail('还没有这个皮肤');
    s.theme = id;
    return ok('已切换到「' + themeById(id).name + '」');
  }

  // ---------- 图鉴 ----------
  function unlockCodex(s, type, id) {
    if (!s.codex[type]) s.codex[type] = {};
    if (!s.codex[type][id]) {
      s.codex[type][id] = Date.now();
      return true;   // 新收集
    }
    return false;
  }

  function codexProgress(s) {
    const totals = {
      crop: Object.keys(CROPS).length,
      pet: Object.keys(PETS).length,
      egg: EGG_POOL.length,
      recipe: RECIPES.length,
    };
    const out = {};
    let got = 0;
    let all = 0;
    CODEX_TYPES.forEach((t) => {
      const n = Object.keys(s.codex[t] || {}).length;
      out[t] = { got: n, total: totals[t] };
      got += n;
      all += totals[t];
    });
    out.all = { got: got, total: all };
    return out;
  }

  // ---------- 离线结算 ----------
  // 离线期间成熟/完成的收益，按管家等级折算后放进待领池，玩家回来点「领取」才入账
  function offlineRate(s) {
    if (hasPerk(s, 'offlineFull')) return 1;          // 8 级：全额
    return Math.min(0.85, 0.5 + (s.model - 1) * 0.05);
  }

  function settleOffline(s) {
    const now = Date.now();
    const last = s.lastSeen || now;

    // 时间回拨保护：lastSeen 在未来（玩家把系统时间往回调过），
    // 此时不结算，并把 lastSeen 修正为当前时间，避免之后一直无法触发离线收益
    if (last > now + 60000) {
      s.lastSeen = now;
      return null;
    }

    const awayMs = now - last;
    // 太短不结算；已有待领的也不重复生成
    if (awayMs < 60000) return null;
    if (s.offline && s.offline.items && s.offline.items.length) return s.offline;

    const rate = offlineRate(s);
    const items = [];
    let coin = 0;
    let token = 0;

    // 成熟作物：离线期间系统替你收掉（和 6 级「自动收获」行为一致）
    // 全额结算不打折 —— 作物是玩家自己种的，成熟了就该拿全价
    // 收掉后同时进仓库，供加工坊使用
    let cropN = 0;
    let cropCoin = 0;
    s.plots.forEach((p, pi) => {
      if (!cropReady(p, s)) return;
      const gain = sellOf(p, s, pi);
      cropCoin += gain;
      cropN += 1;
      addToStore(s, p.crop, 1);
      unlockCodex(s, 'crop', p.crop);
      s.stats.harvests += 1;
      p.crop = null;
      p.plantedAt = 0;
    });
    if (cropN) {
      coin += cropCoin;
      items.push({ type: 'crop', icon: '🌾', text: '自动收获 ' + cropN + ' 块地', coin: cropCoin, token: 0 });
    }

    // 动物产物成熟：离线期间自动收取（持续产出，按比例结算）
    s.pets.forEach((pet) => {
      if (!petProductReady(pet)) return;
      const r = petReward(s, pet);
      const c = Math.round(r.coin * rate);
      coin += c;
      token += r.token;
      settleMood(pet);
      pet.lastCollect = Date.now();   // 重新开始下一轮
      s.stats.petJobs = (s.stats.petJobs || 0) + 1;
      items.push({ type: 'pet', icon: PETS[pet.id].productIcon, text: '收取' + PETS[pet.id].product, coin: c, token: r.token });
    });

    // 工作完成
    if (s.job && jobDone(s)) {
      const c = Math.round(jobReward(s) * rate);
      const j = JOBS.find((x) => x.id === s.job.id);
      coin += c;
      s.job = null;
      items.push({ type: 'job', icon: j.icon, text: j.name + ' 完成', coin: c, token: 0 });
    }

    if (!items.length) return null;

    s.offline = { items: items, coin: coin, token: token, awayMs: awayMs, rate: rate, at: Date.now() };
    return s.offline;
  }

  function claimOffline(s) {
    if (!s.offline || !s.offline.items || !s.offline.items.length) return fail('没有待领的离线收益');

    // 只认三种带 type 的条目（crop / pet / job）。
    // 旧版本存档里可能残留「作物成熟」这类纯提示条目（无 type 或 keep:true），
    // 那些不能发钱 —— 否则会和手动收获重复。
    const VALID = { crop: 1, pet: 1, job: 1 };
    const CROP_WORDS = /块地的作物|作物已成熟|作物成熟/;
    s.offline.items = s.offline.items.filter((it) => {
      if (it.type) return !!VALID[it.type];
      if (it.keep === true) return false;
      if (CROP_WORDS.test(it.text || '')) return false;
      return true;
    });

    // 按保留条目重算，不信任旧 coin 字段
    s.offline.coin = s.offline.items.reduce((sum, it) => sum + (Number(it.coin) || 0), 0);
    s.offline.token = s.offline.items.reduce((sum, it) => sum + (Number(it.token) || 0), 0);

    if (!s.offline.items.length) {
      s.offline = null;
      return fail('没有可领取的离线收益');
    }

    // 一致性保证：如果 offline 里有作物条目，说明这些作物已被系统收走。
    // 但如果地块上还留着成熟作物（数据不一致 / 外部构造的 offline），
    // 这里补收一次，确保「领了离线就不会再能收同样的菜」。
    const hasCropItem = s.offline.items.some((it) => it.type === 'crop');
    if (hasCropItem) {
      s.plots.forEach((p) => {
        if (!cropReady(p, s)) return;
        addToStore(s, p.crop, 1);
        unlockCodex(s, 'crop', p.crop);
        s.stats.harvests += 1;
        p.crop = null;
        p.plantedAt = 0;
      });
    }

    const o = s.offline;
    s.coin += o.coin;
    s.token += o.token;
    s.stats.earned += o.coin;
    log(s, '领取离线收益 +' + o.coin + ' 金币' + (o.token ? ' +' + o.token + ' Token' : ''));
    s.offline = null;
    return ok('离线收益 +' + o.coin + ' 金币' + (o.token ? ' +' + o.token + ' Token' : ''));
  }

  // ---------- 邻居逻辑 ----------
  function neighborById(id) { return NEIGHBORS.find((n) => n.id === id); }

  // 邻居农场按时间自己长：用确定性伪随机，保证同一时间点结果一致
  function neighborSeed(id, day) {
    let h = 0;
    const str = id + day;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return h;
  }

  // 生成/刷新邻居农场（每次调用都按当前时间重算，成熟的留在原地等偷）
  function neighborFarm(s, id) {
    const n = neighborById(id);
    if (!n) return null;
    if (!s.neighbors[id]) s.neighbors[id] = { day: '', plots: [] };

    const st = s.neighbors[id];
    const day = today();
    if (st.day !== day || st.plots.length !== NEIGHBOR_PLOTS) {
      // 每天重置一次邻居的农场
      st.day = day;
      st.plots = [];
      for (let i = 0; i < NEIGHBOR_PLOTS; i++) {
        let seed = neighborSeed(id, day + ':' + i);
        const crop = n.crops[seed % n.crops.length];
        // 让部分地块已经成熟，部分在生长
        const offset = (seed % 5) * 40000;
        st.plots.push({ crop: crop, plantedAt: Date.now() - offset });
      }
    }
    return st;
  }

  function neighborPlotReady(s, id, i) {
    const farm = neighborFarm(s, id);
    if (!farm || !farm.plots[i]) return false;
    const p = farm.plots[i];
    return Date.now() >= p.plantedAt + CROPS[p.crop].growMs;
  }

  function stealLeft(s) {
    const day = today();
    if (s.steal.day !== day) return STEAL_PER_DAY;
    return Math.max(0, STEAL_PER_DAY - s.steal.count);
  }

  function friendLevel(s, id) {
    const pts = s.friend[id] || 0;
    let lv = 0;
    for (let i = 0; i < FRIEND_STEPS.length; i++) if (pts >= FRIEND_STEPS[i]) lv = i;
    return lv;
  }

  function addFriend(s, id, n) {
    s.friend[id] = (s.friend[id] || 0) + n;
    return friendLevel(s, id);
  }

  // 偷菜：拿走邻居一块成熟作物，收益比自家低（60%），好感度会降
  function stealCrop(s, id, i) {
    const farm = neighborFarm(s, id);
    if (!farm) return fail('找不到这个邻居');
    if (!neighborPlotReady(s, id, i)) return fail('这块还没熟');
    if (stealLeft(s) <= 0) return fail('今天的偷菜次数用完了');
    const p = farm.plots[i];
    const def = CROPS[p.crop];
    const gain = Math.round(def.sell * modelYield(s) * 0.6);
    s.coin += gain;
    s.stats.earned += gain;
    addToStore(s, p.crop, 1);
    unlockCodex(s, 'crop', p.crop);
    p.plantedAt = Date.now();   // 被偷后重新长
    if (s.steal.day !== today()) s.steal = { day: today(), count: 0 };
    s.steal.count += 1;
    addFriend(s, id, -1);
    log(s, '从' + neighborById(id).name + '那偷了' + def.name + ' +' + gain + ' 金币');
    return ok('偷到' + def.name + ' +' + gain + ' 金币');
  }

  // 帮邻居浇水：得金币 + 好感度，还能让邻居的作物长快点
  function helpNeighbor(s, id) {
    const farm = neighborFarm(s, id);
    if (!farm) return fail('找不到这个邻居');
    const gain = Math.round(HELP_COIN * modelYield(s));
    s.coin += gain;
    s.stats.earned += gain;
    // 让一块没熟的地提前
    const growing = farm.plots.find((p) => Date.now() < p.plantedAt + CROPS[p.crop].growMs);
    if (growing) growing.plantedAt -= 30000;
    const lv = addFriend(s, id, 2);
    log(s, '帮' + neighborById(id).name + '浇水 +' + gain + ' 金币');
    return ok('+' + gain + ' 金币，好感度提升' + (lv ? '（Lv.' + lv + '）' : ''));
  }

  // 好感度等级带来的好处：每级给邻居礼物，直接给 Token
  function claimFriendGift(s, id) {
    const lv = friendLevel(s, id);
    if (lv <= 0) return fail('好感度还不够');
    if (!s.friendGift) s.friendGift = {};
    if (s.friendGift[id] >= lv) return fail('这一级的礼物已经领过了');
    s.friendGift[id] = lv;
    const token = lv;
    const coin = lv * 200;
    s.token += token;
    s.coin += coin;
    s.stats.earned += coin;
    log(s, neighborById(id).name + '送你礼物 +' + coin + ' 金币 +' + token + ' Token');
    return ok('收到礼物 +' + coin + ' 金币 +' + token + ' Token');
  }

  // ---------- 存档导入导出 ----------
  // 导出成一段 base64 文本，方便备份 / 换设备
  function exportSave(s) {
    const payload = {
      v: s.version,
      t: Date.now(),
      d: s,
    };
    try {
      const json = JSON.stringify(payload);
      // 用 encodeURIComponent 处理中文，再转 base64
      return root.btoa(root.unescape(encodeURIComponent(json)));
    } catch (e) {
      return null;
    }
  }

  // 导入：校验格式，返回 { ok, msg, state }
  function importSave(text) {
    if (!text || typeof text !== 'string') return { ok: false, msg: '存档内容为空' };
    const raw = text.trim().replace(/\s/g, '');
    if (!raw) return { ok: false, msg: '存档内容为空' };
    try {
      const json = root.decodeURIComponent(root.escape(root.atob(raw)));
      const payload = JSON.parse(json);
      if (!payload || !payload.d) return { ok: false, msg: '存档格式不正确' };
      const d = payload.d;
      // 基本校验：必须有金币和地块
      if (typeof d.coin !== 'number' || !Array.isArray(d.plots)) {
        return { ok: false, msg: '存档数据不完整' };
      }
      const state = migrate(d);
      return { ok: true, msg: '存档已读取', state: state };
    } catch (e) {
      return { ok: false, msg: '存档解析失败，请检查是否完整复制' };
    }
  }

  // 存档摘要：给界面显示
  function saveSummary(s) {
    return {
      coin: s.coin,
      token: s.token,
      model: s.model,
      land: s.land,
      harvests: (s.stats && s.stats.harvests) || 0,
      earned: (s.stats && s.stats.earned) || 0,
      lastSeen: s.lastSeen,
    };
  }

  // ---------- 图鉴奖励 ----------
  // 每集齐一类给奖励；全部集齐给大奖励
  const CODEX_REWARDS = {
    crop:   { coin: 3000,  token: 5,  name: '作物图鉴集齐' },
    pet:    { coin: 8000,  token: 10, name: '宠物图鉴集齐' },
    egg:    { coin: 5000,  token: 8,  name: '蛋图鉴集齐' },
    recipe: { coin: 10000, token: 12, name: '成品图鉴集齐' },
    all:    { coin: 50000, token: 50, name: '全部图鉴集齐' },
  };

  function codexRewardReady(s, key) {
    const prog = codexProgress(s);
    if (key === 'all') return prog.all.got >= prog.all.total;
    return prog[key] && prog[key].got >= prog[key].total;
  }

  function claimCodexReward(s, key) {
    const def = CODEX_REWARDS[key];
    if (!def) return fail('没有这个奖励');
    if (!s.codexReward) s.codexReward = {};
    if (s.codexReward[key]) return fail('这个奖励已经领过了');
    if (!codexRewardReady(s, key)) return fail('还没集齐');

    s.codexReward[key] = true;
    s.coin += def.coin;
    s.token += def.token;
    s.stats.earned += def.coin;
    log(s, def.name + '：+' + def.coin + ' 金币 +' + def.token + ' Token');
    return ok(def.name + ' +' + def.coin + ' 金币 +' + def.token + ' Token');
  }

  // ---------- 季节切换检测 ----------
  // 记下上次看到的季节，切换时给玩家提示
  function checkSeasonChange(s) {
    const now = currentSeason();
    if (!s.lastSeason) {
      s.lastSeason = now;
      return null;
    }
    if (s.lastSeason === now) return null;
    const from = seasonDef(s.lastSeason);
    const to = seasonDef(now);
    s.lastSeason = now;
    log(s, '季节变换：' + from.full + ' → ' + to.full);
    return { from: from, to: to };
  }

  // ---------- 农场扩建（长期金币出口） ----------
  // 满级后金币过剩，需要大额消耗目标
  // 每项扩建提供永久加成，价格极高（几十万到几百万）
  const EXPANSIONS = [
    { id: 'greenhouse', name: '温室大棚', icon: '🏡', cost: 150000,
      desc: '所有作物生长速度 +15%', effect: { speed: 1.15 }, level: 5 },
    { id: 'irrigation', name: '自动灌溉', icon: '💧', cost: 400000,
      desc: '肥力消耗减半', effect: { fertSave: 0.5 }, level: 6 },
    { id: 'barn', name: '大型谷仓', icon: '🏚️', cost: 900000,
      desc: '所有产物收益 +25%', effect: { yield: 1.25 }, level: 7 },
    { id: 'windmill', name: '风车磨坊', icon: '🌬️', cost: 2000000,
      desc: '动物产出速度 +30%', effect: { petSpeed: 1.3 }, level: 7 },
    { id: 'manor', name: '庄园主宅', icon: '🏰', cost: 5000000,
      desc: '全部收益 +50%，离线全额结算', effect: { yield: 1.5, offlineFull: true }, level: 8 },
  ];

  // ---------- 称号系统（长期成就） ----------
  const TITLES = [
    { id: 'novice',    name: '新手农夫',   need: 0,      stat: 'harvests', desc: '收获 0 次' },
    { id: 'worker',    name: '勤劳农夫',   need: 100,    stat: 'harvests', desc: '收获 100 次' },
    { id: 'expert',    name: '资深农夫',   need: 500,    stat: 'harvests', desc: '收获 500 次' },
    { id: 'master',    name: '农场大师',   need: 2000,   stat: 'harvests', desc: '收获 2000 次' },
    { id: 'legend',    name: '传奇农场主', need: 10000,  stat: 'harvests', desc: '收获 10000 次' },
  ];

  // ---------- 每日挑战（高频目标） ----------
  // 每天随机一个挑战，完成后给 Token
  const CHALLENGES = [
    { id: 'speedrun', name: '极速收获', desc: '在 1 小时内收获 20 次', stat: 'harvests', goal: 20, token: 3 },
    { id: 'petlover', name: '动物之友', desc: '收取 10 次动物产物', stat: 'petJobs', goal: 10, token: 3 },
    { id: 'craftmaster', name: '加工大师', desc: '完成 3 次加工', stat: 'crafted', goal: 3, token: 4 },
    { id: 'recycler', name: '环保达人', desc: '回收 15 份垃圾', stat: 'recycled', goal: 15, token: 2 },
    { id: 'farmer', name: '播种能手', desc: '种下 30 次作物', stat: 'planted', goal: 30, token: 3 },
  ];
  // ---------- 随机事件 ----------
  // 参考星露谷：上线时随机触发，有好有坏，玩家可以选择应对
  const RANDOM_EVENTS = [
    {
      id: 'traveler', name: '旅行商人', icon: '🧳', weight: 12, good: true,
      desc: '一位旅行商人路过，想用低价卖你一些种子',
      choices: [
        { text: '买下（500 金币换 3 颗优质种子）', cost: 500, effect: 'buySeeds' },
        { text: '婉拒', effect: 'none' },
      ],
    },
    {
      id: 'rain_bless', name: '甘霖', icon: '🌧️', weight: 14, good: true,
      desc: '一场及时雨，所有作物生长加速',
      choices: [{ text: '太好了', effect: 'speedBoost' }],
    },
    {
      id: 'crow', name: '乌鸦来袭', icon: '🐦‍⬛', weight: 10, good: false,
      desc: '一群乌鸦盯上了你的菜地',
      choices: [
        { text: '驱赶（花 200 金币）', cost: 200, effect: 'none' },
        { text: '不管它（损失部分作物）', effect: 'crowLose' },
      ],
    },
    {
      id: 'rich_merchant', name: '富商收购', icon: '💼', weight: 10, good: true,
      desc: '有富商想高价收购你仓库里的作物',
      choices: [
        { text: '卖给他（仓库作物按 1.5 倍价）', effect: 'sellHigh' },
        { text: '不卖', effect: 'none' },
      ],
    },
    {
      id: 'lost_animal', name: '迷路的小动物', icon: '🐾', weight: 8, good: true,
      desc: '一只小动物迷路到你的农场',
      choices: [
        { text: '收留它（花 300 金币）', cost: 300, effect: 'adoptRandom' },
        { text: '送它回去', effect: 'none' },
      ],
    },
    {
      id: 'drought', name: '干旱', icon: '🔥', weight: 8, good: false,
      desc: '连续干旱，土地肥力下降',
      choices: [{ text: '知道了', effect: 'fertDown' }],
    },
    {
      id: 'treasure', name: '挖到宝箱', icon: '🎁', weight: 6, good: true,
      desc: '翻地时挖到一个旧箱子',
      choices: [{ text: '打开', effect: 'treasure' }],
    },
    {
      id: 'festival_invite', name: '节日邀请', icon: '🎪', weight: 7, good: true,
      desc: '邻村邀请你参加节日庆典',
      choices: [
        { text: '参加（获得 Token）', effect: 'festivalToken' },
        { text: '不去', effect: 'none' },
      ],
    },
  ];

  // 节日：按游戏内日期固定触发（每 12 天一年，特定天是节日）
  const FESTIVALS = {
    2: { id: 'spring_fest', name: '春耕节', icon: '🌱', desc: '春天的播种庆典', reward: { coin: 3000, token: 3 } },
    5: { id: 'summer_fest', name: '夏日祭', icon: '🎆', desc: '烟花与集市', reward: { coin: 5000, token: 5 } },
    8: { id: 'harvest_fest', name: '丰收节', icon: '🍂', desc: '庆祝一年的收成', reward: { coin: 8000, token: 8 } },
    11: { id: 'winter_fest', name: '冬雪节', icon: '⛄', desc: '围炉夜话', reward: { coin: 10000, token: 10 } },
  };

  // 今天是不是节日
  function todayFestival() {
    const days = daysSinceEpoch();
    const dayInYear = ((days % 12) + 12) % 12;
    const f = FESTIVALS[dayInYear];
    if (!f) return null;
    return { ...f, dayInYear: dayInYear };
  }

  // 触发随机事件：每天最多一次，上线时按概率决定
  function rollRandomEvent(s) {
    const day = today();
    // 今天已经触发过
    if (s.eventLog && s.eventLog.day === day) return s.eventLog.event || null;

    if (!s.eventLog) s.eventLog = {};
    s.eventLog.day = day;

    // 30% 概率触发
    let seed = 0;
    for (let i = 0; i < day.length; i++) seed = (seed * 31 + day.charCodeAt(i)) >>> 0;
    seed = (seed + (s.stats.harvests || 0)) >>> 0;
    const roll = seed % 100;
    if (roll >= 30) {
      s.eventLog.event = null;
      return null;
    }

    // 按权重选一个事件
    const total = RANDOM_EVENTS.reduce((a, e) => a + e.weight, 0);
    let r = (seed >> 8) % total;
    let picked = RANDOM_EVENTS[0];
    for (const e of RANDOM_EVENTS) {
      if (r < e.weight) { picked = e; break; }
      r -= e.weight;
    }

    s.eventLog.event = { id: picked.id, at: Date.now(), resolved: false };
    return picked;
  }

  // 处理事件选择
  function resolveEvent(s, eventId, choiceIndex) {
    const ev = RANDOM_EVENTS.find((e) => e.id === eventId);
    if (!ev) return fail('没有这个事件');
    const choice = ev.choices[choiceIndex];
    if (!choice) return fail('没有这个选项');
    if (choice.cost && s.coin < choice.cost) return fail('金币不够，需要 ' + choice.cost);
    if (choice.cost) s.coin -= choice.cost;

    let msg = '';
    switch (choice.effect) {
      case 'none':
        msg = '什么都没发生';
        break;
      case 'buySeeds': {
        // 给随机 3 颗优质种子
        const crops = Object.keys(CROPS).filter((id) => !CROPS[id].rarity);
        let seed2 = 0;
        for (let i = 0; i < crops.length; i++) seed2 = (seed2 * 31 + crops[i].charCodeAt(0)) >>> 0;
        if (!s.seeds) s.seeds = {};
        for (let k = 0; k < 3; k++) {
          const crop = crops[(seed2 + k * 7) % crops.length];
          const sk = seedKey(crop, 'fine');
          if (!s.seeds[sk]) s.seeds[sk] = { crop: crop, quality: 'fine', n: 0, gene: 0 };
          s.seeds[sk].n += 1;
        }
        msg = '获得 3 颗优质种子';
        break;
      }
      case 'speedBoost':
        s.eventBoost = { speed: 1.3, until: Date.now() + 3600000 };
        msg = '接下来 1 小时作物生长 +30%';
        break;
      case 'crowLose': {
        // 随机毁掉 1-3 块地的作物
        const grown = s.plots.map((p, i) => ({ p, i })).filter((x) => x.p.crop);
        let lost = 0;
        const n = Math.min(grown.length, 1 + (Date.now() % 3));
        for (let k = 0; k < n; k++) {
          const idx = (Date.now() + k * 13) % grown.length;
          if (grown[idx] && grown[idx].p.crop) {
            grown[idx].p.crop = null;
            grown[idx].p.plantedAt = 0;
            lost++;
          }
        }
        msg = lost ? '损失了 ' + lost + ' 块地的作物' : '地里没什么可损失的';
        break;
      }
      case 'sellHigh': {
        const list = storeList(s);
        if (!list.length) { msg = '仓库是空的，富商摇摇头走了'; break; }
        let total = 0;
        list.forEach((row) => {
          const before = s.coin;
          sellFromStore(s, row.crop, row.total);
          total += Math.round((s.coin - before) * 0.5);   // 额外 50%
        });
        s.coin += total;
        msg = '高价卖出，额外获得 ' + total + ' 金币';
        break;
      }
      case 'adoptRandom': {
        const owned = s.pets.map((p) => p.id);
        const avail = Object.keys(PETS).filter((id) => !owned.includes(id) && PETS[id].level <= s.model);
        if (!avail.length) { msg = '没有可收留的动物'; break; }
        const pick = avail[Date.now() % avail.length];
        s.pets.push({ id: pick, mood: 100, moodAt: Date.now(), lastCollect: null });
        msg = '收留了' + PETS[pick].name;
        break;
      }
      case 'fertDown': {
        s.plots.forEach((p) => {
          if (p.crop) p.fertility = Math.max(0, (p.fertility || 100) - 15);
        });
        msg = '所有作物肥力 -15';
        break;
      }
      case 'treasure': {
        const coin = 500 + (Date.now() % 1500);
        const token = 1 + (Date.now() % 3);
        s.coin += coin;
        s.token += token;
        msg = '宝箱里有 ' + coin + ' 金币 + ' + token + ' Token';
        break;
      }
      case 'festivalToken': {
        const t = 3 + (Date.now() % 5);
        s.token += t;
        msg = '节日庆典获得 ' + t + ' Token';
        break;
      }
      default:
        msg = '完成';
    }

    if (s.eventLog && s.eventLog.event) s.eventLog.event.resolved = true;
    log(s, '事件「' + ev.name + '」：' + msg);
    return ok(msg);
  }

  // ---------- 隐藏内容 ----------
  // 满足特定条件才解锁：隐藏作物、隐藏动物、隐藏建筑
  const SECRETS = [
    {
      id: 'golden_apple', kind: 'crop', name: '黄金苹果', icon: '🍎',
      hint: '累计收获 1000 次后，果园深处似乎有什么在发光',
      cond: (s) => (s.stats.harvests || 0) >= 1000,
      unlock: { crop: 'goldenapple' },
    },
    {
      id: 'phoenix_pet', kind: 'pet', name: '凤凰', icon: '🦅',
      hint: '在图鉴集齐所有作物后，天空会传来一声长鸣',
      cond: (s) => {
        const all = Object.keys(CROPS).filter((k) => !CROPS[k].rarity);
        return all.every((k) => s.codex && s.codex.crop && s.codex.crop[k]);
      },
      unlock: { pet: 'phoenix' },
    },
    {
      id: 'sky_garden', kind: 'expansion', name: '空中花园', icon: '🏛️',
      hint: '所有扩建都建好后，云端浮现出一座花园',
      cond: (s) => EXPANSIONS.every((e) => s.expansions && s.expansions[e.id]),
      unlock: { expansion: 'skygarden' },
    },
    {
      id: 'moon_well', kind: 'crop', name: '月光井', icon: '🌕',
      hint: '在冬夜收获 200 次后，井水会映出月亮',
      cond: (s) => (s.stats.harvests || 0) >= 200 && currentSeason() === 'winter',
      unlock: { crop: 'moonwell' },
    },
  ];

  // 检查并解锁隐藏内容
  function checkSecrets(s) {
    if (!s.unlocked) s.unlocked = {};
    const found = [];
    SECRETS.forEach((sec) => {
      if (s.unlocked[sec.id]) return;
      try {
        if (sec.cond(s)) {
          s.unlocked[sec.id] = Date.now();
          found.push(sec);
          log(s, '发现隐藏内容「' + sec.name + '」！');
        }
      } catch (e) { /* 条件不满足时忽略 */ }
    });
    return found;
  }

  // 已发现 / 未发现
  function secretStatus(s) {
    if (!s.unlocked) s.unlocked = {};
    return SECRETS.map((sec) => ({
      id: sec.id, kind: sec.kind, name: sec.name, icon: sec.icon,
      hint: sec.hint,
      found: !!s.unlocked[sec.id],
    }));
  }

  // ---------- 仓库兑换商店（每日刷新） ----------
  // 模板池：每天随机抽 4 个，需求和奖励按稀有度浮动
  const EXCHANGE_POOL = [
    // 肥料类
    { id: 'fert', name: '肥料礼包', icon: '💩', rarity: 'common', give: { fertilizer: 5 }, desc: '5 份肥料', costScale: 1 },
    { id: 'fert_big', name: '肥料大包', icon: '🧪', rarity: 'rare', give: { fertilizer: 20 }, desc: '20 份肥料', costScale: 3 },
    // Token 类
    { id: 'token', name: 'Token 兑换', icon: '⚡', rarity: 'common', give: { token: 1 }, desc: '1 Token', costScale: 1 },
    { id: 'token_big', name: 'Token 大包', icon: '💠', rarity: 'rare', give: { token: 5 }, desc: '5 Token', costScale: 4 },
    { id: 'token_huge', name: 'Token 巨包', icon: '🔷', rarity: 'epic', give: { token: 15 }, desc: '15 Token', costScale: 10 },
    // 种子类
    { id: 'seed', name: '种子包', icon: '🌱', rarity: 'common', give: { seeds: 3 }, desc: '3 颗优质种子', costScale: 1 },
    { id: 'seed_great', name: '精品种子包', icon: '🌿', rarity: 'rare', give: { seedsGreat: 2 }, desc: '2 颗精品种子', costScale: 3 },
    // 神秘
    { id: 'mystery', name: '神秘箱子', icon: '📦', rarity: 'epic', give: { mystery: 1 }, desc: '随机稀有奖励', costScale: 5 },
    // 垃圾回收
    { id: 'trash', name: '垃圾回收包', icon: '♻️', rarity: 'common', give: { trash: 5 }, desc: '5 份随机垃圾', costScale: 1 },
    // 金币
    { id: 'coin', name: '金币袋', icon: '💰', rarity: 'common', give: { coin: 2000 }, desc: '2000 金币', costScale: 2 },
    { id: 'coin_big', name: '金币大袋', icon: '🤑', rarity: 'rare', give: { coin: 12000 }, desc: '12000 金币', costScale: 6 },
  ];

  // 每种作物按价格分级，用于生成合理需求
  function cropTier(crop) {
    const c = CROPS[crop];
    if (!c) return 1;
    if (c.sell <= 60) return 1;
    if (c.sell <= 200) return 2;
    if (c.sell <= 700) return 3;
    if (c.sell <= 3000) return 4;
    return 5;
  }

  // 每日商店：同一天固定，按日期种子生成
  function rollShop(s) {
    const day = today();
    if (s.shop && s.shop.day === day && Array.isArray(s.shop.list) && s.shop.list.length) {
      return s.shop;
    }

    // mulberry32 种子随机
    let seed = 0;
    const str = 'shop:' + day;
    for (let i = 0; i < str.length; i++) seed = (seed * 37 + str.charCodeAt(i)) >>> 0;
    const nextSeed = () => {
      seed = (seed + 0x6D2B79F5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0);
    };

    // 玩家能种/能拿到的作物（按管家等级）
    const availCrops = Object.keys(CROPS).filter((id) => {
      const c = CROPS[id];
      if (c.rarity) return false;
      return c.level <= Math.max(2, s.model);
    });

    // 稀有度权重：普通多、稀有少、史诗极少
    const RARITY_W = { common: 55, rare: 32, epic: 13 };
    const pool = EXCHANGE_POOL.slice();

    // 抽 4 个不重复的模板
    const picked = [];
    const usedIds = new Set();
    for (let k = 0; k < 4; k++) {
      // 按权重选稀有度
      const totalW = Object.values(RARITY_W).reduce((a, b) => a + b, 0);
      let r = nextSeed() % totalW;
      let rarity = 'common';
      for (const key of Object.keys(RARITY_W)) {
        if (r < RARITY_W[key]) { rarity = key; break; }
        r -= RARITY_W[key];
      }
      // 从该稀有度里选一个没用过的
      let cands = pool.filter((p) => p.rarity === rarity && !usedIds.has(p.id));
      if (!cands.length) cands = pool.filter((p) => !usedIds.has(p.id));
      if (!cands.length) break;
      const tpl = cands[nextSeed() % cands.length];
      usedIds.add(tpl.id);

      // 生成需求：按「目标价值」反推需要多少作物
      // 目标价值 = 奖励价值 × 溢价系数（玩家用作物换物品，应该比直接卖更划算一点）
      const rewardValue = (() => {
        const g = tpl.give;
        if (g.token) return g.token * 900;          // Token 稀缺，1 个约值 900 金币
        if (g.fertilizer) return g.fertilizer * 45;
        if (g.coin) return g.coin * 1.25;            // 金币袋略亏
        if (g.seeds) return g.seeds * 350;
        if (g.seedsGreat) return g.seedsGreat * 1100;
        if (g.trash) return g.trash * 25;
        if (g.mystery) return 8000;
        return 1000;
      })();
      // 玩家需要付出约 60-80% 的价值（换东西比卖钱划算）
      const needValue = rewardValue * 0.7;

      const needCount = tpl.costScale >= 4 ? 2 : 1;
      const need = {};
      const usedCrops = new Set();
      for (let n = 0; n < needCount; n++) {
        let crop = null;
        for (let tries = 0; tries < 20; tries++) {
          const c = availCrops[nextSeed() % availCrops.length];
          if (!usedCrops.has(c)) { crop = c; break; }
        }
        if (!crop) crop = availCrops[nextSeed() % availCrops.length];
        usedCrops.add(crop);
        // 按作物价值反推数量，平摊到 needCount 种作物
        const cropValue = Math.max(1, CROPS[crop].sell);
        const share = needValue / needCount;
        // 上限放宽到 60，避免便宜作物因封顶而变得过于廉价
        const qty = Math.max(1, Math.min(60, Math.round(share / cropValue)));
        need[crop] = qty;
      }

      picked.push({
        uid: 'shop_' + k,
        tplId: tpl.id,
        name: tpl.name,
        icon: tpl.icon,
        rarity: tpl.rarity,
        desc: tpl.desc,
        give: tpl.give,
        need: need,
        bought: false,
      });
    }

    s.shop = { day: day, list: picked };
    return s.shop;
  }

  // 按 uid 找当天商店项
  function shopItemById(s, uid) {
    const shop = rollShop(s);
    return shop.list.find((x) => x.uid === uid) || null;
  }

  // 检查能否兑换
  function canExchange(s, uid) {
    const item = shopItemById(s, uid);
    if (!item) return { ok: false, msg: '商店里没有这个物品' };
    if (item.bought) return { ok: false, msg: '今天已经买过了' };
    for (const crop of Object.keys(item.need)) {
      if (storeCount(s, crop) < item.need[crop]) {
        return { ok: false, msg: '缺少' + (CROPS[crop] ? CROPS[crop].name : crop) };
      }
    }
    return { ok: true };
  }

  function doExchange(s, uid) {
    const item = shopItemById(s, uid);
    if (!item) return fail('商店里没有这个物品');
    const chk = canExchange(s, uid);
    if (!chk.ok) return fail(chk.msg);

    // 扣作物
    Object.keys(item.need).forEach((crop) => {
      storeQTake(s, crop, item.need[crop]);
    });

    // 给奖励
    const parts = [];
    const give = item.give;
    if (give.fertilizer) {
      s.fertilizer = (s.fertilizer || 0) + give.fertilizer;
      parts.push('+' + give.fertilizer + ' 肥料');
    }
    if (give.token) {
      s.token += give.token;
      parts.push('+' + give.token + ' Token');
    }
    if (give.coin) {
      s.coin += give.coin;
      s.stats.earned += give.coin;
      parts.push('+' + fmtShort(give.coin) + ' 金币');
    }
    if (give.seeds || give.seedsGreat) {
      if (!s.seeds) s.seeds = {};
      const n = give.seeds || give.seedsGreat || 0;
      const quality = give.seedsGreat ? 'great' : 'fine';
      const crops = Object.keys(CROPS).filter((k) => !CROPS[k].rarity && CROPS[k].level <= Math.max(3, s.model));
      for (let k = 0; k < n; k++) {
        const crop = crops[(nextRand()) % crops.length];
        const sk = seedKey(crop, quality);
        if (!s.seeds[sk]) s.seeds[sk] = { crop: crop, quality: quality, n: 0, gene: 0 };
        s.seeds[sk].n += 1;
      }
      parts.push('+' + n + ' 颗' + QUALITIES[quality].name + '种子');
    }
    if (give.trash) {
      const types = Object.keys(TRASH_TYPES);
      for (let k = 0; k < give.trash; k++) {
        addTrash(s, types[nextRand() % types.length], 1);
      }
      parts.push('+' + give.trash + ' 份垃圾');
    }
    if (give.mystery) {
      const roll = nextRand() % 3;
      if (roll === 0) { s.coin += 5000; parts.push('+5000 金币'); }
      else if (roll === 1) { s.token += 8; parts.push('+8 Token'); }
      else { s.fertilizer = (s.fertilizer || 0) + 30; parts.push('+30 肥料'); }
    }

    item.bought = true;
    s.stats.exchanges = (s.stats.exchanges || 0) + 1;
    const msg = parts.join(' ');
    log(s, '兑换「' + item.name + '」：' + msg);
    return ok(msg);
  }

  // 简单的随机整数（用于奖励内容，不需要确定性）
  function nextRand() { return Math.floor(Math.random() * 1000000); }

  // 数字缩写（1.2k / 3.4万）
  function fmtShort(n) {
    if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  // 领取节日奖励
  function claimFestival(s) {
    const f = todayFestival();
    if (!f) return fail('今天不是节日');
    const dayKey = daysSinceEpoch();
    if (s.festivalClaimed === dayKey) return fail('今天已经领过了');
    s.festivalClaimed = dayKey;
    s.coin += f.reward.coin;
    s.token += f.reward.token;
    s.stats.earned += f.reward.coin;
    log(s, '庆祝「' + f.name + '」+' + f.reward.coin + ' 金币 +' + f.reward.token + ' Token');
    return ok('+' + f.reward.coin + ' 金币 +' + f.reward.token + ' Token');
  }

  // ---------- 浇水照料 ----------
  // 每块地可以浇一次水，生长时间缩短 20%
  // 每天有浇水次数上限；下雨天自动浇水（不消耗次数）
  const WATER_BOOST = 0.1;        // 缩短 10% 生长时间
  const WATER_PER_DAY_BASE = 10;  // 每日浇水次数（固定，不随等级提升）

  // 每日浇水上限
  function waterLimit(s) {
    return WATER_PER_DAY_BASE;
  }

  // 今天还能浇几次
  function waterLeft(s) {
    const day = today();
    if (!s.waterLog || s.waterLog.day !== day) return waterLimit(s);
    return Math.max(0, waterLimit(s) - (s.waterLog.used || 0));
  }

  // 下雨/暴雨时自动浇水
  function isRainyWeather() {
    const w = weatherFor(today(), currentSeason());
    return w.key === 'rain' || w.key === 'storm';
  }

  // 给一块地浇水
  function waterPlot(s, i) {
    const p = s.plots[i];
    if (!p) return fail('没有这块地');
    if (!p.crop) return fail('这块地没有作物');
    if (cropReady(p, s)) return fail('已经成熟了');
    if (p.watered) return fail('已经浇过水了');

    // 下雨天自动浇水，不消耗次数
    const rainy = isRainyWeather();
    if (!rainy) {
      const left = waterLeft(s);
      if (left <= 0) return fail('今天的浇水次数用完了');
      const day = today();
      if (!s.waterLog || s.waterLog.day !== day) s.waterLog = { day: day, used: 0 };
      s.waterLog.used += 1;
    }

    // 缩短剩余生长时间
    const total = growMsOf(p, s);
    const elapsed = Date.now() - p.plantedAt;
    const remain = Math.max(0, total - elapsed);
    p.plantedAt -= remain * WATER_BOOST;
    p.watered = true;
    s.stats.watered = (s.stats.watered || 0) + 1;

    const gain = Math.round(WATER_BOOST * 100);
    return ok(rainy ? '下雨天自动浇水，生长加快 ' + gain + '%' : '浇水成功，生长加快 ' + gain + '%');
  }

  // 一键浇所有未浇水的作物
  function waterAll(s) {
    const targets = [];
    s.plots.forEach((p, i) => {
      if (p.crop && !p.watered && !cropReady(p, s)) targets.push(i);
    });
    if (!targets.length) return fail('没有需要浇水的作物');

    const rainy = isRainyWeather();
    const left = rainy ? 999 : waterLeft(s);
    if (left <= 0) return fail('今天的浇水次数用完了');

    let done = 0;
    for (const i of targets) {
      if (!rainy && done >= left) break;
      const r = waterPlot(s, i);
      if (r.ok) done += 1;
    }
    if (!done) return fail('没能浇水');
    return ok('浇了 ' + done + ' 块地' + (rainy ? '（下雨天免费）' : ''));
  }

  // 种植时重置浇水状态
  function resetWater(p) {
    p.watered = false;
  }

  // ---------- 天气影响操作 ----------
  // 只有降雪会让露地作物停止生长（大风不吹倒作物，只影响产量）
  // 检查并应用天气影响（每次上线调用）
  function applyWeatherEffects(s) {
    const day = today();
    if (s.weatherLog && s.weatherLog.day === day) return { frozen: 0 };

    const w = weatherFor(day, currentSeason());
    let frozen = 0;

    if (w.key === 'snow') {
      // 降雪：露地作物（非温室）生长暂停
      frozen = s.plots.filter((p) => p.crop).length;
    }

    s.weatherLog = { day: day, frozen: frozen };
    return { frozen: frozen };
  }

  // 一块地是否被天气冻结生长
  function plotFrozen(p) {
    if (!p.crop) return false;
    const w = weatherFor(today(), currentSeason());
    return w.key === 'snow';
  }

  // 作物是否因天气停止生长（降雪且没有温室）
  function growthPaused(p, s) {
    if (!p.crop) return false;
    const w = weatherFor(today(), currentSeason());
    if (w.key !== 'snow') return false;
    // 有温室扩建则免疫
    if (s && hasExpansion(s, 'greenhouse')) return false;
    return true;
  }

  // ---------- 垃圾回收站 ----------
  // 把「垃圾」投入农场，转化为肥料或 Token
  // 垃圾来源：抽蛋的普通蛋、加工失败品、以及每天自然产生的「杂草」
  const TRASH_TYPES = {
    weed:    { name: '杂草',   icon: '🌿', weight: 1, compost: 1, tokenChance: 0.02 },
    scrap:   { name: '废料',   icon: '🔩', weight: 2, compost: 2, tokenChance: 0.05 },
    eggshell:{ name: '蛋壳',   icon: '🥚', weight: 1, compost: 2, tokenChance: 0.03 },
    spoiled: { name: '变质品', icon: '🗑️', weight: 3, compost: 4, tokenChance: 0.08 },
  };

  // 肥料：使用后加速作物生长
  const FERTILIZER_BOOST = 0.5;   // 缩短 50% 剩余时间

  function addTrash(s, type, n) {
    if (!TRASH_TYPES[type]) return;
    if (!s.trash) s.trash = {};
    s.trash[type] = (s.trash[type] || 0) + (n || 1);
  }

  function trashTotal(s) {
    if (!s.trash) return 0;
    return Object.keys(s.trash).reduce((sum, k) => sum + (s.trash[k] || 0), 0);
  }

  // 回收：消耗垃圾，换肥料或 Token
  // 每 3 份垃圾 = 1 份肥料；每 20 份垃圾额外有概率给 Token
  function recycleTrash(s, type) {
    const def = TRASH_TYPES[type];
    if (!def) return fail('没有这种垃圾');
    const have = (s.trash && s.trash[type]) || 0;
    if (have < 1) return fail('没有可回收的' + def.name);

    s.trash[type] = have - 1;
    if (s.trash[type] <= 0) delete s.trash[type];

    // 累计堆肥点数
    s.compost = (s.compost || 0) + def.compost;
    s.stats.recycled = (s.stats.recycled || 0) + 1;

    // 每 3 点堆肥换 1 份肥料
    let fertGain = 0;
    while (s.compost >= 3) {
      s.compost -= 3;
      s.fertilizer = (s.fertilizer || 0) + 1;
      fertGain += 1;
    }

    // 概率出 Token
    let tokenGain = 0;
    if (Math.random() < def.tokenChance) {
      tokenGain = 1;
      s.token += 1;
    }

    const parts = [];
    if (fertGain) parts.push('+' + fertGain + ' 肥料');
    if (tokenGain) parts.push('+' + tokenGain + ' Token');
    if (!parts.length) parts.push('堆肥 +' + def.compost + '（攒满 3 点换肥料）');

    log(s, '回收' + def.name + '：' + parts.join(' '));
    return ok(parts.join(' '));
  }

  // 一键回收所有垃圾
  function recycleAll(s) {
    const total = trashTotal(s);
    if (!total) return fail('没有垃圾可回收');
    let fert = 0;
    let token = 0;
    const types = Object.keys(s.trash || {});
    types.forEach((type) => {
      const n = s.trash[type] || 0;
      for (let k = 0; k < n; k++) {
        const before = s.fertilizer || 0;
        const beforeToken = s.token;
        const r = recycleTrash(s, type);
        if (r.ok) {
          fert += (s.fertilizer || 0) - before;
          token += s.token - beforeToken;
        }
      }
    });
    const parts = [];
    if (fert) parts.push('+' + fert + ' 肥料');
    if (token) parts.push('+' + token + ' Token');
    return ok('回收 ' + total + ' 份垃圾，' + (parts.join(' ') || '已堆肥'));
  }

  // 使用肥料：加速一块地的作物
  function useFertilizer(s, i) {
    if ((s.fertilizer || 0) <= 0) return fail('没有肥料');
    const p = s.plots[i];
    if (!p || !p.crop) return fail('这块地没有作物');
    if (cropReady(p, s)) return fail('已经成熟了');
    s.fertilizer -= 1;
    // 把种植时间往前推，等效于缩短剩余时间
    const total = growMsOf(p, s);
    const elapsed = Date.now() - p.plantedAt;
    const remain = Math.max(0, total - elapsed);
    p.plantedAt -= remain * FERTILIZER_BOOST;
    return ok('施肥成功，剩余时间缩短 ' + Math.round(FERTILIZER_BOOST * 100) + '%');
  }

  // 每天自然产生一些杂草（离线时补算）
  function generateWeeds(s) {
    const day = today();
    if (s.lastWeedDay === day) return 0;
    s.lastWeedDay = day;
    const n = 1 + Math.floor(Math.random() * 3);   // 1-3 株
    addTrash(s, 'weed', n);
    return n;
  }

  // ---------- 农场扩建 ----------
  function expansionById(id) { return EXPANSIONS.find((e) => e.id === id); }

  function hasExpansion(s, id) {
    return !!(s.expansions && s.expansions[id]);
  }

  // 扩建带来的永久加成汇总
  function expansionBonus(s) {
    const out = { speed: 1, yield: 1, petSpeed: 1, fertSave: 1, offlineFull: false };
    if (!s.expansions) return out;
    EXPANSIONS.forEach((e) => {
      if (!s.expansions[e.id]) return;
      if (e.effect.speed) out.speed *= e.effect.speed;
      if (e.effect.yield) out.yield *= e.effect.yield;
      if (e.effect.petSpeed) out.petSpeed *= e.effect.petSpeed;
      if (e.effect.fertSave) out.fertSave *= e.effect.fertSave;
      if (e.effect.offlineFull) out.offlineFull = true;
    });
    return out;
  }

  function buyExpansion(s, id) {
    const e = expansionById(id);
    if (!e) return fail('没有这项扩建');
    if (hasExpansion(s, id)) return fail('已经建过了');
    if (s.model < e.level) return fail('管家 Lv.' + e.level + ' 解锁');
    if (s.coin < e.cost) return fail('金币不够，需要 ' + e.cost);
    s.coin -= e.cost;
    if (!s.expansions) s.expansions = {};
    s.expansions[id] = Date.now();
    log(s, '建成「' + e.name + '」：' + e.desc);
    return ok('建成「' + e.name + '」');
  }

  // ---------- 称号 ----------
  function currentTitle(s) {
    let cur = TITLES[0];
    TITLES.forEach((t) => {
      if ((s.stats[t.stat] || 0) >= t.need) cur = t;
    });
    return cur;
  }

  function nextTitle(s) {
    const idx = TITLES.indexOf(currentTitle(s));
    return TITLES[idx + 1] || null;
  }

  // ---------- 每日挑战 ----------
  function rollChallenge(s) {
    const day = today();
    if (s.challenge && s.challenge.day === day) return s.challenge;

    // 用日期做种子，同一天固定
    let seed = 0;
    for (let i = 0; i < day.length; i++) seed = (seed * 31 + day.charCodeAt(i)) >>> 0;
    const pick = CHALLENGES[seed % CHALLENGES.length];

    s.challenge = {
      day: day,
      id: pick.id,
      name: pick.name,
      desc: pick.desc,
      stat: pick.stat,
      goal: pick.goal,
      token: pick.token,
      base: s.stats[pick.stat] || 0,
      claimed: false,
    };
    return s.challenge;
  }

  function challengeState(s) {
    const c = rollChallenge(s);
    const now = s.stats[c.stat] || 0;
    const progress = Math.min(c.goal, now - c.base);
    return {
      id: c.id, name: c.name, desc: c.desc,
      progress: progress, goal: c.goal,
      done: progress >= c.goal, claimed: !!c.claimed,
      token: c.token,
    };
  }

  function claimChallenge(s) {
    const st = challengeState(s);
    if (st.claimed) return fail('今天已经完成过了');
    if (!st.done) return fail('还没完成');
    s.challenge.claimed = true;
    s.token += st.token;
    log(s, '完成每日挑战「' + st.name + '」+' + st.token + ' Token');
    return ok('+' + st.token + ' Token');
  }

  // ---------- 作物品质 ----------
  // 每次收获随机出品质：普通 / 优质 / 精品 / 极品
  // 品质影响售价，也用于订单交付要求
  const QUALITIES = {
    normal: { name: '普通', icon: '', mul: 1.0, weight: 70, color: '#9CA3AF' },
    fine:   { name: '优质', icon: '✨', mul: 1.35, weight: 22, color: '#60A5FA' },
    great:  { name: '精品', icon: '💫', mul: 1.8, weight: 7, color: '#A855F7' },
    perfect:{ name: '极品', icon: '👑', mul: 2.6, weight: 1, color: '#F59E0B' },
  };
  const QUALITY_ORDER = ['normal', 'fine', 'great', 'perfect'];

  // 肥力越高，出好品质概率越大
  function rollQuality(fertility) {
    const fert = typeof fertility === 'number' ? fertility : 100;
    // 肥力 100 时权重不变；肥力 0 时好品质概率减半
    const boost = 0.5 + 0.5 * (fert / 100);
    let r = Math.random() * 100;
    // 把非普通品质的权重按 boost 缩放
    const weights = QUALITY_ORDER.map((k, i) => {
      const q = QUALITIES[k];
      return i === 0 ? q.weight : q.weight * boost;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    // 归一化到 100
    let acc = 0;
    const scaled = weights.map((w) => (w / total) * 100);
    for (let i = 0; i < scaled.length; i++) {
      acc += scaled[i];
      if (r < acc) return QUALITY_ORDER[i];
    }
    return 'normal';
  }

  // ---------- 订单系统 ----------
  // 每天刷新 3 个订单，要求交付指定数量的作物，给丰厚回报
  const ORDER_TEMPLATES = [
    { name: '餐厅采购',   icon: '🍽️', scale: 1.0, reward: 2.2 },
    { name: '集市批发',   icon: '🧺', scale: 2.0, reward: 2.0 },
    { name: '出口贸易',   icon: '🚢', scale: 4.0, reward: 2.6 },
    { name: '邻居委托',   icon: '🏡', scale: 1.5, reward: 2.1 },
    { name: '节日供应',   icon: '🎊', scale: 3.0, reward: 3.0 },
  ];

  function rollOrders(s) {
    const day = today();
    if (s.orders && s.orders.day === day && Array.isArray(s.orders.list) && s.orders.list.length) {
      return s.orders;
    }

    // 用 mulberry32 做种子随机（比 LCG 更可靠，不会因浮点精度退化）
    let seed = 0;
    for (let i = 0; i < day.length; i++) seed = (seed * 37 + day.charCodeAt(i)) >>> 0;
    const nextSeed = () => {
      seed = (seed + 0x6D2B79F5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0);
    };

    // 只从「玩家可能已经解锁」的作物里选（按管家等级过滤）
    const cropIds = Object.keys(CROPS).filter((id) => {
      const c = CROPS[id];
      // 只出普通作物订单，稀有/可重复作物不出订单（避免数量要求过高）
      if (c.rarity || c.regrow > 0) return false;
      return c.level <= Math.max(3, s.model);
    });

    const list = [];
    const usedCrops = new Set();
    const usedTpls = new Set();

    for (let i = 0; i < 3; i++) {
      // 尽量选没用过的作物，保证订单有变化
      let cropId = null;
      for (let tries = 0; tries < 40; tries++) {
        const pick = cropIds[nextSeed() % cropIds.length];
        if (!usedCrops.has(pick)) { cropId = pick; break; }
      }
      if (!cropId) cropId = cropIds[nextSeed() % cropIds.length];
      usedCrops.add(cropId);

      const crop = CROPS[cropId];

      // 选一个没用过的模板
      let tpl = null;
      for (let tries = 0; tries < 20; tries++) {
        const t = ORDER_TEMPLATES[nextSeed() % ORDER_TEMPLATES.length];
        if (!usedTpls.has(t.name)) { tpl = t; break; }
      }
      if (!tpl) tpl = ORDER_TEMPLATES[nextSeed() % ORDER_TEMPLATES.length];
      usedTpls.add(tpl.name);

      // 数量：作物越贵，要求数量越少；总量封顶，避免出现"要 15 个"这种离谱要求
      let baseQty;
      if (crop.sell <= 100) baseQty = 2 + (nextSeed() % 4);        // 便宜作物 2-5
      else if (crop.sell <= 500) baseQty = 2 + (nextSeed() % 3);   // 中等 2-4
      else baseQty = 1 + (nextSeed() % 2);                          // 贵 1-2
      let qty = Math.max(1, Math.round(baseQty * tpl.scale * 0.5));
      // 封顶：按作物价格决定上限
      const cap = crop.sell <= 100 ? 10 : crop.sell <= 500 ? 6 : 3;
      qty = Math.min(qty, cap);

      // 奖励：作物价值 × 数量 × 倍率
      const reward = Math.round(crop.sell * qty * tpl.reward);
      const token = (nextSeed() % 100) < 30 ? 1 + Math.floor(qty / 4) : 0;

      list.push({
        id: 'order_' + i,
        name: tpl.name,
        icon: tpl.icon,
        crop: cropId,
        qty: qty,
        reward: reward,
        token: token,
        done: false,
      });
    }

    s.orders = { day: day, list: list };
    return s.orders;
  }

  // 交付订单：从仓库扣作物，发奖励
  function deliverOrder(s, id) {
    const orders = rollOrders(s);
    const order = orders.list.find((o) => o.id === id);
    if (!order) return fail('没有这个订单');
    if (order.done) return fail('这个订单已完成');
    const have = storeCount(s, order.crop);
    if (have < order.qty) {
      return fail('仓库里' + CROPS[order.crop].name + '不够（有 ' + have + '，需要 ' + order.qty + '）');
    }
    s.store[order.crop] = have - order.qty;
    if (s.store[order.crop] <= 0) delete s.store[order.crop];
    s.coin += order.reward;
    s.token += order.token;
    s.stats.earned += order.reward;
    s.stats.orders = (s.stats.orders || 0) + 1;
    order.done = true;
    log(s, '完成' + order.name + '：+' + order.reward + ' 金币' + (order.token ? ' +' + order.token + ' Token' : ''));
    return ok('+' + order.reward + ' 金币' + (order.token ? ' +' + order.token + ' Token' : ''));
  }

  // ---------- 天气预报（未来 3 天） ----------
  function forecast(days) {
    const n = days || 3;
    const out = [];
    // 用 Date.now() 作基准，和 weatherFor 的 today() 保持一致
    const base = Date.now();
    for (let i = 1; i <= n; i++) {
      const d = new Date(base + i * 86400000);
      const dayKey = d.toDateString();
      const season = currentSeason(d.getTime());
      const w = weatherFor(dayKey, season);
      out.push({
        offset: i,
        date: d,
        label: i === 1 ? '明天' : i === 2 ? '后天' : i + '天后',
        season: season,
        weather: w,
      });
    }
    return out;
  }

  // ---------- 土地连片加成 ----------
  // 相邻（上下左右）种同一种作物时，产量提升
  // 2 块相连 +10%，3 块 +20%，4 块以上 +35%
  function neighborIndices(i, cols) {
    const c = cols || 4;
    const row = Math.floor(i / c);
    const col = i % c;
    const out = [];
    if (row > 0) out.push(i - c);          // 上
    if (col > 0) out.push(i - 1);          // 左
    if (col < c - 1) out.push(i + 1);      // 右
    out.push(i + c);                        // 下（调用方检查越界）
    return out.filter((x) => x >= 0);
  }

  // 计算某块地的连片数量（含自己）
  // cols 优先用显式传入的，否则用 state 里记录的列数，最后回退 4
  function clusterSize(s, i, cols) {
    const p = s.plots[i];
    if (!p || !p.crop) return 0;
    const c = cols || s.plotCols || 4;
    const target = p.crop;
    const visited = new Set();
    const stack = [i];
    while (stack.length) {
      const cur = stack.pop();
      if (visited.has(cur)) continue;
      const cp = s.plots[cur];
      if (!cp || cp.crop !== target) continue;
      visited.add(cur);
      neighborIndices(cur, c).forEach((n) => {
        if (n < s.plots.length && !visited.has(n)) stack.push(n);
      });
    }
    return visited.size;
  }

  // 连片加成倍率
  function clusterBonus(s, i, cols) {
    const n = clusterSize(s, i, cols);
    if (n >= 4) return { mul: 1.35, count: n, label: '连片×4' };
    if (n === 3) return { mul: 1.2, count: n, label: '连片×3' };
    if (n === 2) return { mul: 1.1, count: n, label: '连片×2' };
    return { mul: 1, count: n, label: '' };
  }

  // ---------- 作物杂交 ----------
  // 两种作物杂交出新品种，需要配方
  const HYBRIDS = [
    { id: 'sweetcorn', name: '水果玉米', icon: '🌽', parents: ['corn', 'strawberry'],
      level: 3, cost: 200, growMs: 3 * MINUTE, sell: 320, color: '#fbbf24', season: 'summer', regrow: 0,
      desc: '玉米 + 草莓' },
    { id: 'cherrytomato', name: '樱桃番茄', icon: '🍒', parents: ['tomato', 'strawberry'],
      level: 4, cost: 400, growMs: 6 * MINUTE, sell: 780, color: '#dc2626', season: 'summer', regrow: 0,
      desc: '番茄 + 草莓' },
    { id: 'goldpumpkin', name: '黄金南瓜', icon: '🎃', parents: ['pumpkin', 'corn'],
      level: 5, cost: 800, growMs: 15 * MINUTE, sell: 2400, color: '#f59e0b', season: 'autumn', regrow: 0,
      desc: '南瓜 + 玉米' },
    { id: 'moonflower', name: '月华花', icon: '🌼', parents: ['star', 'mushroom'],
      level: 7, cost: 2000, growMs: 40 * MINUTE, sell: 6800, color: '#fde68a', season: 'winter', regrow: 0,
      desc: '星星果 + 蘑菇' },
  ];

  function hybridById(id) { return HYBRIDS.find((h) => h.id === id); }

  // 找出某作物可以杂交出的品种
  function hybridOptions(cropA, cropB) {
    const pair = [cropA, cropB].sort().join('+');
    return HYBRIDS.filter((h) => h.parents.slice().sort().join('+') === pair);
  }

  // 是否已解锁某杂交品种
  function hasHybrid(s, id) {
    return !!(s.hybrids && s.hybrids[id]);
  }

  // 杂交：消耗两个亲本各 1 个（从仓库），解锁新品种
  function crossBreed(s, parentA, parentB) {
    if (parentA === parentB) return fail('需要两种不同的作物');
    if (storeCount(s, parentA) < 1) return fail('仓库里没有' + CROPS[parentA].name);
    if (storeCount(s, parentB) < 1) return fail('仓库里没有' + CROPS[parentB].name);

    const options = hybridOptions(parentA, parentB);
    if (!options.length) return fail('这两种作物杂交不出新品种');

    const h = options[0];
    if (s.model < h.level) return fail('管家 Lv.' + h.level + ' 才能解锁' + h.name);
    if (hasHybrid(s, h.id)) return fail('已经解锁过' + h.name + '了');

    // 消耗亲本
    s.store[parentA] -= 1;
    if (s.store[parentA] <= 0) delete s.store[parentA];
    s.store[parentB] -= 1;
    if (s.store[parentB] <= 0) delete s.store[parentB];

    // 解锁新品种
    if (!s.hybrids) s.hybrids = {};
    s.hybrids[h.id] = Date.now();
    // 把杂交品种注册进 CROPS（运行时）
    if (!CROPS[h.id]) CROPS[h.id] = h;
    unlockCodex(s, 'crop', h.id);

    log(s, '杂交成功：' + h.name + '（' + h.desc + '）');
    return ok('杂交成功！解锁「' + h.name + '」');
  }

  // 开局时把所有已解锁的杂交品种注册进 CROPS
  function syncHybrids(s) {
    if (!s.hybrids) return;
    Object.keys(s.hybrids).forEach((id) => {
      const h = hybridById(id);
      if (h && !CROPS[id]) CROPS[id] = h;
    });
  }

  // ---------- 季节活动 ----------
  // 每个季节有一个限时活动，完成给丰厚奖励
  const SEASON_EVENTS = {
    spring: {
      id: 'blossom', name: '春日赏花', icon: '🌸',
      desc: '在春天收获 30 次作物', stat: 'harvests', goal: 30,
      reward: { coin: 5000, token: 5 },
    },
    summer: {
      id: 'sunfest', name: '夏日祭典', icon: '🎆',
      desc: '在夏天完成 10 次订单', stat: 'orders', goal: 10,
      reward: { coin: 8000, token: 8 },
    },
    autumn: {
      id: 'harvestfest', name: '秋收庆典', icon: '🍂',
      desc: '在秋天收获 50 次作物', stat: 'harvests', goal: 50,
      reward: { coin: 12000, token: 12 },
    },
    winter: {
      id: 'newyear', name: '冬雪迎新', icon: '❄️',
      desc: '在冬天收取 20 次动物产物', stat: 'petJobs', goal: 20,
      reward: { coin: 15000, token: 15 },
    },
  };

  function currentEvent(s) {
    const season = currentSeason();
    const ev = SEASON_EVENTS[season];
    if (!ev) return null;
    // 记录活动开始时的统计基线
    if (!s.eventBase || s.eventBase.season !== season) {
      s.eventBase = { season: season, base: s.stats[ev.stat] || 0 };
    }
    const now = s.stats[ev.stat] || 0;
    const progress = Math.min(ev.goal, now - s.eventBase.base);
    const claimed = !!(s.eventClaimed && s.eventClaimed[season]);
    return {
      season: season,
      id: ev.id, name: ev.name, icon: ev.icon, desc: ev.desc,
      stat: ev.stat,
      progress: progress, goal: ev.goal,
      done: progress >= ev.goal,
      claimed: claimed,
      reward: ev.reward,
    };
  }

  function claimEvent(s) {
    const ev = currentEvent(s);
    if (!ev) return fail('当前没有活动');
    if (ev.claimed) return fail('这个活动已经领过了');
    if (!ev.done) return fail('还没完成');
    if (!s.eventClaimed) s.eventClaimed = {};
    s.eventClaimed[ev.season] = true;
    s.coin += ev.reward.coin;
    s.token += ev.reward.token;
    s.stats.earned += ev.reward.coin;
    log(s, '完成季节活动「' + ev.name + '」+' + ev.reward.coin + ' 金币 +' + ev.reward.token + ' Token');
    return ok('+' + ev.reward.coin + ' 金币 +' + ev.reward.token + ' Token');
  }

  function offlineReport(s) {
    const ready = s.plots.filter((p) => cropReady(p, s)).length;
    const petsDone = s.pets.filter(petJobDone).length;
    const jobIsDone = !!s.job && jobDone(s);
    const items = [];
    if (ready) items.push(ready + ' 块地的作物成熟了');
    if (petsDone) items.push(petsDone + ' 只宠物打工回来了');
    if (jobIsDone) items.push('工作做完了，工钱待领');
    return { items: items, awayMs: Date.now() - (s.lastSeen || Date.now()) };
  }

  const api = {
    CROPS: CROPS, PETS: PETS, MODELS: MODELS, JOBS: JOBS,
    SOILS: SOILS, SOIL_ORDER: SOIL_ORDER,
    ACHIEVEMENTS: ACHIEVEMENTS, EGG_COST: EGG_COST, EGG_POOL: EGG_POOL,
    MAX_PLOTS: MAX_PLOTS, FEED_COST: FEED_COST,
    freshState: freshState, load: load, save: save, migrate: migrate,
    jobBonus: jobBonus, tokenPrice: tokenPrice,
    soilOf: soilOf, sellOf: sellOf, growMsOf: growMsOf,
    cropReady: cropReady, cropProgress: cropProgress, cropReadyAt: cropReadyAt,
    nextSoil: nextSoil, unlockCost: unlockCost,
    petMood: petMood, petWorking: petWorking, petJobDone: petJobDone, petJobEnd: petJobEnd, petReward: petReward,
    jobDone: jobDone, jobReward: jobReward,
    plant: plant, harvest: harvest, harvestAll: harvestAll,
    exchange: exchange, upgradeModel: upgradeModel,
    unlockPlot: unlockPlot, upgradeSoil: upgradeSoil,
    startJob: startJob, claimJob: claimJob,
    adoptPet: adoptPet, sendPet: sendPet, collectPet: collectPet, feedPet: feedPet,
    claimDaily: claimDaily, offlineReport: offlineReport,
    // 成就
    listAchievements: listAchievements, claimAchievement: claimAchievement, pendingAchievements: pendingAchievements,
    // 每日任务
    listQuests: listQuests, claimQuest: claimQuest, pendingQuests: pendingQuests,
    // 抽蛋
    drawEgg: drawEgg, rollEgg: rollEgg, eggTotalWeight: eggTotalWeight,
    // 管家收益
    modelDef: modelDef, modelYield: modelYield, modelSpeed: modelSpeed, hasPerk: hasPerk, PERK_LEVEL: PERK_LEVEL,
    plantAll: plantAll, autoHarvest: autoHarvest,
    // 仓库与加工
    RECIPES: RECIPES, recipeById: recipeById,
    storeCount: storeCount, sellFromStore: sellFromStore,
    canCraft: canCraft, startCraft: startCraft, collectCraft: collectCraft,
    craftDone: craftDone, craftLeftMs: craftLeftMs, sellMade: sellMade,
    // 皮肤
    THEMES: THEMES, themeById: themeById, buyTheme: buyTheme, useTheme: useTheme,
    // 图鉴
    unlockCodex: unlockCodex, codexProgress: codexProgress,
    // 离线结算
    settleOffline: settleOffline, claimOffline: claimOffline, offlineRate: offlineRate,
    // 季节与天气
    SEASONS: SEASONS, SEASON_ORDER: SEASON_ORDER, WEATHERS: WEATHERS,
    currentSeason: currentSeason, seasonBonusFor: seasonBonusFor,
    seasonProgress: seasonProgress, SEASON_DAYS: SEASON_DAYS, daysSinceEpoch: daysSinceEpoch,
    weatherFor: weatherFor, environment: environment, checkSeasonChange: checkSeasonChange,
    // 存档导入导出
    exportSave: exportSave, importSave: importSave, saveSummary: saveSummary,
    // 图鉴奖励
    CODEX_REWARDS: CODEX_REWARDS, codexRewardReady: codexRewardReady, claimCodexReward: claimCodexReward,
    // 可重复收获
    cropRoundInfo: cropRoundInfo,
    // 土地肥力
    FERTILITY_MAX: FERTILITY_MAX,
    // 垃圾回收
    TRASH_TYPES: TRASH_TYPES,
    trashTotal: trashTotal, recycleTrash: recycleTrash, recycleAll: recycleAll,
    useFertilizer: useFertilizer,
    // 扩建 / 称号 / 挑战
    EXPANSIONS: EXPANSIONS,
    hasExpansion: hasExpansion,
    buyExpansion: buyExpansion,
    currentTitle: currentTitle,
    challengeState: challengeState, claimChallenge: claimChallenge,
    // 品质 / 订单 / 预报
    QUALITIES: QUALITIES, QUALITY_ORDER: QUALITY_ORDER, rollQuality: rollQuality,
    rollOrders: rollOrders, deliverOrder: deliverOrder, forecast: forecast,
    // 连片 / 杂交 / 季节活动
    clusterSize: clusterSize, clusterBonus: clusterBonus,
    HYBRIDS: HYBRIDS, hasHybrid: hasHybrid,
    crossBreed: crossBreed,
    currentEvent: currentEvent, claimEvent: claimEvent,
    // 仓库 / 种子
    STORE_BASE_CAP: STORE_BASE_CAP, STORE_CAP_STEP: STORE_CAP_STEP,
    storeCapacity: storeCapacity, storeUsed: storeUsed, storeFree: storeFree,
    storeUpgradeCost: storeUpgradeCost, upgradeStore: upgradeStore,
    storeList: storeList, sellFromStore: sellFromStore, sellAllStore: sellAllStore,
    addToStoreWithQuality: addToStoreWithQuality,
    SEED_EXTRACT_COST: SEED_EXTRACT_COST, GENE_MAX: GENE_MAX,
    seedKey: seedKey, seedTotal: seedTotal,
    extractSeed: extractSeed, upgradeGene: upgradeGene, geneBonus: geneBonus, plantWithSeed: plantWithSeed,
    // 随机事件 / 节日 / 隐藏内容
    RANDOM_EVENTS: RANDOM_EVENTS, FESTIVALS: FESTIVALS,
    todayFestival: todayFestival, rollRandomEvent: rollRandomEvent, resolveEvent: resolveEvent,
    claimFestival: claimFestival,
    SECRETS: SECRETS, checkSecrets: checkSecrets, secretStatus: secretStatus,
    // 兑换商店（每日刷新）
    EXCHANGE_POOL: EXCHANGE_POOL, rollShop: rollShop,
    canExchange: canExchange, doExchange: doExchange,
    // 浇水 / 天气影响
    WATER_BOOST: WATER_BOOST, WATER_PER_DAY_BASE: WATER_PER_DAY_BASE,
    waterLimit: waterLimit, waterLeft: waterLeft, waterPlot: waterPlot, waterAll: waterAll,
    today: today,
    isRainyWeather: isRainyWeather, applyWeatherEffects: applyWeatherEffects,
    growthPaused: growthPaused,
    petProductEnd: petProductEnd, petProductReady: petProductReady,
    // 邻居
    NEIGHBORS: NEIGHBORS, NEIGHBOR_PLOTS: NEIGHBOR_PLOTS, STEAL_PER_DAY: STEAL_PER_DAY,
    FRIEND_STEPS: FRIEND_STEPS, HELP_COIN: HELP_COIN,
    neighborFarm: neighborFarm, neighborPlotReady: neighborPlotReady,
    stealLeft: stealLeft, friendLevel: friendLevel,
    stealCrop: stealCrop, helpNeighbor: helpNeighbor, claimFriendGift: claimFriendGift,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Farm = api;
})(typeof window !== 'undefined' ? window : globalThis);
