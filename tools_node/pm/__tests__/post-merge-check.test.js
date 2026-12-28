'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const pmc = require('../post-merge-check');

const PKG = 'C:/Users/User/3KLife/node_modules';

/** 與 collectErrors 同形狀：prod／test 為 {rows: [原始 tsc 錯誤列]}。 */
function fakeCur(overrides) {
  return {
    imp: [],
    prod: { rows: [] },
    test: { rows: [] },
    saveSrc: "export const SAVE_VERSION_LATEST = '1.3.0';",
    ...overrides,
  };
}

const raw = (code, file, line, msg) => ({ code, file, line, msg });

const extra = (over) => ({
  fp: [],
  reg: [],
  meta: { items: [], note: '' },
  conflict: [],
  ...over,
});

test('parseTscErrors：只抓 "path(line,col): error TSxxxx:" 格式，路徑統一斜線', () => {
  const out = [
    'assets/scripts/a.ts(3,5): error TS2304: Cannot find name \'foo\'.',
    'Found 1 error.',
    'assets\\scripts\\b.ts(10,1): error TS2300: Duplicate identifier \'X\'.',
    '',
  ].join('\n');
  const rows = pmc.parseTscErrors(out);
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].code, 'TS2304');
  assert.strictEqual(rows[0].line, 3);
  assert.strictEqual(rows[1].file, 'assets/scripts/b.ts');
});

test('classifyTscErrors：找不到名稱、重複宣告、其他型別、缺套件分四組', () => {
  const rows = [
    { code: 'TS2304', file: 'a', line: 1, msg: '' },
    { code: 'TS2552', file: 'a', line: 2, msg: '' },
    { code: 'TS2300', file: 'b', line: 1, msg: '' },
    { code: 'TS2393', file: 'b', line: 2, msg: '' },
    { code: 'TS2307', file: 'c', line: 1, msg: '' },
    { code: 'TS2339', file: 'd', line: 1, msg: '' },
  ];
  const c = pmc.classifyTscErrors(rows);
  assert.strictEqual(c.undeclared.length, 2);
  assert.strictEqual(c.dup.length, 2);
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

test('assetSetFromPaths：由 git 檔案清單推出祖先資料夾，稀疏樹不會把資料夾 meta 當孤兒', () => {
  const set = pmc.assetSetFromPaths(['assets/scripts/battle/A.ts', 'assets/scripts/battle/A.ts.meta', 'assets/x.png']);
  assert.ok(set.has('assets/scripts'));
  assert.ok(set.has('assets/scripts/battle'));
  assert.ok(set.has('assets/scripts/battle/A.ts'));
  assert.ok(!set.has('assets/scripts/battle/A.ts.meta'));
  const r = pmc.checkMetaFiles(
    { 'assets/scripts/battle.meta': '{"uuid":"cccccccc-0000-0000-0000-000000000003"}' },
    set,
  );
  assert.deepStrictEqual(r.orphans, []);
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

test('applyCounts：同 key 在基準有 n 筆就放行 n 筆，多出來的才算新增', () => {
  const items = [{ key: 'a' }, { key: 'a' }, { key: 'a' }, { key: 'b' }];
  const shown = pmc.applyCounts(items, { a: 2 });
  assert.deepStrictEqual(shown.map((i) => i.key), ['a', 'b']);
  assert.strictEqual(pmc.applyCounts(items, {}).length, 4);
});

test('evaluateRows：好版本（無錯）九列全過', () => {
  const rows = pmc.evaluateRows(fakeCur({}), null, extra({}), { types: {}, testMax: 0 });
  assert.strictEqual(rows.length, 9);
  assert.ok(rows.every((r) => r.ok), JSON.stringify(rows.filter((r) => !r.ok)));
});

test('evaluateRows：壞版本（找不到名稱 installLeftoverCheck）→ 漏引用列紅', () => {
  const bad = fakeCur({
    prod: { rows: [raw('TS2304', 'f.ts', 1, "Cannot find name 'installLeftoverCheck'.")] },
  });
  const rows = pmc.evaluateRows(bad, null, extra({}), { types: {}, testMax: 0 });
  const leak = rows.find((r) => r.name === '漏引用');
  assert.strictEqual(leak.ok, false);
  assert.ok(leak.detail[0].includes('installLeftoverCheck'));
  assert.strictEqual(rows.find((r) => r.name === '型別').ok, true);
});

test('evaluateRows：有基準時只列新增的錯（舊錯不列、新錯列）', () => {
  const oldErr = raw('TS2339', 'x.ts', 1, 'old');
  const newErr = raw('TS2339', 'y.ts', 9, 'new');
  const base = fakeCur({ prod: { rows: [oldErr] } });
  const cur = fakeCur({ prod: { rows: [oldErr, newErr] } });
  const rows = pmc.evaluateRows(cur, base, extra({}), null);
  const typeRow = rows.find((r) => r.name === '型別');
  assert.strictEqual(typeRow.ok, false);
  assert.deepStrictEqual(typeRow.detail, ['y.ts:9 TS2339 new']);
  const same = pmc.evaluateRows(base, base, extra({}), null);
  assert.ok(same.find((r) => r.name === '型別').ok);
});

test('evaluateRows：存檔版本與基準比，不同就紅', () => {
  const base = fakeCur({ saveSrc: "export const SAVE_VERSION_LATEST = '1.2.0';" });
  const cur = fakeCur({ saveSrc: "export const SAVE_VERSION_LATEST = '1.3.0';" });
  const save = pmc.evaluateRows(cur, base, extra({}), null).find((r) => r.name === '存檔版本');
  assert.strictEqual(save.ok, false);
  assert.ok(save.detail[0].includes('1.2.0') && save.detail[0].includes('1.3.0'));
});

test('evaluateRows：測試檔依 maxErrors 上限判定（無基準時）', () => {
  const t = raw('TS7006', 't.ts', 1, 'x');
  const over = pmc.evaluateRows(fakeCur({ test: { rows: [t] } }), null, extra({}), { types: {}, testMax: 0 });
  assert.strictEqual(over.find((r) => r.name === '測試檔').ok, false);
  const within = pmc.evaluateRows(fakeCur({ test: { rows: [t] } }), null, extra({}), { types: {}, testMax: 1 });
  assert.strictEqual(within.find((r) => r.name === '測試檔').ok, true);
});

test('formatResults：全過一行摘要；沒過列細節且每項最多 3 行', () => {
  const ok = pmc.formatResults([{ name: 'A', ok: true }]);
  assert.strictEqual(ok[0], '合併後檢查：1 項全過');
  const bad = pmc.formatResults([{ name: 'B', ok: false, detail: ['1', '2', '3', '4', '5'] }]);
  assert.strictEqual(bad[0], '合併後檢查：1 項沒過');
  assert.ok(bad.some((l) => l.includes('另 2 筆')));
  assert.ok(bad.length <= pmc.MAX_LINES);
});

test('formatResults：行數不超過 20（9 列全紅、每列多筆細節）', () => {
  const rows = [];
  for (let i = 0; i < 9; i++) rows.push({ name: `項${i}`, ok: false, detail: ['a', 'b', 'c', 'd'] });
  const lines = pmc.formatResults(rows, '合併後檢查（基準 x）');
  assert.ok(lines.length <= pmc.MAX_LINES);
  assert.strictEqual(lines[0], '合併後檢查（基準 x）：9 項沒過');
});

test('resolveBaseline：路徑直接用；不存在且不是 commit 就回報錯誤', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmc-base-'));
  try {
    assert.strictEqual(pmc.resolveBaseline(process.cwd(), dir).path, path.resolve(dir));
    const bad = pmc.resolveBaseline(process.cwd(), 'no-such-ref-xyz-123');
    assert.ok(bad.error);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('tscRun（小型夾具）：抓到找不到名稱；沒有 tsconfig.test.json 時測試列略過', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pmc-fx-'));
  try {
    fs.mkdirSync(path.join(root, 'assets', 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'assets', 'scripts', 'a.ts'), 'export const a: number = 1;\n');
    fs.writeFileSync(path.join(root, 'assets', 'scripts', 'b.ts'), 'export function f() { return installLeftoverCheck(); }\n');
    fs.writeFileSync(path.join(root, 'tsconfig.cc-check.json'), JSON.stringify({
      compilerOptions: { target: 'ES2017', module: 'commonjs', moduleResolution: 'node', noEmit: true, skipLibCheck: true, types: ['node'], baseUrl: '.' },
      include: ['assets/scripts/**/*.ts'],
    }));
    const prod = pmc.tscRun(root, PKG, 'prod');
    assert.ok(!prod.error, prod.error);
    const groups = pmc.classifyTscErrors(prod.rows);
    assert.strictEqual(groups.undeclared.length, 1);
    assert.strictEqual(groups.undeclared[0].file, 'assets/scripts/b.ts');
    assert.strictEqual(groups.dup.length, 0);
    const test = pmc.tscRun(root, PKG, 'test');
    assert.strictEqual(test.skipped, true);
    assert.deepStrictEqual(test.rows, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
