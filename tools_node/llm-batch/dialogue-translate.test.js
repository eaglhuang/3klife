'use strict';
const test = require('node:test');
const assert = require('node:assert');
const dt = require('./dialogue-translate');

test('looksValid 擋空白與缺語言', () => {
  assert.strictEqual(dt.looksValid({ zhCn: '主公好', en: 'My lord', ja: '主君、ご機嫌よう' }), null);
  assert.strictEqual(dt.looksValid({ zhCn: '', en: 'x', ja: 'あ' }), '空白');
  assert.strictEqual(dt.looksValid({ zhCn: '主公', en: 'Hi', ja: 'hello' }), '日文無假名漢字');
});

test('mergeTranslations 保留原句並記錄失敗', () => {
  const items = [{ key: 'a', generalId: 'g', zhTw: '主公安好' }, { key: 'b', generalId: 'g', zhTw: '又來' }];
  const results = [
    { id: 'a', ok: true, costUsd: 0.001, data: { zhCn: '主公安好', en: 'My lord is well', ja: '主君、お元気で' } },
    { id: 'b', ok: false, error: 'x' },
  ];
  const { lines, stats } = dt.mergeTranslations(items, results, new Map());
  assert.strictEqual(lines.length, 1);
  assert.strictEqual(lines[0].textZhTw, '主公安好');
  assert.strictEqual(stats.failed.length, 1);
});

test('assemble 替換評審武將舊句並補上句首重排句', () => {
  const lib = [
    { key: 'k1', generalId: 'zhou-yu', gender: '男', bucket: null, textZhTw: '嘿，今日琴好。', textZhCn: 'x', textEn: 'x', textJa: 'x' },
    { key: 'k2', generalId: '', gender: '男', bucket: null, textZhTw: '主公請留步。', textZhCn: 'x', textEn: 'x', textJa: 'x' },
    { key: 'k3', generalId: '', gender: '女', bucket: null, textZhTw: '近來天涼，記得添衣。', textZhCn: 'x', textEn: 'x', textJa: 'x' },
  ];
  const judge = [{ generalId: 'zhou-yu', selected: [] }];
  const famous = [{ key: 's1', generalId: 'zhou-yu', textZhTw: '琴音正好', textZhCn: '琴音正好', textEn: 'x', textJa: 'x' }];
  const fix = [{ key: 'k3-new', generalId: '', textZhTw: '天涼了，添件衣。', textZhCn: '天凉了', textEn: 'x', textJa: 'x', bucket: { fixOf: 'k3' } }];
  const { lines, stats } = dt.assemble({ lib, judge, sonnetPlan: null, famous, fixTranslated: fix });
  assert.strictEqual(stats.droppedJudgeGenerals, 1);
  assert.strictEqual(stats.openingFixRequested, 2);
  assert.strictEqual(stats.openingFixed, 1); // k3 命中 fixOf
  assert.strictEqual(stats.openingFixFailed, 1); // k2 無重排句
  assert.ok(lines.some((l) => l.key === 's1'));
});
