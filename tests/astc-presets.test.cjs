'use strict';
// node --test tests/astc-presets.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const presets = require('../tools_node/astc-presets.js');
const guard = require('../tools_node/astc-build-guard.js');

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** 1x1 PNG；colorType 6＝RGBA、2＝RGB、3＝調色盤（withTrns 時帶 tRNS） */
function png(colorType, withTrns) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = colorType;
  const raw = Buffer.from([0, 1, 2, 3, 4].slice(0, colorType === 6 ? 5 : colorType === 2 ? 4 : 2));
  const parts = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr)];
  if (colorType === 3) parts.push(chunk('PLTE', Buffer.from([1, 2, 3])));
  if (withTrns) parts.push(chunk('tRNS', Buffer.from([0])));
  parts.push(chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

function tmpProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'astc-test-'));
  fs.mkdirSync(path.join(root, 'assets', 'resources'), { recursive: true });
  return root;
}
function addImage(root, name, buf, uuid, extraUserData = {}) {
  const file = path.join(root, 'assets', 'resources', name);
  fs.writeFileSync(file, buf);
  fs.writeFileSync(`${file}.meta`, `${JSON.stringify({ ver: '1.0.27', importer: 'image', uuid, userData: { type: 'texture', hasAlpha: true, ...extraUserData } }, null, 2)}\n`);
  return file;
}
const readMeta = (f) => JSON.parse(fs.readFileSync(`${f}.meta`, 'utf8'));

test('pngHasAlpha：RGBA、帶 tRNS 的調色盤算透明，RGB 不算', () => {
  assert.strictEqual(presets.pngHasAlpha(png(6)), true);
  assert.strictEqual(presets.pngHasAlpha(png(3, true)), true);
  assert.strictEqual(presets.pngHasAlpha(png(3, false)), false);
  assert.strictEqual(presets.pngHasAlpha(png(2)), false);
});

test('預設內容：6x6／5x5／4x4 各兩套，不透明後備 jpg85、透明後備 webp80', () => {
  const p = presets.buildPresets();
  assert.deepStrictEqual(Object.keys(p).sort(), ['astc4x4-alpha', 'astc4x4-opaque', 'astc5x5-alpha', 'astc5x5-opaque', 'astc6x6-alpha', 'astc6x6-opaque']);
  assert.deepStrictEqual(p['astc6x6-opaque'].options.web, { astc_6x6: { quality: 'medium' }, jpg: { quality: 85 } });
  assert.deepStrictEqual(p['astc6x6-alpha'].options.web, { astc_6x6: { quality: 'medium' }, webp: { quality: 80 } });
});

test('applyPresets：寫 presetId、透明圖開 fixAlpha、builder.json 合併、重跑不再變動', () => {
  const root = tmpProject();
  const a = addImage(root, 'alpha.png', png(6), 'aaaaaaaa-0000-4000-8000-000000000001');
  const o = addImage(root, 'opaque.png', png(2), 'aaaaaaaa-0000-4000-8000-000000000002', { hasAlpha: false });
  const r1 = presets.applyPresets(root, { write: true });
  assert.strictEqual(r1.changed.length, 2);
  assert.deepStrictEqual(readMeta(a).userData.compressSettings, { useCompressTexture: true, presetId: 'astc6x6-alpha' });
  assert.strictEqual(readMeta(a).userData.fixAlphaTransparencyArtifacts, true);
  assert.deepStrictEqual(readMeta(o).userData.compressSettings, { useCompressTexture: true, presetId: 'astc6x6-opaque' });
  assert.strictEqual(readMeta(o).userData.fixAlphaTransparencyArtifacts, undefined);
  const builder = JSON.parse(fs.readFileSync(path.join(root, 'settings/v2/packages/builder.json'), 'utf8'));
  assert.strictEqual(builder.textureCompressConfig.genMipmaps, false);
  assert.ok(builder.textureCompressConfig.userPreset['astc6x6-alpha']);
  const r2 = presets.applyPresets(root, { write: true });
  assert.strictEqual(r2.changed.length, 0);
  assert.strictEqual(r2.builder.changed, false);
});

test('沒寫 --write 不會動檔案；缺 meta 的圖會列出', () => {
  const root = tmpProject();
  fs.writeFileSync(path.join(root, 'assets/resources/nometa.png'), png(6));
  const a = addImage(root, 'a.png', png(6), 'aaaaaaaa-0000-4000-8000-000000000003');
  const before = fs.readFileSync(`${a}.meta`, 'utf8');
  const r = presets.applyPresets(root, { write: false });
  assert.deepStrictEqual(r.missingMeta, ['assets/resources/nometa.png']);
  assert.strictEqual(r.changed.length, 1);
  assert.strictEqual(fs.readFileSync(`${a}.meta`, 'utf8'), before);
});

test('例外名單：必須有原因；5x5 與 none 都生效', () => {
  assert.throws(() => {
    const f = path.join(tmpProject(), 'ex.json');
    fs.writeFileSync(f, JSON.stringify({ entries: [{ path: 'x.png' }] }));
    presets.loadExceptions(f);
  }, /缺少原因/);
  const root = tmpProject();
  const face = addImage(root, 'face.png', png(6), 'aaaaaaaa-0000-4000-8000-000000000004');
  const raw = addImage(root, 'raw.png', png(6), 'aaaaaaaa-0000-4000-8000-000000000005', { compressSettings: { useCompressTexture: true, presetId: 'astc6x6-alpha' } });
  const exceptions = { entries: [
    { path: 'assets/resources/face.png', preset: 'astc5x5', reason: '臉部細節實機看糊' },
    { path: 'assets/resources/raw.png', preset: 'none', reason: '要讀像素' },
  ] };
  presets.applyPresets(root, { write: true, exceptions });
  assert.strictEqual(readMeta(face).userData.compressSettings.presetId, 'astc5x5-alpha');
  assert.deepStrictEqual(readMeta(raw).userData.compressSettings, { useCompressTexture: false });
});

function astcFile(block) {
  const b = Buffer.alloc(32);
  b.writeUInt32LE(0x5ca1ab13, 0); b[4] = block; b[5] = block; b[6] = 1;
  return b;
}
function buildWith(root, entries) {
  const dir = path.join(root, 'build', 'web-mobile');
  for (const [uuid, files] of entries) {
    const d = path.join(dir, 'assets', 'resources', 'native', uuid.slice(0, 2));
    fs.mkdirSync(d, { recursive: true });
    for (const [ext, buf] of Object.entries(files)) fs.writeFileSync(path.join(d, uuid + ext), buf);
  }
  return dir;
}

test('打包守衛：缺 .astc 又不在例外名單就失敗並列出原圖；有例外就放行', () => {
  const root = tmpProject();
  const u1 = 'bbbbbbbb-0000-4000-8000-000000000001';
  const u2 = 'bbbbbbbb-0000-4000-8000-000000000002';
  const u3 = 'bbbbbbbb-0000-4000-8000-000000000003';
  addImage(root, 'ok.png', png(6), u1, { compressSettings: { useCompressTexture: true, presetId: 'astc6x6-alpha' } });
  addImage(root, 'missing.png', png(6), u2);
  addImage(root, 'waived.png', png(6), u3);
  const dir = buildWith(root, [[u1, { '.astc': astcFile(6), '.webp': Buffer.from('w') }], [u2, { '.png': Buffer.from('p') }], [u3, { '.png': Buffer.from('p') }]]);
  const exceptions = { entries: [{ path: 'assets/resources/waived.png', preset: 'none', reason: '先不壓' }] };
  const r = guard.checkAstcBuild(dir, { root, exceptions });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.problems, ['沒有 .astc：assets/resources/missing.png']);
  assert.strictEqual(r.stats.astc, 1);
  assert.strictEqual(r.stats.excepted, 1);
});

test('打包守衛：區塊大小不符、成品超過上限、無對應原圖都要失敗', () => {
  const root = tmpProject();
  const u1 = 'cccccccc-0000-4000-8000-000000000001';
  addImage(root, 'a.png', png(6), u1, { compressSettings: { useCompressTexture: true, presetId: 'astc6x6-alpha' } });
  const dir = buildWith(root, [[u1, { '.astc': astcFile(5) }], ['dddddddd-0000-4000-8000-000000000009', { '.png': Buffer.from('x') }]]);
  const r = guard.checkAstcBuild(dir, { root, exceptions: { entries: [] } });
  assert.strictEqual(r.ok, false);
  assert.ok(r.problems.some((p) => p.includes('區塊大小 5x5，預設要 6x6')));
  assert.ok(r.problems.some((p) => p.includes('成品內無對應原圖')));
  const big = guard.checkAstcBuild(dir, { root, exceptions: { entries: [{ uuid: 'dddddddd-0000-4000-8000-000000000009', reason: '圖集輸出' }] }, maxMb: 0.00001 });
  assert.ok(big.problems.some((p) => p.includes('超過上限')));
});

test('打包守衛：internal bundle 不檢查', () => {
  const root = tmpProject();
  const dir = path.join(root, 'build', 'web-mobile');
  const d = path.join(dir, 'assets', 'internal', 'native', 'ab');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'abababab-0000-4000-8000-000000000001.png'), 'x');
  assert.strictEqual(guard.checkAstcBuild(dir, { root, exceptions: { entries: [] } }).ok, true);
});

test('例外名單檔本身格式合法，且每筆都有原因', () => {
  const ex = presets.loadExceptions(path.join(__dirname, '..', 'tools_node', 'astc-exceptions.json'));
  assert.ok(ex.entries.length >= 0);
  for (const e of ex.entries) assert.ok(e.reason && e.reason.length >= 4);
});

const textureSub = (mipfilter) => ({ '6c48a': { importer: 'texture', userData: { mipfilter } } });
function setSubMetas(file, subMetas) {
  const meta = readMeta(file);
  meta.subMetas = subMetas;
  fs.writeFileSync(`${file}.meta`, JSON.stringify(meta, null, 2));
}
/** 只有檔頭的 .astc（6x6） */
function astcHeader(w, h) {
  const b = Buffer.alloc(16);
  b.writeUInt32LE(0x5ca1ab13, 0);
  b[4] = 6; b[5] = 6; b[6] = 1;
  b.writeUIntLE(w, 7, 3); b.writeUIntLE(h, 10, 3); b.writeUIntLE(1, 13, 3);
  return b;
}

test('壓縮圖的 mipfilter 改成 none；守衛擋下仍開 mipmap 的 2 次方 .astc', () => {
  const root = tmpProject();
  const img = addImage(root, 'face.png', png(6), 'face-uuid');
  setSubMetas(img, textureSub('linear'));
  const build = path.join(root, 'build');
  const native = path.join(build, 'assets', 'resources', 'native', 'fa');
  fs.mkdirSync(native, { recursive: true });
  fs.writeFileSync(path.join(native, 'face-uuid.astc'), astcHeader(256, 256));
  const run = () => guard.checkAstcBuild(build, { root });

  assert.match(run().problems.join('\n'), /mipmap/);
  presets.applyPresets(root, { write: true });
  assert.strictEqual(readMeta(img).subMetas['6c48a'].userData.mipfilter, 'none');
  assert.deepStrictEqual(run().problems, []);
});

test('守衛：副檔名與檔頭不符就擋', () => {
  const root = tmpProject();
  addImage(root, 'fake.png', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]), 'fake-uuid');
  addImage(root, 'real.png', png(6), 'real-uuid');
  const r = guard.checkAstcBuild(path.join(root, 'build'), { root });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.problems.length, 1);
  assert.match(r.problems[0], /fake\.png/);
});
