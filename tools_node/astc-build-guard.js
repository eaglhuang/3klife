#!/usr/bin/env node
/**
 * astc-build-guard.js — web-mobile 打包後檢查：成品裡每張圖都要有 .astc，除非在例外名單。
 *
 * 規則：
 * 1. 成品 assets/<bundle>/native 底下每個圖片 uuid 都要有 .astc；
 *    沒有又不在 tools_node/astc-exceptions.json（path／prefix／uuid）→ 失敗，並列出原圖路徑或 uuid。
 * 2. .astc 檔頭的區塊大小要和 .meta 的預設一致（astc5x5-… 就要 5x5）。
 * 3. 2 次方尺寸的 .astc，原圖貼圖的 mipfilter 必須是 none（沒有 mip 層，取到空層會整片洋紅）。
 * 4. assets 裡的圖，副檔名要和檔頭一致（JPEG 內容掛 .png 會讓壓縮工具失敗）。
 * 5. 成品總大小 > 900MB 失敗、> 800MB 警告（GitHub Pages 上限約 1GB）。
 * 內建 bundle（internal）的圖是引擎預設貼圖，不檢查。
 *
 * 用法：node tools_node/astc-build-guard.js --dir build/web-mobile [--root .] [--exceptions <json>] [--max-mb 900] [--warn-mb 800]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { loadExceptions, findException } = require('./astc-presets.js');

const IMAGE_FILE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.astc', '.pvr', '.pkm']);
const SKIP_BUNDLES = new Set(['internal']);
const ASTC_MAGIC = 0x5ca1ab13;

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.git' || e.name === 'build' || e.name === 'library' || e.name === 'temp') continue;
      yield* walk(p);
    } else yield p;
  }
}

/** 檔頭判斷實際格式；認不得回 null。 */
function sniffImage(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(12);
    const n = fs.readSync(fd, b, 0, 12, 0);
    if (n >= 8 && b.readUInt32BE(0) === 0x89504e47) return 'png';
    if (n >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    if (n >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

/** assets 底下副檔名與檔頭不符的圖：[{ path, ext, actual }] */
function findExtMismatches(root) {
  const out = [];
  const assets = path.join(root, 'assets');
  if (!fs.existsSync(assets)) return out;
  for (const file of walk(assets)) {
    const ext = path.extname(file).toLowerCase().slice(1);
    if (!['png', 'jpg', 'jpeg', 'webp'].includes(ext)) continue;
    const actual = sniffImage(file);
    if (actual !== (ext === 'jpeg' ? 'jpg' : ext)) out.push({ path: path.relative(root, file).split(path.sep).join('/'), ext, actual });
  }
  return out;
}

/** 掃專案 assets：圖片 uuid → { path, block(預設區塊字串或 null), mip(貼圖是否開 mipmap) } */
function indexSourceImages(root) {
  const map = new Map();
  const assets = path.join(root, 'assets');
  if (!fs.existsSync(assets)) return map;
  for (const file of walk(assets)) {
    if (!file.endsWith('.meta')) continue;
    const src = file.slice(0, -5);
    const ext = path.extname(src).toLowerCase();
    if (!['.png', '.jpg', '.jpeg'].includes(ext)) continue;
    let meta;
    try { meta = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
    if (!meta.uuid) continue;
    const cs = (meta.userData && meta.userData.compressSettings) || {};
    const m = /^astc(\d+x\d+)-/.exec(cs.presetId || '');
    const mip = Object.values(meta.subMetas || {}).some((x) => x && x.importer === 'texture' && !!(x.userData && x.userData.mipfilter && x.userData.mipfilter !== 'none'));
    map.set(meta.uuid, { path: path.relative(root, src).split(path.sep).join('/'), block: m ? m[1] : null, mip });
  }
  return map;
}

function astcBlockOf(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(16);
    const n = fs.readSync(fd, b, 0, 16, 0);
    if (n < 16 || b.readUInt32LE(0) !== ASTC_MAGIC) return null;
    return `${b[4]}x${b[5]}`;
  } finally {
    fs.closeSync(fd);
  }
}

/** .astc 檔頭的寬高是否都是 2 次方（引擎只對這種尺寸開 mip 層） */
function astcIsPowerOfTwo(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(16);
    if (fs.readSync(fd, b, 0, 16, 0) < 16) return false;
    return [b.readUIntLE(7, 3), b.readUIntLE(10, 3)].every((n) => n > 0 && (n & (n - 1)) === 0);
  } finally {
    fs.closeSync(fd);
  }
}

/** 掃成品：bundle → uuid → { exts:Set, files:{ext:file} } */
function collectBuildImages(buildDir) {
  const out = [];
  const assetsDir = path.join(buildDir, 'assets');
  if (!fs.existsSync(assetsDir)) return out;
  for (const b of fs.readdirSync(assetsDir, { withFileTypes: true })) {
    if (!b.isDirectory() || SKIP_BUNDLES.has(b.name)) continue;
    const nativeDir = path.join(assetsDir, b.name, 'native');
    if (!fs.existsSync(nativeDir)) continue;
    const groups = new Map();
    for (const file of walk(nativeDir)) {
      const ext = path.extname(file).toLowerCase();
      if (!IMAGE_FILE_EXT.has(ext)) continue;
      // 檔名可能是 <uuid>.<md5>.<ext>；uuid 取第一段
      const uuid = path.basename(file).split('.')[0];
      if (!groups.has(uuid)) groups.set(uuid, { bundle: b.name, uuid, files: {} });
      groups.get(uuid).files[ext] = file;
    }
    out.push(...groups.values());
  }
  return out;
}

function dirSizeBytes(dir) {
  let n = 0;
  for (const f of walk(dir)) n += fs.statSync(f).size;
  return n;
}

function checkAstcBuild(buildDir, opts = {}) {
  const root = opts.root || process.cwd();
  const exceptions = opts.exceptions || { entries: [] };
  const maxMb = opts.maxMb ?? 900;
  const warnMb = opts.warnMb ?? 800;
  const problems = [];
  const warnings = [];
  const sources = indexSourceImages(root);
  const groups = collectBuildImages(buildDir);
  let astc = 0;
  let excepted = 0;

  for (const m of findExtMismatches(root)) problems.push(`副檔名 .${m.ext} 與檔頭（${m.actual || '認不得'}）不符：${m.path}`);

  for (const g of groups) {
    const src = sources.get(g.uuid);
    const ex = src ? findException(exceptions, src.path) : exceptions.entries.find((e) => e.uuid === g.uuid) || null;
    const exempt = !!ex && (!ex.preset || ex.preset === 'none');
    const label = src ? src.path : `（成品內無對應原圖）${g.bundle}/${g.uuid}`;
    if (!g.files['.astc']) {
      if (exempt) { excepted++; continue; }
      problems.push(`沒有 .astc：${label}`);
      continue;
    }
    astc++;
    const want = (src && src.block) || (ex && ex.preset ? ex.preset.replace('astc', '') : null);
    const got = astcBlockOf(g.files['.astc']);
    if (!got) problems.push(`.astc 檔頭不合法：${label}`);
    else if (want && got !== want) problems.push(`.astc 區塊大小 ${got}，預設要 ${want}：${label}`);
    if (got && src && src.mip && astcIsPowerOfTwo(g.files['.astc'])) problems.push(`2 次方 .astc 開了 mipmap（會整片洋紅），mipfilter 要設 none：${label}`);
  }

  const mb = fs.existsSync(buildDir) ? dirSizeBytes(buildDir) / 1048576 : 0;
  if (mb > maxMb) problems.push(`成品 ${mb.toFixed(0)}MB，超過上限 ${maxMb}MB`);
  else if (mb > warnMb) warnings.push(`成品 ${mb.toFixed(0)}MB，超過 ${warnMb}MB 警戒線（上限 ${maxMb}MB）`);
  return { ok: problems.length === 0, problems, warnings, stats: { images: groups.length, astc, excepted, mb: Math.round(mb) } };
}

function main() {
  const argv = process.argv.slice(2);
  const arg = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const dir = path.resolve(arg('--dir', 'build/web-mobile'));
  const root = path.resolve(arg('--root', path.resolve(__dirname, '..')));
  const exceptions = loadExceptions(path.resolve(arg('--exceptions', path.join(__dirname, 'astc-exceptions.json'))));
  const r = checkAstcBuild(dir, { root, exceptions, maxMb: Number(arg('--max-mb', 900)), warnMb: Number(arg('--warn-mb', 800)) });
  console.log(`[astc-build-guard] 圖 ${r.stats.images} 組，.astc ${r.stats.astc}，例外 ${r.stats.excepted}，成品 ${r.stats.mb}MB`);
  r.warnings.forEach((w) => console.warn(`[警告] ${w}`));
  if (!r.ok) {
    const shown = r.problems.slice(0, 200);
    console.error(`[astc-build-guard] 失敗（${r.problems.length} 項）：\n- ${shown.join('\n- ')}${r.problems.length > shown.length ? `\n- …另 ${r.problems.length - shown.length} 項` : ''}`);
    return 1;
  }
  console.log('[astc-build-guard] 通過');
  return 0;
}

if (require.main === module) {
  try { process.exit(main()); } catch (e) { console.error(`[astc-build-guard] 失敗：${e.message}`); process.exit(1); }
}
module.exports = { checkAstcBuild, findExtMismatches, indexSourceImages, collectBuildImages, astcBlockOf };
