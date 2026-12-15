// 穷举测试：各种操作顺序下，是否会出现「重复收入」
const F = require('../game/engine.js');

let now = 1000000000000;
const RealDate = Date.now;
Date.now = () => now;
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

function scenario(name, setup, actions) {
  now = 1000000000000;
  const s = F.freshState();
  setup(s);
  const coinStart = s.coin;

  // 模拟离线
  s.lastSeen = now;
  now += 10 * 60000;

  // 上线结算
  const off = F.settleOffline(s);
  const offlineCoin = off ? off.coin : 0;

  // 执行操作序列
  const gains = [];
  actions(s, gains);

  const total = s.coin - coinStart;
  const actionSum = gains.reduce((a, b) => a + b, 0);

  const ok = total === actionSum;
  console.log(`${ok ? '✓' : '✗'} ${name}`);
  console.log(`   起始 ${coinStart} → 结束 ${s.coin}，总增 ${total}`);
  console.log(`   待领池金币 ${offlineCoin}，操作明细: ${gains.map(g => '+' + g).join(' ') || '无'}`);
  if (!ok) {
    console.log(`   ⚠️ 账目不平！差额 ${total - actionSum}`);
  }
  return ok;
}

try {
  let allOk = true;

  // 场景A：收菜 → 领离线
  allOk &= scenario('A. 收菜后领离线',
    (s) => {
      s.coin = 1000;
      s.pets = [{ id: 'chick', mood: 90, moodAt: now, jobStart: now - 600000 }];
      s.plots[0] = { soil:'normal', crop:'carrot', plantedAt: now - 600000 };
    },
    (s, gains) => {
      let c = s.coin; F.harvest(s, 0); gains.push(s.coin - c);
      c = s.coin; const r = F.claimOffline(s); if (r.ok) gains.push(s.coin - c);
    }
  );

  // 场景B：领离线 → 收菜（反过来）
  allOk &= scenario('B. 先领离线再收菜',
    (s) => {
      s.coin = 1000;
      s.pets = [{ id: 'chick', mood: 90, moodAt: now, jobStart: now - 600000 }];
      s.plots[0] = { soil:'normal', crop:'carrot', plantedAt: now - 600000 };
    },
    (s, gains) => {
      let c = s.coin; const r = F.claimOffline(s); if (r.ok) gains.push(s.coin - c);
      c = s.coin; F.harvest(s, 0); gains.push(s.coin - c);
    }
  );

  // 场景C：收菜 → 领离线 → 再点一次领取
  allOk &= scenario('C. 收菜 → 领 → 重复点领取',
    (s) => {
      s.coin = 1000;
      s.pets = [{ id: 'chick', mood: 90, moodAt: now, jobStart: now - 600000 }];
      s.plots[0] = { soil:'normal', crop:'carrot', plantedAt: now - 600000 };
    },
    (s, gains) => {
      let c = s.coin; F.harvest(s, 0); gains.push(s.coin - c);
      c = s.coin; F.claimOffline(s); gains.push(s.coin - c);
      c = s.coin; F.claimOffline(s); gains.push(s.coin - c);   // 第二次应该失败，gains 为 0
    }
  );

  // 场景D：只收菜不领，然后重新上线（settleOffline 再来一次）
  allOk &= scenario('D. 收菜 → 不领 → 重新上线',
    (s) => {
      s.coin = 1000;
      s.pets = [{ id: 'chick', mood: 90, moodAt: now, jobStart: now - 600000 }];
      s.plots[0] = { soil:'normal', crop:'carrot', plantedAt: now - 600000 };
    },
    (s, gains) => {
      let c = s.coin; F.harvest(s, 0); gains.push(s.coin - c);
      // 重新上线
      s.lastSeen = now - 10 * 60000;
      now += 60000;
      F.settleOffline(s);
      c = s.coin; F.claimOffline(s); gains.push(s.coin - c);
    }
  );

  // 场景E：多块地 + 多个宠物
  allOk &= scenario('E. 3块地 + 2只宠物',
    (s) => {
      s.coin = 1000;
      s.land = 4;
      while (s.plots.length < 4) s.plots.push({ soil:'normal', crop:null, plantedAt:0 });
      s.pets = [
        { id: 'chick', mood: 90, moodAt: now, jobStart: now - 600000 },
        { id: 'chick', mood: 90, moodAt: now, jobStart: now - 600000 },
      ];
      s.plots[0] = { soil:'normal', crop:'carrot', plantedAt: now - 600000 };
      s.plots[1] = { soil:'normal', crop:'carrot', plantedAt: now - 600000 };
      s.plots[2] = { soil:'normal', crop:'carrot', plantedAt: now - 600000 };
    },
    (s, gains) => {
      let c = s.coin;
      F.harvest(s, 0); F.harvest(s, 1); F.harvest(s, 2);
      gains.push(s.coin - c);
      c = s.coin; F.claimOffline(s); gains.push(s.coin - c);
    }
  );

  // 场景F：高等级管家（6级有自动收获）
  allOk &= scenario('F. 6级管家（自动收获已开）',
    (s) => {
      s.coin = 1000;
      s.model = 6;
      s.pets = [{ id: 'chick', mood: 90, moodAt: now, jobStart: now - 600000 }];
      s.plots[0] = { soil:'normal', crop:'carrot', plantedAt: now - 600000 };
    },
    (s, gains) => {
      let c = s.coin; const r = F.autoHarvest(s); gains.push(s.coin - c);
      c = s.coin; F.claimOffline(s); gains.push(s.coin - c);
    }
  );

  console.log('');
  console.log(allOk ? 'RESULT: 所有场景账目正确，无重复收入' : 'RESULT: 发现账目异常');
  process.exit(allOk ? 0 : 1);

} finally {
  Date.now = RealDate;
}
