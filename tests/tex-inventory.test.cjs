'use strict';
// node --test tests/tex-inventory.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const inv = require('../tools_node/qa/tex-inventory.js');

const tex = (uuid, mb, extra = {}) => ({ uuid, name: uuid, w: 64, h: 64, compressed: false, gpuMB: mb, decodedMB: 0, refCount: 1, users: [], ...extra });
const snap = (textures, max = 100) => ({ scene: 'S', textures, dc: { min: 1, avg: max / 2, max } });

test('diff：列出新增與放掉的貼圖與 MB', () => {
  const d = inv.diffSnapshots(snap([tex('a', 1), tex('b', 2)]), snap([tex('b', 2), tex('c', 4, { decodedMB: 1 })]));
  assert.deepStrictEqual(d.added.map((x) => x.uuid), ['c']);
  assert.deepStrictEqual(d.released.map((x) => x.uuid), ['a']);
  assert.strictEqual(d.addedMB, 5);
  assert.strictEqual(d.releasedMB, 1);
});

test('summary 與表格：繪製次數超過上限要標超標', () => {
  const s = inv.summarize(snap([tex('a', 1, { compressed: true }), tex('b', 2)], 250), 200);
  assert.strictEqual(s.count, 2);
  assert.strictEqual(s.compressed, 1);
  assert.strictEqual(s.gpuMB, 3);
  assert.strictEqual(s.dcOver, true);
  assert.ok(inv.toMarkdown(snap([tex('a', 1)], 250), 200).includes('超標'));
  assert.ok(!inv.toMarkdown(snap([tex('a', 1)], 150), 200).includes('超標'));
});
