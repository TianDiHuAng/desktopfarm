// 一次跑完全部测试，输出汇总报告
// 用法：node test/run-all.js   或   npm run verify
const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// 每个测试：名称、脚本、预计耗时（用于提示）
const SUITES = [
  { name: '逻辑规则', file: 'test/logic.js', desc: '种地/加工/管家/邻居/离线/图鉴 等纯规则断言', timeout: 30000 },
  { name: '交互验收', file: 'test/acceptance.js', desc: '真实点击：三档形态、24 块地、抽蛋、成就、皮肤', timeout: 300000 },
  { name: '防抖动', file: 'test/jitter.js', desc: '连续采样确认 DOM 不被每秒重建', timeout: 120000 },
  { name: '挂件宽屏', file: 'test/compact-wide.js', desc: '窗口拉宽时挂件仍完整紧凑', timeout: 120000 },
  { name: '响应式', file: 'test/responsive.js', desc: '11 种窗口尺寸 × 6 类检查', timeout: 300000 },
];

const results = [];
const t0 = Date.now();

console.log('');
console.log('══════════════════════════════════════════');
console.log('  桌面农场 · 全部测试');
console.log('══════════════════════════════════════════');

for (const s of SUITES) {
  process.stdout.write(`\n▶ ${s.name} … `);
  const start = Date.now();

  const r = spawnSync(process.execPath, [path.join(ROOT, s.file)], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: s.timeout,
    maxBuffer: 20 * 1024 * 1024,
  });

  const ms = Date.now() - start;
  const out = (r.stdout || '') + (r.stderr || '');
  const ok = r.status === 0;

  // 从输出里提取最后一行结论
  const lines = out.trim().split('\n').filter(Boolean);
  const lastLine = lines.length ? lines[lines.length - 1].trim() : '';
  const failLines = lines.filter((l) => /FAIL|✗|AssertionError|Error:/.test(l));

  console.log(ok ? `通过 (${ms}ms)` : `失败 (${ms}ms)`);

  if (!ok) {
    // 失败时把关键信息打出来
    const detail = failLines.length ? failLines.slice(0, 12) : lines.slice(-12);
    detail.forEach((l) => console.log('    ' + l));
  } else if (lastLine) {
    console.log('    ' + lastLine);
  }

  results.push({ s, ok, ms, out, lastLine });
}

const totalMs = Date.now() - t0;
const failed = results.filter((r) => !r.ok);
const passed = results.length - failed.length;

console.log('\n══════════════════════════════════════════');
if (failed.length) {
  console.log(`  结果：${passed} / ${results.length} 套通过   用时 ${(totalMs / 1000).toFixed(1)}s`);
  console.log('  失败的套件：' + failed.map((r) => r.s.name).join('、'));
  console.log('══════════════════════════════════════════\n');
  process.exit(1);
} else {
  console.log(`  结果：全部 ${results.length} 套通过   用时 ${(totalMs / 1000).toFixed(1)}s`);
  console.log('══════════════════════════════════════════\n');
  process.exit(0);
}
