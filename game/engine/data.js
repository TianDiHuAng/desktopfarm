// 桌面农场 · 游戏数据定义
// 只放常量与配置表，不含逻辑。engine.js 通过闭包引用这些常量。

  const MINUTE = 60000;
  const HOUR = 3600000;
  const SAVE_KEY = 'desktop-farm-save-v1';
  const MAX_PLOTS = 24;
  const START_PLOTS = 4;
  const FEED_COST = 20;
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
    // 开局两种选择：胡萝卜快而利薄，土豆慢而利厚
    carrot:  { name: '胡萝卜', icon: '🥕', level: 1, cost: 10,   growMs: 0.5 * MINUTE, sell: 18,    color: '#f59e0b', season: 'spring', regrow: 0 },
    potato:  { name: '土豆',   icon: '🥔', level: 1, cost: 20,   growMs: 3 * MINUTE,   sell: 75,    color: '#a16207', season: 'autumn', regrow: 0 },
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
      name: '熊猫', icon: '🐼', cost: 14000, level: 7,
      product: '竹笋', productIcon: '🎋', productMs: 50 * MINUTE, productSell: 2400, token: 6,
      desc: '吃竹子，也帮你种竹子',
    },
    deer: {
      name: '小鹿', icon: '🦌', cost: 20000, level: 7,
      product: '鹿茸', productIcon: '🌿', productMs: 75 * MINUTE, productSell: 4200, token: 8,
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
      cost: 60, sell: 364, desc: '3 玉米 → 1 爆米花',
    },
    {
      id: 'ketchup', name: '番茄酱', icon: '🥫', need: { tomato: 3 }, ms: 4 * MINUTE,
      cost: 150, sell: 1000, desc: '3 番茄 → 1 番茄酱',
    },
    {
      id: 'pie', name: '南瓜派', icon: '🥧', need: { pumpkin: 2 }, ms: 10 * MINUTE,
      cost: 400, sell: 2440, desc: '2 南瓜 → 1 南瓜派',
    },
    {
      id: 'jam', name: '星星果酱', icon: '🍯', need: { star: 2 }, ms: 12 * MINUTE,
      cost: 1000, sell: 6680, desc: '2 星星果 → 1 果酱',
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

// 汇总导出（供 engine.js 解构使用）
const DATA = {
  MINUTE, HOUR, SAVE_KEY, MAX_PLOTS, START_PLOTS, FEED_COST,
  SEASONS, SEASON_ORDER, WEATHERS,
  CROPS, PETS, MODELS, SOILS, SOIL_ORDER, UNLOCK_COSTS, PERK_LEVEL,
  JOBS, ACHIEVEMENTS, QUEST_POOL, EGG_COST, EGG_POOL,
  RECIPES, THEMES, CODEX_TYPES,
  NEIGHBORS, NEIGHBOR_PLOTS, STEAL_PER_DAY, FRIEND_STEPS, HELP_COIN,
  FERTILITY_MAX, FERTILITY_START, FERTILITY_COST_SAME, FERTILITY_COST_DIFF, FERTILITY_RECOVER,
};

if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
if (typeof window !== 'undefined') window.FarmData = DATA;