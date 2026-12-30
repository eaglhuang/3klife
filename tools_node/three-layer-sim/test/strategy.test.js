'use strict';
// 測試：打法選人的手算小例子。
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/strategy.js');

const CATS = ['猛攻', '謀略'];
const C = (id, a, b) => ({ master: id, deputy: 'x', apt: { 猛攻: a, 謀略: b } });

test('[手算] 專精：挑該類最高者', () => {
  const cands = [C('a', 10, 5), C('b', 3, 9), C('c', 7, 7)];
  assert.equal(S.pickSpecialist(cands, '猛攻').master, 'a');
  assert.equal(S.pickSpecialist(cands, '謀略').master, 'b');
});

test('[手算] 均衡：最低類最高優先', () => {
  const cands = [C('a', 10, 1), C('b', 6, 6), C('c', 9, 5)];
  assert.equal(S.pickBalanced(cands, CATS).master, 'b');
});

test('[手算] 均衡：並列時總和高者勝', () => {
  const cands = [C('a', 5, 5), C('b', 5, 8)];
  assert.equal(S.pickBalanced(cands, CATS).master, 'b');
});
