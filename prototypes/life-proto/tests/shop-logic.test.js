'use strict';
// 店面小玩法純邏輯測試：node prototypes/life-proto/tests/shop-logic.test.js
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const SL = require('../shop-logic.js');

const DIR = path.join(__dirname, '..');
const cfgAll = JSON.parse(fs.readFileSync(path.join(DIR, 'data', 'shop-games.json'), 'utf8'));
const shopsAll = JSON.parse(fs.readFileSync(path.join(DIR, 'data', 'shops.json'), 'utf8'));

// 可重現的亂數（線性同餘），測試結果固定
function seeded(seed) {
  let s = seed >>> 0;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; }
}

// ---------- 客棧 ----------
test('inn: 抽房 board 不重複、需求都有空房可住', () => {
  const pool = cfgAll.shops.inn.rooms;
  for (let seed = 1; seed <= 50; seed++) {
    const d = SL.innDeal(pool, 3, 6, seeded(seed));
    assert.equal(d.board.length, 6);
    assert.equal(new Set(d.board.map((r) => r.name)).size, 6);
    assert.equal(d.needs.length, 3);
    d.answers.forEach((room, i) => assert.ok(SL.innHas(room, d.needs[i]), 'room ' + room.name + ' lacks ' + d.needs[i]));
    // 答案房都在 board 上
    d.answers.forEach((a) => assert.ok(d.board.some((b) => b.name === a.name)));
  }
});
test('inn: innTier 三回全對無錯為好，差一回為可，其餘為差', () => {
  assert.equal(SL.innTier(3, 3, 0), 'good');
  assert.equal(SL.innTier(3, 3, 1), 'ok');
  assert.equal(SL.innTier(2, 3, 0), 'ok');
  assert.equal(SL.innTier(1, 3, 2), 'bad');
});

// ---------- 戲樓 ----------
test('opera: 每拍取最近一次敲擊，依誤差分準／跟上／漏', () => {
  const win = { perfect: 90, ok: 220 };
  const s = SL.rhythmScore([800, 1400, 2000], [810, 1600, 1990], win);
  assert.equal(s.perfect, 2);   // 800↔810、2000↔1990
  assert.equal(s.ok, 1);        // 1400↔1600 差 200，落在 ok 窗內
  assert.equal(s.miss, 0);
});
test('opera: 誤差在 perfect 內算準，在 ok 內算跟上，超過算漏，多按的不算分', () => {
  const win = { perfect: 90, ok: 220 };
  const s = SL.rhythmScore([800, 1400, 2000], [800, 1500, 2300, 1000], win);
  assert.equal(s.perfect, 1);  // 800
  assert.equal(s.ok, 1);       // 1400 ↔ 1500 差 100
  assert.equal(s.miss, 1);     // 2000 ↔ 2300 差 300 > ok
  assert.equal(s.extra, 2);
  assert.equal(s.points, 2 * 1 + 1);
  assert.equal(s.max, 6);
});
test('opera: 同一次敲擊不重複計給兩拍', () => {
  const s = SL.rhythmScore([800, 850], [820], { perfect: 90, ok: 220 });
  assert.equal(s.perfect + s.ok, 1);
  assert.equal(s.miss, 1);
});
test('opera: rhythmTier 依得分比例', () => {
  const thr = { good: 0.8, ok: 0.5 };
  assert.equal(SL.rhythmTier({ points: 10, max: 12 }, thr), 'good');
  assert.equal(SL.rhythmTier({ points: 6, max: 12 }, thr), 'ok');
  assert.equal(SL.rhythmTier({ points: 2, max: 12 }, thr), 'bad');
});

// ---------- 茶樓 ----------
test('teahouse: 溢出（>cap）即差；好區、可區、其餘', () => {
  const cfg = cfgAll.shops.teahouse;
  assert.equal(SL.pourTier(101, cfg), 'bad');
  assert.equal(SL.pourTier(88, cfg), 'good');
  assert.equal(SL.pourTier(70, cfg), 'ok');
  assert.equal(SL.pourTier(30, cfg), 'bad');
});
test('teahouse: pourAdd 累加且 pourAmount 落在設定區間', () => {
  const cfg = cfgAll.shops.teahouse;
  assert.equal(SL.pourAdd(20, 15), 35);
  for (let seed = 1; seed <= 30; seed++) {
    const a = SL.pourAmount(cfg, seeded(seed));
    assert.ok(a >= cfg.amount[0] && a <= cfg.amount[1]);
  }
});

// ---------- 飾品鋪 ----------
test('jewelry: beadPlan 恰好 targets 顆目標色、總數正確', () => {
  const cfg = cfgAll.shops.jewelry;
  for (let seed = 1; seed <= 30; seed++) {
    const plan = SL.beadPlan(null, cfg.target, cfg.total, cfg.targets, cfg.colors, seeded(seed));
    assert.equal(plan.length, cfg.total);
    assert.equal(plan.filter((c) => c === cfg.target).length, cfg.targets);
    assert.ok(plan.every((c) => c === cfg.target || cfg.colors.includes(c)));
  }
});
test('jewelry: beadInZone 與 beadPos', () => {
  assert.equal(SL.beadPos(700, 1400, 2000), 0.35);
  assert.equal(SL.beadInZone(0.5, [0.42, 0.58]), true);
  assert.equal(SL.beadInZone(0.7, [0.42, 0.58]), false);
});
test('jewelry: catchTier 收齊且無錯為好；少一顆或錯一顆為可', () => {
  assert.equal(SL.catchTier(3, 3, 0), 'good');
  assert.equal(SL.catchTier(3, 3, 1), 'ok');
  assert.equal(SL.catchTier(2, 3, 0), 'ok');
  assert.equal(SL.catchTier(2, 3, 2), 'bad');
  assert.equal(SL.catchTier(1, 3, 0), 'bad');
});

// ---------- 商行 ----------
test('merchant: dutchPrice 每秒降 rate，不低於底價', () => {
  const cfg = cfgAll.shops.merchant;
  assert.equal(SL.dutchPrice(0, cfg), 100);
  assert.equal(SL.dutchPrice(2, cfg), 88);
  assert.equal(SL.dutchPrice(100, cfg), cfg.floor);
});
test('merchant: haggleTier 開價超過上限即走；貼近上限為好', () => {
  const thr = cfgAll.shops.merchant.thr;
  assert.equal(SL.haggleTier(70, 65, thr), 'bad');     // 超過上限
  assert.equal(SL.haggleTier(63, 65, thr), 'good');    // 63/65 = 0.969
  assert.equal(SL.haggleTier(58, 65, thr), 'ok');      // 0.892
  assert.equal(SL.haggleTier(45, 65, thr), 'bad');     // 0.69 太賤
});
test('merchant: budgetDraw 落在設定區間', () => {
  const cfg = cfgAll.shops.merchant;
  for (let seed = 1; seed <= 30; seed++) {
    const b = SL.budgetDraw(cfg, seeded(seed));
    assert.ok(b >= cfg.budget[0] && b <= cfg.budget[1]);
  }
});

// ---------- 錢莊 ----------
test('bank: ledgerDeal 恰好一列合計錯（差 delta），其他列對得上', () => {
  const cfg = cfgAll.shops.bank;
  for (let seed = 1; seed <= 40; seed++) {
    const d = SL.ledgerDeal(cfg.rows, cfg.items, cfg.delta, seeded(seed));
    const wrong = d.rows.map((r, i) => (SL.rowIsWrong(r) ? i : -1)).filter((i) => i >= 0);
    assert.deepEqual(wrong, [d.wrongIdx]);
    const row = d.rows[d.wrongIdx];
    const sum = row.items.reduce((a, b) => a + b, 0);
    assert.equal(Math.abs(row.total - sum), cfg.delta);
  }
});
test('bank: ledgerTier 第一次找到為好，第二次為可，沒找到為差', () => {
  assert.equal(SL.ledgerTier(true, 1), 'good');
  assert.equal(SL.ledgerTier(true, 2), 'ok');
  assert.equal(SL.ledgerTier(false, 2), 'bad');
});

// ---------- 雜貨鋪 ----------
test('grocer: bestValue 是 0/1 背包最佳值（小例子手算）', () => {
  const items = [{ w: 2, v: 3 }, { w: 3, v: 4 }, { w: 4, v: 5 }, { w: 5, v: 6 }];
  assert.equal(SL.bestValue(items, 5), 7);   // 取 w2+w3 (重 5、值 7)
  assert.equal(SL.bestValue(items, 9), 12);  // 取 w2+w3+w4 (重 9、值 3+4+5)
});
test('grocer: 雜貨鋪實際資料的 bestValue 與暴力法一致', () => {
  const items = cfgAll.shops.grocer.items;
  const cap = cfgAll.shops.grocer.cap;
  let brute = 0;
  for (let mask = 0; mask < (1 << items.length); mask++) {
    let w = 0, v = 0;
    for (let i = 0; i < items.length; i++) if (mask & (1 << i)) { w += items[i].w; v += items[i].v; }
    if (w <= cap && v > brute) brute = v;
  }
  assert.equal(SL.bestValue(items, cap), brute);
});
test('grocer: packSum 超重標記，packTier 依比例', () => {
  const items = cfgAll.shops.grocer.items;
  assert.equal(SL.packSum([0, 1, 2, 3, 4, 5], items, 10).over, true);
  const thr = cfgAll.shops.grocer.thr;
  assert.equal(SL.packTier(19, 20, thr), 'good');     // 0.95
  assert.equal(SL.packTier(17, 20, thr), 'ok');       // 0.85
  assert.equal(SL.packTier(10, 20, thr), 'bad');
});

// ---------- 醫館 ----------
test('clinic: hasSymptom 與 diagTier', () => {
  const c = cfgAll.shops.clinic.conditions;
  assert.equal(SL.hasSymptom(c, '風寒', '咳嗽'), true);
  assert.equal(SL.hasSymptom(c, '風寒', '失眠'), false);
  assert.equal(SL.diagTier(true, 2), 'good');
  assert.equal(SL.diagTier(true, 3), 'ok');
  assert.equal(SL.diagTier(false, 1), 'bad');
});
test('clinic: 每種病症的症狀互不重複（問到一個陽性就能唯一判定）', () => {
  const c = cfgAll.shops.clinic.conditions;
  const seen = [];
  Object.keys(c).forEach((n) => c[n].forEach((s) => { assert.ok(!seen.includes(s), '重複症狀 ' + s); seen.push(s); }));
});

// ---------- 胭脂鋪 ----------
test('cosmetic: dotTier 以百分比距離判定', () => {
  const thr = cfgAll.shops.cosmetic.thr;
  const t = { x: 50, y: 50 };
  assert.equal(SL.dotTier(52, 51, t, thr), 'good');   // 約 2.2
  assert.equal(SL.dotTier(56, 50, t, thr), 'ok');     // 6
  assert.equal(SL.dotTier(70, 50, t, thr), 'bad');
});
test('cosmetic: dotDraw 在 range 內', () => {
  const cfg = cfgAll.shops.cosmetic;
  for (let seed = 1; seed <= 30; seed++) {
    const p = SL.dotDraw(cfg, seeded(seed));
    assert.ok(p.x >= cfg.range[0] && p.x <= cfg.range[1]);
    assert.ok(p.y >= cfg.range[0] && p.y <= cfg.range[1]);
  }
});

// ---------- 書坊 ----------
test('bookshop: bookDeal 是排列且不是已排好的順序', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const p = SL.bookDeal(4, seeded(seed));
    assert.deepEqual([...p].sort(), [0, 1, 2, 3]);
    assert.equal(SL.isSorted(p), false);
  }
});
test('bookshop: swapped 不改原陣列；bookTier 依對調次數', () => {
  const a = [2, 0, 1, 3];
  const b = SL.swapped(a, 0, 1);
  assert.deepEqual(a, [2, 0, 1, 3]);
  assert.deepEqual(b, [0, 2, 1, 3]);
  const thr = cfgAll.shops.bookshop.thr;
  assert.equal(SL.bookTier(true, 2, thr), 'good');
  assert.equal(SL.bookTier(true, 5, thr), 'ok');
  assert.equal(SL.bookTier(false, 6, thr), 'bad');
});

// ---------- 馬市 ----------
test('horsemarket: horseTier 依完整數值排名（第一 good、第二 ok）', () => {
  const cfg = cfgAll.shops.horsemarket;
  const horses = [
    { name: 'a', stats: { 腳力: 3, 性情: 5, 膽量: 3 } },   // 0.5*3+0.2*5+0.3*3=3.4
    { name: 'b', stats: { 腳力: 9, 性情: 1, 膽量: 9 } },   // 4.5+0.2+2.7=7.4
    { name: 'c', stats: { 腳力: 6, 性情: 6, 膽量: 2 } },   // 3+1.2+0.6=4.8
  ];
  assert.equal(SL.horseTier(1, horses, cfg.weights), 'good');
  assert.equal(SL.horseTier(2, horses, cfg.weights), 'ok');
  assert.equal(SL.horseTier(0, horses, cfg.weights), 'bad');
});

// ---------- 資料與程式對得上 ----------
const NEW_SHOPS = ['inn', 'opera', 'teahouse', 'jewelry', 'merchant', 'bank', 'grocer', 'clinic', 'cosmetic', 'bookshop', 'horsemarket'];
test('data: 11 家新店都在 shops.json 有店面，且在 shop-games.json 有玩法設定', () => {
  const mapIds = shopsAll.shops.map((s) => s.id);
  NEW_SHOPS.forEach((id) => {
    assert.ok(mapIds.includes(id), id + ' 不在 shops.json');
    assert.ok(cfgAll.shops[id], id + ' 缺玩法設定');
  });
});
test('data: 每家玩法的 game 都有對應實作，且 gain 三種結果齊全', () => {
  const known = ['timing', 'hold', 'herbs', 'sequence', 'measure', 'match', 'rhythm', 'pour', 'catch', 'haggle', 'audit', 'pack', 'diagnose', 'dot', 'reorder', 'inspect'];
  const gamesSrc = fs.readFileSync(path.join(DIR, 'games.js'), 'utf8');
  Object.keys(cfgAll.shops).forEach((id) => {
    const s = cfgAll.shops[id];
    assert.ok(known.includes(s.game), id + ' 未知玩法 ' + s.game);
    ['good', 'ok', 'bad'].forEach((t) => assert.ok(s.gain[t] && s.gain[t].msg, id + ' 缺 gain.' + t));
    assert.ok(gamesSrc.indexOf("'" + s.game + "'") >= 0 || gamesSrc.indexOf(s.game + ':') >= 0, id + ' 的玩法 ' + s.game + ' 未在 games.js 登記');
  });
});
test('data: 新玩法參數齊全（門檻、時長、數量）', () => {
  const d = cfgAll.shops;
  assert.ok(d.inn.rooms.length >= d.inn.boardSize && d.inn.boardSize >= d.inn.rounds);
  assert.ok(d.opera.beats.every((b, i, a) => i === 0 || b > a[i - 1]));
  assert.ok(d.jewelry.total >= d.jewelry.targets);
  assert.ok(d.jewelry.palette[d.jewelry.target]);
  assert.ok(d.merchant.floor < d.merchant.start && d.merchant.budget[0] >= d.merchant.floor);
  assert.ok(d.grocer.items.every((it) => it.w <= d.grocer.cap));
  assert.ok(d.horsemarket.revealMax <= d.horsemarket.stats.length * d.horsemarket.names.length);
  assert.ok(d.bookshop.volumes.length >= 2);
});

console.log('\n' + passed + ' passed');
