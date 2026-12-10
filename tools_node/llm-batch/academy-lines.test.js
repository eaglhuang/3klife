'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const al = require('./academy-lines');

const CATALOG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'assets/resources/data/academy-lines/academy-line-contexts.json'), 'utf8'));

test('expandKeys：56 情境 × 4 性格 = 224 把鍵，鍵不重複，對得上 Python 算出的對照值', () => {
  const keys = al.expandKeys(CATALOG);
  assert.strictEqual(keys.length, 224);
  assert.strictEqual(new Set(keys.map((k) => k.cacheKey)).size, 224);
  const spring = keys.find((k) => k.ctx.contextKey === 'academy-outing-spring' && k.personality === 'Loyal');
  assert.strictEqual(spring.cacheKey, '38258b92be9f3f116e9ecef6');
});

test('checkLine：擋過長過短、禁詞、文言、句首稱呼、無標點', () => {
  assert.deepStrictEqual(al.checkLine('哎呀，這條石板路走起來好舒坦，我一點都不想回去讀書了。'), []);
  assert.ok(al.checkLine('太短了。').includes('過短'));
  assert.ok(al.checkLine('這是系統說的話，我覺得有點奇怪呢，還是去逛逛好了。').includes('禁詞'));
  assert.ok(al.checkLine('主公你看這個景色真好，我們多待一會兒再回去吧。').includes('句首稱呼'));
  assert.ok(al.checkLine('哎呀這景色真好我們多待一會兒再回去讀書吧好嗎好嗎好嗎好嗎好嗎').includes('結尾無標點'));
  assert.ok(al.checkLine('吾輩今日心情大好，想去外頭走走看看風景。').includes('文言或自稱某'));
});

test('mergeResults：合格才收、每鍵最多 3 句、重複句不收；buildLibrary 輸出中台匯入格式', () => {
  const task = al.buildTask ? al.buildTask(CATALOG, { limit: 1 }) : null;
  const row = task.rows[0];
  const state = { version: 1, round: 0, costUsd: 0, keys: {} };
  const lines = ['哎呀，這條河邊的風好涼快，我想再多走一段路再回去。', '嘿嘿，河裡有條魚跳起來了，我差點被濺到一臉水花呢！', '我蹲在石頭上看了好久的水，心裡慢慢安靜下來了。', '這是第四句也很合格，但是這一鍵已經滿了所以不會收。'];
  const stats = al.mergeResults(task, [{ id: row.id, ok: true, costUsd: 0.01, data: { lines: [lines[0], lines[0], ...lines.slice(1)] } }], state);
  assert.strictEqual(stats.accepted, 3);
  assert.strictEqual(state.keys[row.cacheKey].lines.length, 3);
  const lib = al.buildLibrary(CATALOG, state, '2026-12-09T00:00:00.000Z');
  assert.strictEqual(lib.format, '3klife-dialogue-library');
  assert.strictEqual(lib.version, 1);
  assert.strictEqual(lib.count, 3);
  assert.strictEqual(lib.lines[0].key, row.cacheKey);
  assert.strictEqual(lib.lines[0].bucket.generalId, '*');
  assert.strictEqual(al.cacheKeyOf(lib.lines[0].bucket), lib.lines[0].key);
});

test('buildTask --missing：沒有 state 時全排、每列要 3 句多要 1 句備用；buildRulesFragment 釘死心情', () => {
  const task = al.buildTask(CATALOG, { missing: true, state: null });
  assert.strictEqual(task.rows.length, 224, '沒有 state 檔時全部都算缺');
  assert.ok(task.rows.every((r) => r.need === 3 && r.ask === 4));
  const frag = al.buildRulesFragment(CATALOG);
  assert.strictEqual(Object.keys(frag.contexts).length, 56);
  for (const o of frag.contextOverrides) assert.ok(o.low === o.mid && o.mid === o.high);
});
