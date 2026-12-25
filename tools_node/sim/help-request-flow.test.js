/**
 * 求助事件流程測試（12 個測試＋1000 次抽樣分布表）
 * 執行：node tools_node/sim/help-request-flow.test.js
 */

'use strict';

const assert = require('assert');
const {
  createRng,
  HELP_EVENT_POOL,
  pickHelpRequest,
  resolveHelpRequest,
  simulateHelpDistribution,
} = require('./help-request-flow');

// 測試 1：相同種子應產生相同隨機序列
const r1 = createRng(42);
const r2 = createRng(42);
assert.strictEqual(r1(), r2());
assert.strictEqual(r1(), r2());

// 測試 2：不同種子應產生不同隨機序列
assert.notStrictEqual(createRng(1)(), createRng(2)());

// 測試 3：缺少 timeSlot 應丟出錯誤
assert.throws(() => pickHelpRequest({}, createRng(1)), /timeSlot/);

// 測試 4：挑選結果必含兩個選項 A 與 B
const picked = pickHelpRequest({ timeSlot: 'morning', heroTrait: '謹慎', relation: 'friend' }, createRng(100));
assert.strictEqual(picked.options.length, 2);
assert.strictEqual(picked.options[0].key, 'A');
assert.strictEqual(picked.options[1].key, 'B');

// 測試 5：可重現挑選（同輸入同種子結果完全一致）
const pA = pickHelpRequest({ timeSlot: 'night', relation: 'sworn' }, createRng(99));
const pB = pickHelpRequest({ timeSlot: 'night', relation: 'sworn' }, createRng(99));
assert.deepStrictEqual(pA, pB);

// 測試 6：excludeIds 生效，不會抽到被排除事件
const allExceptOne = HELP_EVENT_POOL.slice(0, HELP_EVENT_POOL.length - 1).map((e) => e.id);
const lastOne = pickHelpRequest({ timeSlot: 'evening', excludeIds: allExceptOne }, createRng(7));
assert.strictEqual(lastOne.eventId, HELP_EVENT_POOL[HELP_EVENT_POOL.length - 1].id);

// 測試 7：全部排除時回傳 null
const allIds = HELP_EVENT_POOL.map((e) => e.id);
assert.strictEqual(pickHelpRequest({ timeSlot: 'noon', excludeIds: allIds }, createRng(7)), null);

// 測試 8：SKIP 回傳 DECLINED
const skipped = resolveHelpRequest(picked, 'SKIP', createRng(5));
assert.strictEqual(skipped.resultCode, 'DECLINED');

// 測試 9：不合法選項應丟出錯誤
assert.throws(() => resolveHelpRequest(picked, 'Z', createRng(5)), /不合法/);

// 測試 10：結果代號必須落在合法集合內
const validCodes = new Set(['GREAT_HELP', 'HELPED', 'AWKWARD', 'DECLINED']);
const rngTest = createRng(12345);
for (let i = 0; i < 50; i++) {
  const res = resolveHelpRequest(picked, i % 2 === 0 ? 'A' : 'B', rngTest);
  assert.ok(validCodes.has(res.resultCode));
}

// 測試 11：偏好選項＋配偶關係的高分比例應高於宿敵＋非偏好選項
const spouseEvent = { eventId: 't', relation: 'spouse', favored: 'A' };
const rivalEvent = { eventId: 't', relation: 'rival', favored: 'A' };
let spouseGreat = 0;
let rivalGreat = 0;
const rs = createRng(888);
const rr = createRng(888);
for (let i = 0; i < 300; i++) {
  if (resolveHelpRequest(spouseEvent, 'A', rs).resultCode === 'GREAT_HELP') spouseGreat++;
  if (resolveHelpRequest(rivalEvent, 'B', rr).resultCode === 'GREAT_HELP') rivalGreat++;
}
assert.ok(spouseGreat > rivalGreat, '配偶＋偏好選項大成功應明顯高於宿敵＋非偏好');

// 測試 12：1000 次抽樣總數與分布驗證
const dist = simulateHelpDistribution(1000, 20261226);
const sum = Object.values(dist.resultCounts).reduce((a, b) => a + b, 0);
assert.strictEqual(sum, 1000);
assert.ok(Object.keys(dist.eventCounts).length === HELP_EVENT_POOL.length, '1000 次抽樣應覆蓋所有事件');

console.log('help-request-flow.test.js: ALL 12 TESTS PASSED');
console.log('=== 1000 次抽樣結果分布表（求助事件） ===');
for (const [k, v] of Object.entries(dist.resultCounts)) {
  console.log(`  ${k.padEnd(12)} ${String(v).padStart(4)} (${((v / 1000) * 100).toFixed(1)}%)`);
}
console.log('=== 事件出現次數 ===');
for (const [k, v] of Object.entries(dist.eventCounts).sort()) {
  console.log(`  ${k.padEnd(8)} ${v}`);
}
