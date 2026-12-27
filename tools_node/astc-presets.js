#!/usr/bin/env node
/**
 * astc-presets.js — 替專案所有圖片批次寫入「ASTC 壓縮預設」（web-mobile 打包用）。
 *
 * 做的事（可重跑、冪等）：
 * 1. 掃 <root>/assets 下全部 .png／.jpg／.jpeg，以及 .pac（自動圖集）；
 * 2. 每張圖在 .meta 的 userData.compressSettings 寫 { useCompressTexture: true, presetId }；
 *    預設 ASTC 6x6；不透明圖後備 jpg 85，帶透明度的圖後備 webp 80；
 * 3. 帶透明度的圖順手開 fixAlphaTransparencyArtifacts（壓縮前補透明像素的顏色，避免黑邊白邊）；
 *    壓縮圖的貼圖 mipfilter 一律設 none：.astc 只有第 0 層，2 次方尺寸開 mipmap 會取到空層、畫面整片洋紅；
 * 4. 例外名單 tools_node/astc-exceptions.json：每筆必須寫原因；可改成 5x5／4x4 或 none（不壓縮）；
 * 5. 把預設內容合併進 <root>/settings/v2/packages/builder.json 的 textureCompressConfig.userPreset，genMipmaps 固定 false。
 *
 * 只有 web-mobile 打包會輸出 .astc；web-desktop 平台沒有壓縮紋理支援，寫了也不影響（維持原 png）。
 * 沒有 .meta 的圖（例如還沒匯入）會列在「缺 meta」，匯入後再跑一次。
 *
 * 用法：
 *   node tools_node/astc-presets.js --check            只檢查，需要改就 exit 1
 *   node tools_node/astc-presets.js --write            寫入（預設只列出）
 *   選項：--root <專案根> --exceptions <json> --report <tsv>
 */
'use strict';

const fs = require('fs');
const path = require('path');

/** ASTC 區塊大小 → 預設 id 前綴 */
const BLOCKS = ['4x4', '5x5', '6x6'];
const DEFAULT_BLOCK = '6x6';
const JPG_QUALITY = 85;
const WEBP_QUALITY = 80;
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg']);

function presetIdOf(block, alpha) {
  return `astc${block}-${alpha ? 'alpha' : 'opaque'}`;
}

/** 全部預設（寫進 builder.json）。platform 'web' 同時涵蓋 web-mobile。 */
function buildPresets() {
  const out = {};
  for (const block of BLOCKS) {
    for (const alpha of [false, true]) {
      const id = presetIdOf(block, alpha);
      const fallback = alpha ? { webp: { quality: WEBP_QUALITY } } : { jpg: { quality: JPG_QUALITY } };
      out[id] = {
        name: id,
        options: { web: { [`astc_${block.replace('x', 'x')}`]: { quality: 'medium' }, ...fallback } },
      };
    }
  }
  return out;
}

/** PNG 檔頭判斷有沒有透明度：color type 4／6，或調色盤帶 tRNS。 */
function pngHasAlpha(buf) {
  if (buf.length < 26 || buf.readUInt32BE(0) !== 0x89504e47) return false;
  const colorType = buf[25];
  if (colorType === 4 || colorType === 6) return true;
  if (colorType !== 3 && colorType !== 0 && colorType !== 2) return false;
  let pos = 8;
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    if (type === 'tRNS') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    pos += 12 + len;
  }
  return false;
}

function imageHasAlpha(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext !== '.png') return false;
  const fd = fs.openSync(file, 'r');
  try {
    // tRNS 一定在 IDAT 之前；前 64KB 夠用
    const buf = Buffer.alloc(65536);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return pngHasAlpha(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
}

function loadExceptions(file) {
  if (!file || !fs.existsSync(file)) return { entries: [] };
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const entries = Array.isArray(raw.entries) ? raw.entries : [];
  const problems = [];
  entries.forEach((e, i) => {
    if (!e || (!e.path && !e.prefix && !e.uuid)) problems.push(`entries[${i}] 要有 path、prefix 或 uuid`);
    if (!e || typeof e.reason !== 'string' || e.reason.trim().length < 4) problems.push(`entries[${i}] 缺少原因（reason）`);
    if (e && e.preset && !['none', ...BLOCKS.map((b) => `astc${b}`)].includes(e.preset)) problems.push(`entries[${i}] preset 不認得：${e.preset}`);
  });
  if (problems.length) throw new Error(`例外名單格式錯誤：\n- ${problems.join('\n- ')}`);
  return { entries };
}

/** 回傳這張圖的例外（沒有就 null）。path 用 / 分隔、相對專案根。 */
function findException(exceptions, relPath) {
  for (const e of exceptions.entries) {
    if (e.path && e.path === relPath) return e;
    if (e.prefix && relPath.startsWith(e.prefix)) return e;
  }
  return null;
}

/** 這張圖應有的 compressSettings；回傳 { settings|null, preset, reason } */
function desiredSettings(relPath, alpha, exceptions) {
  const ex = findException(exceptions, relPath);
  if (ex && ex.preset === 'none') return { settings: null, preset: 'none', reason: ex.reason };
  const block = ex && ex.preset ? ex.preset.replace('astc', '') : DEFAULT_BLOCK;
  const id = presetIdOf(block, alpha);
  return { settings: { useCompressTexture: true, presetId: id }, preset: id, reason: ex ? ex.reason : '' };
}

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      yield* walk(p);
    } else {
      yield p;
    }
  }
}

function readMeta(file) {
  const text = fs.readFileSync(file, 'utf8');
  return { text, json: JSON.parse(text), eol: text.includes('\r\n') ? '\r\n' : '\n', finalNewline: /\n$/.test(text) };
}

function serializeMeta(json, eol, finalNewline) {
  let out = JSON.stringify(json, null, 2);
  if (eol === '\r\n') out = out.replace(/\n/g, '\r\n');
  return finalNewline ? out + eol : out;
}

function sameSettings(a, b) {
  return JSON.stringify(a || null) === JSON.stringify(b || null);
}

/** 貼圖子資源的 mipfilter 改成 none（壓縮紋理沒有 mip 層，引擎也無法替它產生）；回傳是否有改。 */
function disableMipmaps(metaJson) {
  let changed = false;
  for (const sub of Object.values(metaJson.subMetas || {})) {
    const ud = sub && sub.importer === 'texture' ? sub.userData : null;
    if (ud && ud.mipfilter && ud.mipfilter !== 'none') { ud.mipfilter = 'none'; changed = true; }
  }
  return changed;
}

/**
 * 掃描並（選擇性）寫入。回傳統計與清單。
 * @returns {{total:number, changed:string[], missingMeta:string[], rows:object[], builder:{changed:boolean}}}
 */
function applyPresets(root, opts = {}) {
  const write = !!opts.write;
  const exceptions = opts.exceptions || { entries: [] };
  const assetsDir = path.join(root, 'assets');
  const result = { total: 0, changed: [], missingMeta: [], rows: [], builder: { changed: false } };
  if (!fs.existsSync(assetsDir)) return result;

  for (const file of walk(assetsDir)) {
    const ext = path.extname(file).toLowerCase();
    const isPac = ext === '.pac';
    if (!IMAGE_EXT.has(ext) && !isPac) continue;
    const rel = path.relative(root, file).split(path.sep).join('/');
    const metaFile = `${file}.meta`;
    const alpha = isPac ? true : imageHasAlpha(file);
    result.total++;
    if (!fs.existsSync(metaFile)) { result.missingMeta.push(rel); continue; }

    const want = desiredSettings(rel, alpha, exceptions);
    const meta = readMeta(metaFile);
    const ud = (meta.json.userData = meta.json.userData || {});
    let dirty = false;

    if (want.settings) {
      if (!sameSettings(ud.compressSettings, want.settings)) { ud.compressSettings = want.settings; dirty = true; }
      // 透明圖壓縮前先補透明像素的顏色，避免邊緣黑邊白邊（只對透明圖；不透明圖沒有透明像素）
      if (alpha && !isPac && ud.fixAlphaTransparencyArtifacts !== true) { ud.fixAlphaTransparencyArtifacts = true; dirty = true; }
      if (!isPac && disableMipmaps(meta.json)) dirty = true;
    } else if (ud.compressSettings && ud.compressSettings.presetId) {
      ud.compressSettings = { useCompressTexture: false };
      dirty = true;
    }
    result.rows.push({ path: rel, alpha, preset: want.preset, reason: want.reason });
    if (dirty) {
      result.changed.push(rel);
      if (write) fs.writeFileSync(metaFile, serializeMeta(meta.json, meta.eol, meta.finalNewline));
    }
  }

  result.builder = applyBuilderConfig(root, write);
  return result;
}

/** 把預設合併進 settings/v2/packages/builder.json；回傳是否有變動。 */
function applyBuilderConfig(root, write) {
  const file = path.join(root, 'settings', 'v2', 'packages', 'builder.json');
  const json = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { __version__: '1.3.9' };
  const before = JSON.stringify(json);
  const cfg = (json.textureCompressConfig = json.textureCompressConfig || {});
  cfg.userPreset = Object.assign({}, cfg.userPreset, buildPresets());
  cfg.genMipmaps = false;
  const changed = JSON.stringify(json) !== before;
  if (changed && write) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
  }
  return { changed, file };
}

function parseArgs(argv) {
  const o = { write: false, check: false, root: path.resolve(__dirname, '..') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => { if (argv[i + 1] === undefined) throw new Error(`${a} 缺少值`); return argv[++i]; };
    if (a === '--write') o.write = true;
    else if (a === '--check') o.check = true;
    else if (a === '--root') o.root = path.resolve(next());
    else if (a === '--exceptions') o.exceptions = path.resolve(next());
    else if (a === '--report') o.report = path.resolve(next());
    else throw new Error(`不認識的參數：${a}`);
  }
  if (!o.exceptions) o.exceptions = path.join(__dirname, 'astc-exceptions.json');
  return o;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const exceptions = loadExceptions(o.exceptions);
  const r = applyPresets(o.root, { write: o.write, exceptions });
  if (o.report) {
    const lines = ['path\talpha\tpreset\treason', ...r.rows.map((x) => `${x.path}\t${x.alpha ? 'Y' : 'N'}\t${x.preset}\t${x.reason}`)];
    fs.writeFileSync(o.report, `${lines.join('\n')}\n`);
  }
  console.log(`[astc-presets] 圖 ${r.total} 張，需更新 .meta ${r.changed.length} 張，builder.json ${r.builder.changed ? '需更新' : '已是最新'}，缺 meta ${r.missingMeta.length} 張，例外 ${exceptions.entries.length} 筆。`);
  if (r.missingMeta.length) console.log(`缺 meta（匯入後再跑一次）：\n  ${r.missingMeta.slice(0, 20).join('\n  ')}${r.missingMeta.length > 20 ? '\n  …' : ''}`);
  if (o.write) { console.log('[astc-presets] 已寫入。'); return 0; }
  const need = r.changed.length > 0 || r.builder.changed;
  if (need) console.log(o.check ? '[astc-presets] 檢查失敗：有圖還沒設好，請執行 --write。' : '[astc-presets] 乾跑：加 --write 才會寫入。');
  return o.check && need ? 1 : 0;
}

if (require.main === module) {
  try { process.exit(main()); } catch (e) { console.error(`[astc-presets] 失敗：${e.message}`); process.exit(1); }
}
module.exports = { buildPresets, presetIdOf, pngHasAlpha, imageHasAlpha, loadExceptions, findException, desiredSettings, applyPresets, applyBuilderConfig, BLOCKS };
