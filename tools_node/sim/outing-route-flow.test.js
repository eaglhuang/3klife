/**
 * 出巡連續關卡流程測試（12 個測試＋1000 次抽樣分布表）
 * 執行：node tools_node/sim/outing-route-flow.test.js
 */

'use strict';

const assert = require('assert');
const { createRng } = require('./help-request-flow');
const {
  startOutingRun,
  getAvailableChoices,
  stepOuting,
  simulateOutingDistribution,
} = require('./outing-route-flow');

// 測試 1：初始狀態正確
const s0 = startOutingRun('rt_01', 10);
assert.strictEqual(s0.stop, 1);
assert.strictEqual(s0.clues, 0);
assert.strictEqual(s0.stamina, 3);
assert.strictEqual(s0.status, 'IN_PROGRESS');

// 測試 2：第 1～3 站提供 INVESTIGATE 與 SAFE
assert.deepStrictEqual(getAvailableChoices(s0), ['INVESTIGATE', 'SAFE']);

// 測試 3：第 4 站額外提供 RETREAT
const s4 = { ...s0, stop: 4 };
assert.deepStrictEqual(getAvailableChoices(s4), ['INVESTIGATE', 'SAFE', 'RETREAT']);

// 測試 4：第 5 站只提供 CLAIM_ENDING
const s5 = { ...s0, stop: 5 };
assert.deepStrictEqual(getAvailableChoices(s5), ['CLAIM_ENDING']);

// 測試 5：不允許的選擇會丟錯誤
assert.throws(() => stepOuting(s0, 'RETREAT', createRng(1)), /不允許/);

// 測試 6：第 4 站主動撤退正確結束且不可變
const rRet = stepOuting({ ...s4, clues: 2 }, 'RETREAT', createRng(1));
assert.strictEqual(rRet.status, 'RETREATED');
assert.strictEqual(rRet.endingCode, 'SAFE_RETURN_WITH_CLUES');
assert.strictEqual(s4.status, 'IN_PROGRESS'); // 原狀態未被修改

// 測試 7：第 5 站線索 >= 3 給 HIDDEN_SURPRISE
const endHidden = stepOuting({ ...s5, clues: 3 }, 'CLAIM_ENDING', createRng(1));
assert.strictEqual(endHidden.endingCode, 'HIDDEN_SURPRISE');

// 測試 8：第 5 站線索 1～2 給 GOOD_SURPRISE
const endGood = stepOuting({ ...s5, clues: 1 }, 'CLAIM_ENDING', createRng(1));
assert.strictEqual(endGood.endingCode, 'GOOD_SURPRISE');

// 測試 9：第 5 站線索 0 給 PEACEFUL_FINISH
const endPeace = stepOuting({ ...s5, clues: 0 }, 'CLAIM_ENDING', createRng(1));
assert.strictEqual(endPeace.endingCode, 'PEACEFUL_FINISH');

// 測試 10：體力歸零自動提早返程 EXHAUSTED
const tired = stepOuting({ ...s0, stamina: 1 }, 'INVESTIGATE', () => 0.1);
assert.strictEqual(tired.status, 'EXHAUSTED');
assert.strictEqual(tired.endingCode, 'EARLY_RETURN_TIRED');

// 測試 11：已結束狀態無法再推進
assert.deepStrictEqual(getAvailableChoices(tired), []);
assert.throws(() => stepOuting(tired, 'SAFE', createRng(1)), /不允許/);

// 測試 12：1000 次抽樣總數與多樣結局驗證
const dist = simulateOutingDistribution(1000, 20261226);
const totalEndings = Object.values(dist.endingCounts).reduce((a, b) => a + b, 0);
assert.strictEqual(totalEndings, 1000);
assert.ok(dist.statusCounts.COMPLETED > 0, '應有順利完成路線');
assert.ok(dist.statusCounts.RETREATED > 0, '應有主動撤退路線');

console.log('outing-route-flow.test.js: ALL 12 TESTS PASSED');
console.log('=== 1000 次抽樣狀態分布表（出巡連續關卡） ===');
for (const [k, v] of Object.entries(dist.statusCounts)) {
  console.log(`  ${k.padEnd(12)} ${String(v).padStart(4)} (${((v / 1000) * 100).toFixed(1)}%)`);
}
console.log('=== 結局分布表 ===');
for (const [k, v] of Object.entries(dist.endingCounts)) {
  console.log(`  ${k.padEnd(24)} ${String(v).padStart(4)} (${((v / 1000) * 100).toFixed(1)}%)`);
}
