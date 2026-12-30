'use strict';
// 測試：公式用的是手算小例子（不依賴假資料檔）；最後一組才跑假資料。
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../src/formula.js');
const { run } = require('../src/sim.js');

const CATS = ['猛攻', '謀略', '統御', '守備', '疾行', '內政'];
const P = (stars = {}) => {
  const factors = {};
  for (const c of CATS) factors[c] = stars[c] || 0;
  return { id: 'T', factors, teachers: [] };
};
const EMPTY = { master: null, deputy: null, gen2: [null, null, null, null], gen3: Array(8).fill(null) };
const DISC = { stepPoints: 10, perLevel: 0.1, maxLevel: 5, maxDiscount: 0.5 };

test('[手算] 主師 3 星猛攻 = 3 × 8 = 24', () => {
  const apt = F.aptitudeOf({ ...EMPTY, master: P({ 猛攻: 3 }) }, CATS);
  assert.equal(apt['猛攻'], 24);
  assert.equal(apt['謀略'], 0);
});

test('[手算] 副師 2 星謀略 = 2 × 6 = 12；第 2 代每格 1 星統御 = 3', () => {
  const pedigree = { ...EMPTY, deputy: P({ 謀略: 2 }), gen2: [P({ 統御: 1 }), null, null, null] };
  const apt = F.aptitudeOf(pedigree, CATS);
  assert.equal(apt['謀略'], 12);
  assert.equal(apt['統御'], 3);
});

test('[手算] 第 3 代加權後總和才取整：1 星 ×1 格 → 1，×2 格 → 3，×3 格 → 4', () => {
  const one = (n) => ({ ...EMPTY, gen3: [...Array(n).fill(P({ 守備: 1 })), ...Array(8 - n).fill(null)] });
  assert.equal(F.aptitudeOf(one(1), CATS)['守備'], 1);
  assert.equal(F.aptitudeOf(one(2), CATS)['守備'], 3);
  assert.equal(F.aptitudeOf(one(3), CATS)['守備'], 4);
});

test('[手算] 同類出現 4 格以上 +8；3 格不加', () => {
  const four = { ...EMPTY, gen2: [P({ 內政: 1 }), P({ 內政: 1 }), P({ 內政: 1 }), P({ 內政: 1 })] };
  const three = { ...EMPTY, gen2: [P({ 內政: 1 }), P({ 內政: 1 }), P({ 內政: 1 }), null] };
  assert.equal(F.aptitudeOf(four, CATS)['內政'], 4 * 3 + 8);
  assert.equal(F.aptitudeOf(three, CATS)['內政'], 3 * 3);
});

test('[手算] 折扣：超出 10 點打 1 級（10%），最多 5 級 50%', () => {
  assert.equal(F.discountOf(0, DISC), 0);
  assert.equal(F.discountOf(9, DISC), 0);
  assert.equal(F.discountOf(10, DISC), 0.1);
  assert.equal(F.discountOf(500, DISC), 0.5);
});

test('[手算] 實際天數無條件進位', () => {
  // 基本 28 天，超出 10 點 → 10% → 25.2 → 26
  assert.equal(F.costDays(28, 20, 10, DISC), 26);
  assert.equal(F.costDays(28, 5, 10, DISC), 28);
});

test('[手算] 貪婪方案：奧義先，不超預算', () => {
  const set = {
    ults: [{ id: 'u1', cost: 30 }, { id: 'u2', cost: 20 }],
    tacs: [{ id: 't1', cost: 6 }, { id: 't2', cost: 6 }],
  };
  const r = F.plan(set, 50);
  assert.deepEqual(r.ults, ['u2', 'u1']);
  assert.deepEqual(r.tacs, []);
  assert.equal(r.used, 50);
  const r2 = F.plan(set, 40);
  assert.deepEqual(r2.ults, ['u2']);
  assert.deepEqual(r2.tacs, ['t1', 't2']);
  assert.equal(r2.used, 32);
});

test('[假資料] 200 組抽樣可重現（同種子結果相同）', () => {
  const a = run({ samplePairs: 200 });
  const b = run({ samplePairs: 200 });
  assert.equal(a.pairs.length, 200);
  assert.deepEqual(a.pairs.map((p) => p.apt), b.pairs.map((p) => p.apt));
});

test('[假資料] 血統最多 14 格（主師、副師、第 2 代 4、第 3 代 8）', () => {
  const r = run({ samplePairs: 5 });
  assert.equal(r.nPeople, 80);
  const { buildPedigree } = require('../src/sim.js');
  const teachers = require('../data/teachers.json').people;
  const byId = new Map(teachers.map((p) => [p.id, p]));
  const ped = buildPedigree(teachers[10], teachers[11], byId);
  assert.equal(ped.gen2.length, 4);
  assert.equal(ped.gen3.length, 8);
  assert.equal(F.slotsOf(ped).length <= 14, true);
});

test('[假資料] 報表的 50/60/70/100 天都有列', () => {
  const r = run({ samplePairs: 50 });
  assert.deepEqual(r.budgets.map((b) => b.B), [50, 60, 70, 100]);
});
