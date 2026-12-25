/**
 * 作息產生器測試（12 個測試＋看 20 天多樣性統計）
 * 執行：node tools_node/sim/routine-generator.test.js
 */

'use strict';

const assert = require('assert');
const { createRng } = require('./help-request-flow');
const {
  SCENE_OPEN,
  isOpenInSlot,
  generateDayRoutine,
  generateFemaleAndOfficial20,
  simulate20DayVariety,
} = require('./routine-generator');

// 測試 1：營業時間判斷正確
assert.strictEqual(isOpenInSlot('mkt_smithy', 'evening'), false);
assert.strictEqual(isOpenInSlot('mkt_tavern', 'lateNight'), false);
assert.strictEqual(isOpenInSlot('home_general', 'lateNight'), true);
assert.strictEqual(isOpenInSlot('gov_office', 'morning'), true);

// 測試 2：未知場景應回傳 false
assert.strictEqual(isOpenInSlot('unknown_place', 'noon'), false);

// 測試 3：固定種子可重現
const a = generateDayRoutine({ id: 'rt_t1', trait: '雅緻', roleCat: 'female_general', season: '春' }, createRng(77));
const b = generateDayRoutine({ id: 'rt_t1', trait: '雅緻', roleCat: 'female_general', season: '春' }, createRng(77));
assert.deepStrictEqual(a, b);

// 測試 4：輸出必含 8 個標準欄位與 4 時段
assert.ok(a.traitStats && typeof a.traitStats.soc === 'number');
assert.ok(a.streetGreet && a.streetGreet.length > 0);
assert.deepStrictEqual(Object.keys(a.slots), ['morning', 'noon', 'evening', 'lateNight']);
assert.strictEqual(a.slots.noon.textKey, 'life.routine.rt_t1.noon');

// 測試 5：產生 20 組女將與文官日常數量正確（女將 10 + 文官 10）
const list20 = generateFemaleAndOfficial20(20261226);
assert.strictEqual(list20.length, 20);
assert.strictEqual(list20.filter((x) => x.roleCat === 'female_general').length, 10);
assert.strictEqual(list20.filter((x) => x.roleCat === 'official').length, 10);

// 測試 6：20 組所有 80 個時段全部符合真實營業時間
for (const rt of list20) {
  for (const sname of ['morning', 'noon', 'evening', 'lateNight']) {
    const p = rt.slots[sname].place;
    assert.ok(SCENE_OPEN[p], `未知地點 ${p}`);
    assert.ok(isOpenInSlot(p, sname), `${rt.id}.${sname} 地點 ${p} 未營業`);
  }
}

// 測試 7：同一批連續三天下午地點不得連續重複
for (const cat of ['female_general', 'official']) {
  const arr = list20.filter((x) => x.roleCat === cat);
  for (let i = 2; i < arr.length; i++) {
    const p1 = arr[i - 2].slots.noon.place;
    const p2 = arr[i - 1].slots.noon.place;
    const p3 = arr[i].slots.noon.place;
    assert.ok(!(p1 === p2 && p2 === p3), `${cat} 第 ${i} 天下午連續三天重複 ${p3}`);
  }
}

// 測試 8：若傳入前兩天同地點，第三天必避開
const forced = generateDayRoutine(
  { id: 'rt_f', trait: '沉穩', roleCat: 'official', season: '秋', recentNoonPlaces: ['gov_hall', 'gov_hall'] },
  createRng(123)
);
assert.notStrictEqual(forced.slots.noon.place, 'gov_hall');

// 測試 9：沉穩個性正確帶出 aliasInCode: 沈穩
assert.strictEqual(forced.traitStats.aliasInCode, '沈穩');

// 測試 10：20 天多樣性統計（女將）
const vFemale = simulate20DayVariety('雅緻', 'female_general', 20261226);
assert.strictEqual(vFemale.noonRepeatViolations, 0, '女將不可出現連續三天下午同地點');
assert.ok(vFemale.avgUniqueDaysIn20 >= 12, `女將 20 天多樣性過低: ${vFemale.avgUniqueDaysIn20}`);

// 測試 11：20 天多樣性統計（文官）
const vOff = simulate20DayVariety('沉穩', 'official', 20261226);
assert.strictEqual(vOff.noonRepeatViolations, 0, '文官不可出現連續三天下午同地點');
assert.ok(vOff.avgUniqueDaysIn20 >= 12, `文官 20 天多樣性過低: ${vOff.avgUniqueDaysIn20}`);

// 測試 12：所有 mood 皆為 high/mid/low
for (const rt of list20) {
  for (const sname of ['morning', 'noon', 'evening', 'lateNight']) {
    assert.ok(['high', 'mid', 'low'].includes(rt.slots[sname].mood));
  }
}

console.log('routine-generator.test.js: ALL 12 TESTS PASSED');
console.log(`女將連續看 20 天平均看到：${vFemale.avgUniqueDaysIn20} 種不同的一天（違規 ${vFemale.noonRepeatViolations}）`);
console.log(`文官連續看 20 天平均看到：${vOff.avgUniqueDaysIn20} 種不同的一天（違規 ${vOff.noonRepeatViolations}）`);
