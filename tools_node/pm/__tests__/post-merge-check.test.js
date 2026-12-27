'use strict';
const test = require('node:test');
const assert = require('node:assert');
const pmc = require('../post-merge-check');

test('parseTscErrors：只抓 "path(line,col): error TSxxxx:" 格式', () => {
  const out = [
    'assets/scripts/a.ts(3,5): error TS2304: Cannot find name \'foo\'.',
    'Found 1 error.',
    'assets/scripts/b.ts(10,1): error TS2300: Duplicate identifier \'X\'.',
    '',
  ].join('\n');
  const rows = pmc.parseTscErrors(out);
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].code, 'TS2304');
  assert.strictEqual(rows[0].line, 3);
  assert.strictEqual(rows[1].file, 'assets/scripts/b.ts');
});

test('classifyTscErrors：重複宣告／找不到名稱、其他型別、缺套件分三組', () => {
  const rows = [
    { code: 'TS2304', file: 'a', line: 1, msg: '' },
    { code: 'TS2552', file: 'a', line: 2, msg: '' },
    { code: 'TS2300', file: 'b', line: 1, msg: '' },
    { code: 'TS2393', file: 'b', line: 2, msg: '' },
    { code: 'TS2307', file: 'c', line: 1, msg: '' },
    { code: 'TS2339', file: 'd', line: 1, msg: '' },
  ];
  const c = pmc.classifyTscErrors(rows);
  assert.strictEqual(c.dupOrUndeclared.length, 4);
  assert.strictEqual(c.missingPkg.length, 1);
  assert.strictEqual(c.otherType.length, 1);
  assert.strictEqual(c.otherType[0].code, 'TS2339');
});

test('readMetaUuid：取頂層 uuid，轉小寫，取不到回傳 null', () => {
  const text = '{\n  "ver": "1.0.0",\n  "uuid": "ABCDEF12-3456-7890-abcd-ef1234567890",\n  "subMetas": {}\n}';
  assert.strictEqual(pmc.readMetaUuid(text), 'abcdef12-3456-7890-abcd-ef1234567890');
  assert.strictEqual(pmc.readMetaUuid('{"ver":"1"}'), null);
});

test('checkMetaFiles：找出孤兒 meta 與 uuid 重複', () => {
  const metas = {
    'assets/a.png.meta': '{\n  "uuid": "aaaaaaaa-0000-0000-0000-000000000001"\n}',
    'assets/b.png.meta': '{\n  "uuid": "aaaaaaaa-0000-0000-0000-000000000001"\n}',
    'assets/gone.png.meta': '{\n  "uuid": "bbbbbbbb-0000-0000-0000-000000000002"\n}',
  };
  const assets = new Set(['assets/a.png', 'assets/b.png']);
  const r = pmc.checkMetaFiles(metas, assets);
  assert.deepStrictEqual(r.orphans, ['assets/gone.png.meta']);
  assert.strictEqual(r.dups.length, 1);
  assert.deepStrictEqual(r.dups[0].files, ['assets/a.png.meta', 'assets/b.png.meta']);
});

test('checkMetaFiles：沒問題時兩者皆空', () => {
  const metas = { 'assets/a.png.meta': '{\n  "uuid": "cccccccc-0000-0000-0000-000000000003"\n}' };
  const r = pmc.checkMetaFiles(metas, new Set(['assets/a.png']));
  assert.deepStrictEqual(r.orphans, []);
  assert.deepStrictEqual(r.dups, []);
});

test('findConflictMarkers：只抓行首的衝突標記，回傳行號', () => {
  const text = 'ok\n<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> branch\nx = "<<<<<<<"\n';
  assert.deepStrictEqual(pmc.findConflictMarkers(text), [2, 4, 6]);
  assert.deepStrictEqual(pmc.findConflictMarkers('沒有衝突\n'), []);
});

test('checkSaveVersionSource：合法 semver 通過；缺常數或格式錯誤不過', () => {
  assert.strictEqual(pmc.checkSaveVersionSource("export const SAVE_VERSION_LATEST = '1.3.0';").ok, true);
  assert.strictEqual(pmc.checkSaveVersionSource("export const SAVE_VERSION_LATEST = '1.3';").ok, false);
  assert.strictEqual(pmc.checkSaveVersionSource('const x = 1;').ok, false);
});

test('formatResults：全過一行摘要；沒過列細節且每項最多 3 行', () => {
  const ok = pmc.formatResults([{ name: 'A', ok: true }]);
  assert.strictEqual(ok[0], '合併後檢查：1 項全過');
  const bad = pmc.formatResults([{ name: 'B', ok: false, detail: ['1', '2', '3', '4', '5'] }]);
  assert.strictEqual(bad[0], '合併後檢查：1 項沒過');
  assert.ok(bad.some((l) => l.includes('另 2 筆')));
  assert.ok(bad.length <= pmc.MAX_LINES);
});

test('formatResults：行數不超過 20', () => {
  const many = [];
  for (let i = 0; i < 30; i++) many.push({ name: `項${i}`, ok: false, detail: ['a', 'b', 'c'] });
  assert.ok(pmc.formatResults(many).length <= pmc.MAX_LINES);
});
