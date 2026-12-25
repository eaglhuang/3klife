/**
 * find-similar-sentences.js 單元測試（純 Node 內建 assert）
 * 執行：node tools_node/find-similar-sentences.test.js
 */

'use strict';

const assert = require('assert');
const {
  toBigrams,
  jaccard,
  collectSentences,
  findSimilarPairs,
} = require('./find-similar-sentences');

const b1 = toBigrams('{a}與{b}在市集第一次打照面。');
const b2 = toBigrams('{a}與{b}在酒肆第一次打照面。');
const b3 = toBigrams('烏雲密布，上游河水暴漲。');

assert.ok(jaccard(b1, b2) > 0.4, '高度相似短句分數應大於 0.4');
assert.ok(jaccard(b1, b3) < 0.2, '無關句子分數應小於 0.2');

const data = {
  items: [
    { id: 's1', text: '敵軍紮營在低窪河灘，隨時可能遭到水淹。' },
    { id: 's2', text: '敵軍紮營在低窪河灘，非常容易遭到水淹。' },
    { id: 's3', text: '書院的鐘聲敲響，學子紛紛收起竹簡。' },
  ],
};

const collected = collectSentences('test.json', data, 8);
assert.strictEqual(collected.length, 3);

const pairs = findSimilarPairs(collected, 0.5, 10);
assert.strictEqual(pairs.length, 1);
assert.strictEqual(pairs[0].a.id, 's1');
assert.strictEqual(pairs[0].b.id, 's2');

console.log('find-similar-sentences.test.js: ALL TESTS PASSED');
