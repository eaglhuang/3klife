/**
 * 出巡連續關卡流程測試（13 個測試＋1000 次分布＋連續 20 次多樣性）
 * 執行：node tools_node/sim/outing-route-flow.test.js
 */

'use strict';

const assert = require('assert');
const { createRng } = require('./help-request-flow');
const {
  startOutingRun,
  getAvailableChoices,
  computeRiskLevel,
  stepOuting,
  simulateOutingDistribution,
} = require('./outing-route-flow');

const s0 = startOutingRun('rt_01', 10);
assert.strictEqual(s0.stop, 1);
assert.strictEqual(s0.clues, 0);
assert.strictEqual(s0.stamina, 2);
assert.strictEqual(s0.riskLevel, 'LOW');
assert.strictEqual(s0.status, 'IN_PROGRESS');

assert.deepStrictEqual(getAvailableChoices(s0), ['INVESTIGATE', 'SAFE']);
const s3 = { ...s0, stop: 3 };
assert.deepStrictEqual(getAvailableChoices(s3), ['INVESTIGATE', 'SAFE', 'RETREAT']);
const s4 = { ...s0, stop: 4 };
assert.deepStrictEqual(getAvailableChoices(s4), ['INVESTIGATE', 'SAFE', 'RETREAT']);
const s5 = { ...s0, stop: 5 };
assert.deepStrictEqual(getAvailableChoices(s5), ['CLAIM_ENDING']);

assert.strictEqual(computeRiskLevel(1, 3), 'HIGH');
assert.strictEqual(computeRiskLevel(2, 3), 'MID');
assert.strictEqual(computeRiskLevel(2, 1), 'LOW');

assert.throws(() => stepOuting(s0, 'RETREAT', createRng(1)), /不允許/);

const rRet3 = stepOuting({ ...s3, clues: 2 }, 'RETREAT', createRng(1));
assert.strictEqual(rRet3.status, 'RETREATED');
assert.strictEqual(rRet3.endingCode, 'SAFE_RETURN_WITH_CLUES');
assert.strictEqual(s3.status, 'IN_PROGRESS');

const endHidden = stepOuting({ ...s5, clues: 3 }, 'CLAIM_ENDING', createRng(1));
assert.strictEqual(endHidden.endingCode, 'HIDDEN_SURPRISE');
const endGood = stepOuting({ ...s5, clues: 1 }, 'CLAIM_ENDING', createRng(1));
assert.strictEqual(endGood.endingCode, 'GOOD_SURPRISE');
const endPeace = stepOuting({ ...s5, clues: 0 }, 'CLAIM_ENDING', createRng(1));
assert.strictEqual(endPeace.endingCode, 'PEACEFUL_FINISH');

const tired = stepOuting({ ...s0, stamina: 1 }, 'INVESTIGATE', () => 0.1);
assert.strictEqual(tired.status, 'EXHAUSTED');
assert.strictEqual(tired.endingCode, 'EARLY_RETURN_TIRED');

assert.deepStrictEqual(getAvailableChoices(tired), []);
assert.throws(() => stepOuting(tired, 'SAFE', createRng(1)), /不允許/);

const dist = simulateOutingDistribution(1000, 20261226);
const totalEndings = Object.values(dist.endingCounts).reduce((a, b) => a + b, 0);
assert.strictEqual(totalEndings, 1000);
assert.ok(dist.statusCounts.COMPLETED >= 650 && dist.statusCounts.COMPLETED <= 850, `完成率偏離目標: ${dist.statusCounts.COMPLETED}`);
assert.ok(dist.statusCounts.RETREATED >= 100, `主動撤退過低: ${dist.statusCounts.RETREATED}`);
assert.ok(dist.statusCounts.EXHAUSTED >= 30, `力竭過低: ${dist.statusCounts.EXHAUSTED}`);

console.log('outing-route-flow.test.js: ALL 13 TESTS PASSED');
console.log(`連續玩 20 次平均看到：${dist.avgUniqueEndingsIn20} 種不同結局（共 6 種）`);
console.log('=== 1000 次抽樣狀態分布表（出巡連續關卡・平衡調校版） ===');
for (const [k, v] of Object.entries(dist.statusCounts)) {
  console.log(`  ${k.padEnd(12)} ${String(v).padStart(4)} (${((v / 1000) * 100).toFixed(1)}%)`);
}
console.log('=== 結局分布表 ===');
for (const [k, v] of Object.entries(dist.endingCounts)) {
  console.log(`  ${k.padEnd(24)} ${String(v).padStart(4)} (${((v / 1000) * 100).toFixed(1)}%)`);
}
