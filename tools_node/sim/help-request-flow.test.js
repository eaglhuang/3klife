/**
 * 求助事件流程測試（13 個測試＋1000 次分布＋連續 20 次多樣性）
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

assert.strictEqual(HELP_EVENT_POOL.length, 30, '事件池應擴充為完整 30 個');

const r1 = createRng(42);
const r2 = createRng(42);
assert.strictEqual(r1(), r2());
assert.strictEqual(r1(), r2());
assert.notStrictEqual(createRng(1)(), createRng(2)());
assert.throws(() => pickHelpRequest({}, createRng(1)), /timeSlot/);

const picked = pickHelpRequest({ timeSlot: 'morning', heroTrait: '謹慎', relation: 'friend' }, createRng(100));
assert.strictEqual(picked.options.length, 2);
assert.strictEqual(picked.options[0].key, 'A');
assert.strictEqual(picked.options[1].key, 'B');

const pA = pickHelpRequest({ timeSlot: 'night', relation: 'sworn' }, createRng(99));
const pB = pickHelpRequest({ timeSlot: 'night', relation: 'sworn' }, createRng(99));
assert.deepStrictEqual(pA, pB);

const allExceptOne = HELP_EVENT_POOL.slice(0, HELP_EVENT_POOL.length - 1).map((e) => e.id);
const lastOne = pickHelpRequest({ timeSlot: 'evening', excludeIds: allExceptOne }, createRng(7));
assert.strictEqual(lastOne.eventId, HELP_EVENT_POOL[HELP_EVENT_POOL.length - 1].id);

const allIds = HELP_EVENT_POOL.map((e) => e.id);
assert.strictEqual(pickHelpRequest({ timeSlot: 'noon', excludeIds: allIds }, createRng(7)), null);

const skipped = resolveHelpRequest(picked, 'SKIP', createRng(5));
assert.strictEqual(skipped.resultCode, 'DECLINED');
assert.throws(() => resolveHelpRequest(picked, 'Z', createRng(5)), /不合法/);

const validCodes = new Set(['GREAT_HELP', 'HELPED', 'AWKWARD', 'DECLINED']);
const rngTest = createRng(12345);
for (let i = 0; i < 50; i++) {
  const res = resolveHelpRequest(picked, i % 2 === 0 ? 'A' : 'B', rngTest);
  assert.ok(validCodes.has(res.resultCode));
}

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

const dist = simulateHelpDistribution(1000, 20261226);
const sum = Object.values(dist.resultCounts).reduce((a, b) => a + b, 0);
assert.strictEqual(sum, 1000);
assert.strictEqual(Object.keys(dist.eventCounts).length, 30, '1000 次抽樣應覆蓋全部 30 個事件');
assert.ok(dist.avgUniqueEventsIn20 >= 14, '連續玩 20 次應看到足夠多樣的不同事件');

console.log('help-request-flow.test.js: ALL 13 TESTS PASSED');
console.log(`連續玩 20 次平均看到：${dist.avgUniqueEventsIn20} 種不同事件 / ${dist.avgUniqueResultsIn20} 種不同結果`);
console.log('=== 1000 次抽樣結果分布表（求助事件・30 事件池） ===');
for (const [k, v] of Object.entries(dist.resultCounts)) {
  console.log(`  ${k.padEnd(12)} ${String(v).padStart(4)} (${((v / 1000) * 100).toFixed(1)}%)`);
}
