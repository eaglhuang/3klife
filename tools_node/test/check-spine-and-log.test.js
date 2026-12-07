#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCRIPT = path.resolve(__dirname, '..', 'check-spine-and-log.js');
const { analyzeLog, analyzeSpineJson, parseAtlas, resolveExact } = require(SCRIPT);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spine-log-check-'));

function write(name, content) {
  const p = path.join(tmp, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return p;
}

function cli(args) {
  const r = cp.spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', cwd: tmp });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}

function failRow(out, id) {
  return new RegExp(`\\| ${id} \\|[^\\n]*\\| FAIL \\|`).test(out);
}

function passRow(out, id) {
  return new RegExp(`\\| ${id} \\|[^\\n]*\\| PASS \\|`).test(out);
}

const VALID_JSON = {
  skeleton: { spine: '4.2.0' },
  bones: [{ name: 'root' }, { name: 'body', parent: 'root' }],
  slots: [{ name: 'body_slot', bone: 'body', attachment: 'body' }],
  skins: [{ name: 'default', attachments: { body_slot: { body: { type: 'region', width: 10, height: 10 } } } }],
  animations: {
    idle: {
      bones: { body: { rotate: [{ time: 0, angle: 0 }, { time: 0.5, angle: 5 }] } },
      slots: { body_slot: { attachment: [{ time: 0, name: 'body' }] } },
    },
  },
};

const VALID_ATLAS = [
  'hero.png',
  'size: 64,64',
  'format: RGBA8888',
  'filter: Linear,Linear',
  'repeat: none',
  'body',
  '  rotate: false',
  '  xy: 0, 0',
  '  size: 10, 10',
  '  orig: 10, 10',
  '  offset: 0, 0',
  '  index: -1',
  '',
].join('\n');

const CLEAN_LOG = ['[INFO] boot ok', '[INFO] scene LobbyScene loaded', '[WARN] deprecated api used', ''].join('\n');

/** 建立一組有效樣本目錄；覆寫可以指定各檔內容（null 代表不建立）。 */
function sample(tag, files = {}) {
  const dir = path.join(tmp, tag);
  fs.mkdirSync(dir, { recursive: true });
  const base = {
    'hero.json': JSON.stringify(VALID_JSON, null, 2),
    'hero.atlas': VALID_ATLAS,
    'hero.png': 'not-really-a-png',
    'clean.log': CLEAN_LOG,
  };
  const merged = { ...base, ...files };
  for (const [name, content] of Object.entries(merged)) {
    if (content === null) continue;
    fs.writeFileSync(path.join(dir, name), content);
  }
  for (const [name, content] of Object.entries(merged)) {
    if (content === null) {
      const p = path.join(dir, name);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  }
  return dir;
}

function spineArgs(dir, extra = []) {
  return ['--log', path.join(dir, 'clean.log'), '--spine', path.join(dir, 'hero.json'), '--spine', path.join(dir, 'hero.atlas'), ...extra];
}

const cases = [];
const test = (name, fn) => cases.push({ name, fn });

test('有效樣本全 PASS，結束碼 0', () => {
  const dir = sample('valid');
  const r = cli(spineArgs(dir));
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /總結果：\*\*PASS\*\*/);
  assert.equal(/\| FAIL \|/.test(r.out), false);
  for (const id of ['J1', 'J2', 'J3', 'J4', 'J5', 'A1', 'A2', 'T1', 'T2', 'L1']) assert.ok(passRow(r.out, id), id);
});

test('損壞 JSON：J1 FAIL，結束碼 1', () => {
  const dir = sample('bad-json', { 'hero.json': '{"bones": [ {"name": "root"}' });
  const r = cli(spineArgs(dir));
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'J1'));
  assert.match(r.out, /解析失敗/);
});

test('缺必要欄位 slots：J2 FAIL，結束碼 1', () => {
  const broken = { ...VALID_JSON };
  delete broken.slots;
  const dir = sample('missing-slots', { 'hero.json': JSON.stringify(broken) });
  const r = cli(spineArgs(dir));
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'J2'));
  assert.match(r.out, /slots/);
});

test('動畫時間軸負數與遞減：J5 FAIL', () => {
  const bad = JSON.parse(JSON.stringify(VALID_JSON));
  bad.animations.idle.bones.body.rotate = [{ time: 0.5, angle: 0 }, { time: -1, angle: 5 }];
  const dir = sample('bad-time', { 'hero.json': JSON.stringify(bad) });
  const r = cli(spineArgs(dir));
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'J5'));
  assert.match(r.out, /time 為負數/);
  assert.match(r.out, /time 未遞增/);
});

test('動畫引用不存在的 bone 與 attachment：J3、J4 FAIL', () => {
  const bad = JSON.parse(JSON.stringify(VALID_JSON));
  bad.animations.idle.bones.ghost = { rotate: [{ time: 0, angle: 1 }] };
  bad.animations.idle.slots.body_slot.attachment = [{ time: 0, name: 'nope' }];
  const dir = sample('bad-ref', { 'hero.json': JSON.stringify(bad) });
  const r = cli(spineArgs(dir));
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'J3'));
  assert.ok(failRow(r.out, 'J4'));
});

test('缺 atlas：A1 FAIL，結束碼 1', () => {
  const dir = sample('no-atlas', { 'hero.atlas': null });
  const r = cli(['--log', path.join(dir, 'clean.log'), '--spine', path.join(dir, 'hero.json')]);
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'A1'));
  assert.match(r.out, /缺少同名 atlas/);
});

test('缺 texture：T2 FAIL，結束碼 1', () => {
  const dir = sample('no-texture', { 'hero.png': null });
  const r = cli(spineArgs(dir));
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'T2'));
  assert.match(r.out, /texture 檔案不存在/);
});

test('texture 大小寫不一致：T2 FAIL 並指出實際檔名', () => {
  const dir = sample('case-texture', { 'hero.atlas': VALID_ATLAS.replace('hero.png', 'Hero.PNG') });
  // 實際檔案為 hero.png，atlas 宣告 Hero.PNG
  const r = cli(spineArgs(dir));
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'T2'));
  assert.match(r.out, /大小寫不一致，實際檔名為 hero\.png/);
});

test('texture 副檔名不一致：T2 FAIL', () => {
  const dir = sample('ext-texture', { 'hero.atlas': VALID_ATLAS.replace('hero.png', 'hero.jpg') });
  const r = cli(spineArgs(dir));
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'T2'));
  assert.match(r.out, /副檔名不一致/);
});

test('attachment region 在 atlas 找不到：A2 FAIL', () => {
  const atlasNoRegion = VALID_ATLAS.replace('\nbody\n', '\nother\n');
  const dir = sample('no-region', { 'hero.atlas': atlasNoRegion });
  const r = cli(spineArgs(dir));
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'A2'));
});

test('含 runtime error 的 log：分類、行號與 stack 皆輸出，結束碼 1', () => {
  const dir = sample('bad-log', {
    'bad.log': [
      '[INFO] start',
      '[ERROR] TypeError: Cannot read property \'x\' of null',
      '    at HallStageCrowd.update (assets/scripts/HallStageCrowd.ts:120:9)',
      '    at Scheduler.tick (engine.js:88:3)',
      '[ERROR] Failed to load asset db://assets/resources/ui/x.png',
      '[WARN] slow frame',
      '',
    ].join('\n'),
  });
  const r = cli(['--log', path.join(dir, 'bad.log'), '--spine', path.join(dir, 'hero.json'), '--spine', path.join(dir, 'hero.atlas')]);
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'L4'), 'L4 節點／元件');
  assert.ok(failRow(r.out, 'L3'), 'L3 載入失敗');
  assert.match(r.out, /log 第 2 行/);
  assert.match(r.out, /log 第 5 行/);
  assert.match(r.out, /HallStageCrowd\.ts:120:9/);
  assert.match(r.out, /WARN 1 則/);
});

test('空 log：L1 FAIL', () => {
  const dir = sample('empty-log', { 'empty.log': '\n\n' });
  const r = cli(['--log', path.join(dir, 'empty.log'), '--spine', path.join(dir, 'hero.json'), '--spine', path.join(dir, 'hero.atlas')]);
  assert.equal(r.code, 1, r.out);
  assert.ok(failRow(r.out, 'L1'));
});

test('缺 --spine：輸入錯誤，結束碼 2，報告仍有 FAIL 列', () => {
  const dir = sample('no-spine');
  const r = cli(['--log', path.join(dir, 'clean.log')]);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /缺少 --spine/);
  assert.match(r.out, /總結果：\*\*FAIL（輸入錯誤）\*\*/);
});

test('log 檔不存在：輸入錯誤，結束碼 2', () => {
  const dir = sample('missing-log');
  const r = cli(['--log', path.join(dir, 'nope.log'), '--spine', path.join(dir, 'hero.json')]);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /檔案不存在/);
});

test('不支援的格式（二進位 .skel）：結束碼 2', () => {
  const dir = sample('skel', { 'hero.skel': '\u0000\u0001binary' });
  const r = cli(['--log', path.join(dir, 'clean.log'), '--spine', path.join(dir, 'hero.skel')]);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /格式不支援/);
});

test('未知參數：結束碼 2', () => {
  const dir = sample('unknown-arg');
  const r = cli([...spineArgs(dir), '--bogus']);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /未知參數/);
});

test('--out 寫入報告；指向輸入檔則拒絕', () => {
  const dir = sample('out');
  const outPath = path.join(dir, 'report.md');
  const ok = cli([...spineArgs(dir), '--out', outPath]);
  assert.equal(ok.code, 0, ok.out + ok.err);
  assert.match(fs.readFileSync(outPath, 'utf8'), /# Spine 與 Runtime Log 檢查報告/);
  const refused = cli([...spineArgs(dir), '--out', path.join(dir, 'hero.json')]);
  assert.equal(refused.code, 2, refused.out);
  assert.match(refused.out, /不可指向輸入檔/);
  assert.equal(fs.readFileSync(path.join(dir, 'hero.json'), 'utf8'), JSON.stringify(VALID_JSON, null, 2));
});

test('可重現命令段落存在', () => {
  const dir = sample('repro');
  const r = cli(spineArgs(dir));
  assert.match(r.out, /## 可重現命令/);
  assert.match(r.out, /check-spine-and-log\.js --log/);
});

test('單元：analyzeLog 分類與 stack 行號', () => {
  const log = analyzeLog('[ERROR] ENOENT: no such file x.png\n[ERROR] Spine skeleton attachment missing\n[ERROR] boom\n');
  const cats = log.issues.map((i) => i.check);
  assert.deepEqual(cats, ['L2', 'L5', 'L6']);
  assert.equal(log.issues[0].where, 'log 第 1 行');
});

test('單元：analyzeSpineJson 無效 JSON 標記 parsed=false', () => {
  const r = analyzeSpineJson('{');
  assert.equal(r.parsed, false);
  assert.equal(r.issues[0].check, 'J1');
});

test('單元：parseAtlas 無 page 時 T1 FAIL', () => {
  const r = parseAtlas('');
  assert.ok(r.issues.some((i) => i.check === 'T1'));
});

test('單元：resolveExact 區分 exact／case／ext／missing', () => {
  const dir = sample('resolve');
  assert.equal(resolveExact(dir, 'hero.png').state, 'exact');
  assert.equal(resolveExact(dir, 'HERO.png').state, 'case');
  assert.equal(resolveExact(dir, 'hero.jpg').state, 'ext');
  assert.equal(resolveExact(dir, 'ghost.png').state, 'missing');
});

let failed = 0;
for (const c of cases) {
  try {
    c.fn();
    process.stdout.write(`ok - ${c.name}\n`);
  } catch (e) {
    failed++;
    process.stdout.write(`not ok - ${c.name}\n${e.message}\n`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
process.stdout.write(`\n${cases.length - failed}/${cases.length} 通過\n`);
process.exitCode = failed ? 1 : 0;
