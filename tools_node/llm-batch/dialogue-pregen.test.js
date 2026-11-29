'use strict';
const test = require('node:test');
const assert = require('node:assert');
const dp = require('./dialogue-pregen');

test('cacheKeyOf 與欄位順序無關、同參數同鍵', () => {
  const a = dp.cacheKeyOf({ bucketVersion: 3, generalId: 'cao-cao', mood: 'calm', relationBucket: 2 });
  const b = dp.cacheKeyOf({ relationBucket: 2, mood: 'calm', generalId: 'cao-cao', bucketVersion: 3 });
  assert.strictEqual(a, b);
  assert.strictEqual(a.length, 24);
  assert.notStrictEqual(a, dp.cacheKeyOf({ bucketVersion: 3, generalId: 'cao-cao', mood: 'calm', relationBucket: 3 }));
});

test('personalityOf 依最高屬性映射', () => {
  assert.strictEqual(dp.personalityOf({ str: 99, int: 1, lea: 1, pol: 1, cha: 1, luk: 1 }), 'Brave');
  assert.strictEqual(dp.personalityOf({ str: 1, int: 90, lea: 1, pol: 1, cha: 1, luk: 1 }), 'Wise');
  assert.strictEqual(dp.personalityOf({ str: 1, int: 1, lea: 1, pol: 1, cha: 80, luk: 1 }), 'Playful');
});

test('checkDialogueText 擋禁詞、女將自稱某、無中文', () => {
  assert.deepStrictEqual(dp.checkDialogueText('主公，這事我有把握。', '男'), []);
  assert.ok(dp.checkDialogueText('這是AI說的話', '男').includes('禁詞'));
  assert.ok(dp.checkDialogueText('主公，某以為可行', '女').includes('女將自稱某'));
  assert.deepStrictEqual(dp.checkDialogueText('主公，某人說的話不算', '女'), []);
  assert.ok(dp.checkDialogueText('hello', '男').includes('無中文'));
});

test('CONTEXTS 與 RELATIONS 為固定類別', () => {
  assert.deepStrictEqual(Object.keys(dp.RELATIONS), ['0', '1', '2', '3', '4']);
  assert.ok(dp.CONTEXTS.greeting && dp.CONTEXTS['daily-chat']);
});

test('CONTEXTS 含 8 個情境（含 6 個新增情境）', () => {
  for (const k of ['greeting', 'daily-chat', 'praised', 'neglected', 'rewarded', 'pre_campaign', 'post_campaign', 'life_skill']) {
    assert.ok(dp.CONTEXTS[k], k);
  }
});

test('thinkingFor：Sonnet 用 between_tools、Haiku 用 disabled', () => {
  assert.deepStrictEqual(dp.thinkingFor('claude-sonnet-5-5'), { type: 'between_tools' });
  assert.deepStrictEqual(dp.thinkingFor('claude-haiku-5-5'), { type: 'disabled' });
});

test('同一鍵的 sample 序號會產生不同 cacheKey，且 sample 未設時鍵不變', () => {
  const base = { bucketVersion: 3, generalId: 'cao-cao', mood: 'calm', relationBucket: 2 };
  assert.notStrictEqual(dp.cacheKeyOf({ ...base, sample: 1 }), dp.cacheKeyOf({ ...base, sample: 2 }));
  assert.strictEqual(dp.cacheKeyOf(base), dp.cacheKeyOf({ ...base }));
});
