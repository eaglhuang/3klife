#!/usr/bin/env node
/**
 * build-soldier-spine-sheets.js — 打包前把小兵 Spine 散圖併成兩張 2048×2048 共用圖集（PROG-2-10566）
 *
 * 目的：每個小兵骨架各用一張 512 貼圖，同屏兵種不同就無法合批。這支腳本在打包前產出共用圖集，
 * 執行期（SpineSharedAtlas.ts）只載入 spine-shared/soldiers/<name>，不在執行期併圖。
 *
 * 分頁規則（依 soldier-troop-usage.js 統計：infantry 10 關、bow 6、shield 5、engineer 3；spear 1、cavalry 2）：
 *   - 第一張（soldiers_sheet_1.png）放同場最常見的基礎兵種（PRIMARY，紅藍兩色）；
 *   - 第二張（soldiers_sheet_2.png）放其餘單頁非騎乘小兵。
 *   - 騎兵／馬（cavalry、mount）不處理，與執行期 EXCLUDED 一致。
 * 圖塊：每個 region 外擴 PAD 像素（來源邊緣或透明），圖塊之外留 GAP 像素；內容之間至少 2 * PAD + GAP = 4 px 透明。
 *
 * 輸入  <src>/soldiers/<name>/<name>.{json,atlas,png}（唯讀）；--src 可直接給 soldiers 資料夾。
 * 輸出  <out>/ 內含 soldiers_sheet_1.png、soldiers_sheet_2.png、每個骨架的 <name>.json（原檔位元組複製）、
 *       <name>.atlas（頁名改指向共用圖集、bounds 平移）、manifest.json（來源 sha256、圖集 sha256）。
 * 預設 --src assets/resources/spine、--out assets/resources/spine-shared/soldiers（已在 .gitignore，私有美術不進公開庫）。
 *
 * 用法：
 *   node tools_node/build-soldier-spine-sheets.js [--src <來源>] [--out <目的>]
 *   node tools_node/build-soldier-spine-sheets.js --check [--src <來源>] [--out <目的>]
 * 退出碼：0 成功／檢查通過；1 併圖失敗（裝箱放不下、格式不支援、缺圖）；2 參數錯誤；3 --check 發現缺圖或過期。
 * 打包流程請在打包前呼叫 --check，非零即中止，不可退回散圖。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');
const { parseAtlas, buildAtlasText } = require('./pack-soldier-shared-atlas.js');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_SRC = path.join(ROOT, 'assets', 'resources', 'spine');
const DEFAULT_OUT = path.join(ROOT, 'assets', 'resources', 'spine-shared', 'soldiers');
/** 共用圖集邊長（像素）；16 格 512 兵種剛好放得下，不超過手機貼圖保守上限。 */
const SIZE = 2048;
/** 每個 region 每側外擴的像素（雙線性取樣不滲色）。 */
const PAD = 1;
/** 圖塊之外的額外留白（右、下）；內容間距 = 2 * PAD + GAP，需 ≥ 2。 */
const GAP = 2;
/** 第一張圖集放的基礎兵種（紅藍兩色）。依 TroopType 的兵種名，見 artOf()。 */
const PRIMARY = ['infantry', 'bow', 'shield', 'engineer']; // 第一張：遭遇表敵方出現關數最多的四兵種（紅藍兩色），見 tools_node/soldier-troop-usage.js 統計
const EXCLUDED = /cavalry|mount/;
const SHEET_FILES = ['soldiers_sheet_1.png', 'soldiers_sheet_2.png'];
const MANIFEST = 'manifest.json';

class BuildError extends Error {}

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function hashFile(p) { return sha256(fs.readFileSync(p)); }

/** 純函式：soldier_<art>_<red|blue> → <art>。 */
function artOf(name) { return name.replace(/^soldier_/, '').replace(/_(red|blue)$/, ''); }

/** 純函式：依 PRIMARY 分兩組，回傳 [第一張, 第二張]。 */
function splitGroups(skeletons, primary = PRIMARY) {
  const first = [], second = [];
  for (const sk of skeletons) (primary.includes(artOf(sk.name)) ? first : second).push(sk);
  return [first, second];
}

/**
 * 純函式：貨架式裝箱。slots = [{w,h}]，回傳每格左上角位置；放不下回傳 null。
 * 每格實際佔用 w×h（呼叫端已把 PAD、GAP 算進去）。
 */
function packSlots(slots, size = SIZE) {
  const order = slots.map((s, idx) => ({ ...s, idx })).sort((a, b) => b.h - a.h || b.w - a.w || a.idx - b.idx);
  const pos = new Array(slots.length);
  let x = 0, y = 0, rowH = 0;
  for (const s of order) {
    if (s.w > size || s.h > size) return null;
    if (x + s.w > size) { y += rowH; x = 0; rowH = 0; }
    if (y + s.h > size) return null;
    pos[s.idx] = { x, y };
    x += s.w; rowH = Math.max(rowH, s.h);
  }
  return pos;
}

/** 讀取來源：單頁非騎乘小兵全部收集；任何缺檔、格式不支援都累積後一次報錯。 */
function collect(spineRoot) {
  const dir = fs.existsSync(path.join(spineRoot, 'soldiers')) ? path.join(spineRoot, 'soldiers') : spineRoot;
  if (!fs.existsSync(dir)) throw new BuildError(`找不到來源資料夾：${dir}`);
  const list = [], errors = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const d = path.join(dir, name);
    if (!fs.statSync(d).isDirectory() || EXCLUDED.test(name)) continue;
    const jsonPath = path.join(d, `${name}.json`), atlasPath = path.join(d, `${name}.atlas`);
    const missing = [jsonPath, atlasPath].filter(p => !fs.existsSync(p)).map(p => path.basename(p));
    if (missing.length) { errors.push(`${name}：缺 ${missing.join(', ')}`); continue; }
    const parsed = parseAtlas(fs.readFileSync(atlasPath, 'utf8'));
    if (parsed.error) { errors.push(`${name}：atlas 格式不支援（${parsed.error}）`); continue; }
    const pngPath = path.join(d, parsed.page);
    if (!fs.existsSync(pngPath)) { errors.push(`${name}：缺頁圖 ${parsed.page}`); continue; }
    const sourceHashes = { json: hashFile(jsonPath), atlas: hashFile(atlasPath), png: hashFile(pngPath) };
    let png;
    try { png = PNG.sync.read(fs.readFileSync(pngPath)); } catch (e) { errors.push(`${name}：頁圖讀不了（${e.message}）`); continue; }
    const outside = parsed.regions.find(r => r.bounds.x + r.bounds.w > png.width || r.bounds.y + r.bounds.h > png.height);
    if (outside) { errors.push(`${name}：region ${outside.name} 超出頁圖範圍`); continue; }
    list.push({ name, parsed, pngPath, jsonPath, atlasPath, sourceHashes, png });
  }
  if (errors.length) throw new BuildError(`來源有問題，未併圖：\n  ${errors.join('\n  ')}`);
  if (!list.length) throw new BuildError(`來源沒有可併的小兵骨架：${dir}`);
  return { dir, list };
}

/** 把一組骨架裝進一張 SIZE×SIZE 圖集；回傳圖集 PNG 與每個骨架各 region 的新左上角。 */
function renderSheet(group) {
  const slots = [];
  group.forEach(sk => sk.parsed.regions.forEach((r, ri) => slots.push({ sk, ri, w: r.bounds.w + 2 * PAD + GAP, h: r.bounds.h + 2 * PAD + GAP })));
  const pos = packSlots(slots);
  if (!pos) throw new BuildError(`裝箱失敗：這一組放不進 ${SIZE}x${SIZE}（${group.map(s => s.name).join(', ')}）`);
  const sheet = new PNG({ width: SIZE, height: SIZE }); // 預設全透明
  slots.forEach((slot, i) => {
    const { sk, ri } = slot;
    const b = sk.parsed.regions[ri].bounds;
    const p = pos[i];
    for (let row = 0; row < b.h + 2 * PAD; row += 1) {
      const sy = b.y - PAD + row, dy = p.y + row;
      if (sy < 0 || sy >= sk.png.height) continue;
      for (let col = 0; col < b.w + 2 * PAD; col += 1) {
        const sx = b.x - PAD + col, dx = p.x + col;
        if (sx < 0 || sx >= sk.png.width) continue;
        const so = (sy * sk.png.width + sx) * 4, d = (dy * SIZE + dx) * 4;
        sheet.data[d] = sk.png.data[so]; sheet.data[d + 1] = sk.png.data[so + 1];
        sheet.data[d + 2] = sk.png.data[so + 2]; sheet.data[d + 3] = sk.png.data[so + 3];
      }
    }
    if (!sk.origins) sk.origins = [];
    sk.origins[ri] = { x: p.x + PAD, y: p.y + PAD };
  });
  return { png: PNG.sync.write(sheet, { colorType: 6 }), group };
}

function build(src, out) {
  const { list } = collect(src);
  const groups = splitGroups(list).map(g => (g.length ? g : null));
  if (!groups[0] || !groups[1]) throw new BuildError('分頁後有一張是空的（檢查 PRIMARY 與來源兵種）');
  fs.mkdirSync(out, { recursive: true });
  const manifest = { generator: 'build-soldier-spine-sheets.js', size: SIZE, pad: PAD, gap: GAP, primary: PRIMARY, sheets: [], skeletons: [] };
  groups.forEach((group, i) => {
    const rendered = renderSheet(group);
    const file = SHEET_FILES[i];
    fs.writeFileSync(path.join(out, file), rendered.png);
    manifest.sheets.push({ file, sha256: sha256(rendered.png), skeletons: group.map(s => s.name) });
    for (const sk of group) {
      fs.copyFileSync(sk.jsonPath, path.join(out, `${sk.name}.json`));
      fs.writeFileSync(path.join(out, `${sk.name}.atlas`), buildAtlasText(sk.parsed, file, SIZE, SIZE, sk.origins));
      const outFiles = { json: hashFile(path.join(out, `${sk.name}.json`)), atlas: hashFile(path.join(out, `${sk.name}.atlas`)) };
      manifest.skeletons.push({ name: sk.name, sheet: file, regions: sk.parsed.regions.length, source: sk.sourceHashes, output: outFiles });
    }
  });
  fs.writeFileSync(path.join(out, MANIFEST), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

/** --check：來源與產物逐一比對 sha256；缺圖、缺檔、過期都列出來，有任一項就回傳問題清單。 */
function check(src, out) {
  const problems = [];
  const manifestPath = path.join(out, MANIFEST);
  if (!fs.existsSync(manifestPath)) return [`缺 ${manifestPath}（尚未併圖）`];
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.size !== SIZE || JSON.stringify(manifest.primary) !== JSON.stringify(PRIMARY)) problems.push('manifest 的規格與腳本不同（過期，請重跑併圖）');
  for (const sh of manifest.sheets) {
    const p = path.join(out, sh.file);
    if (!fs.existsSync(p)) problems.push(`缺圖集 ${sh.file}`);
    else if (hashFile(p) !== sh.sha256) problems.push(`圖集被改動 ${sh.file}`);
  }
  const { list } = collect(src); // 來源缺檔會直接拋錯
  const bySource = new Map(manifest.skeletons.map(s => [s.name, s]));
  for (const sk of list) {
    const m = bySource.get(sk.name);
    if (!m) { problems.push(`${sk.name}：來源新增，未併圖`); continue; }
    if (JSON.stringify(m.source) !== JSON.stringify(sk.sourceHashes)) problems.push(`${sk.name}：來源已變更，併圖過期`);
  }
  for (const m of manifest.skeletons) {
    if (!list.some(s => s.name === m.name)) { problems.push(`${m.name}：來源已移除，併圖過期`); continue; }
    for (const ext of ['json', 'atlas']) {
      const p = path.join(out, `${m.name}.${ext}`);
      if (!fs.existsSync(p)) problems.push(`缺 ${m.name}.${ext}`);
      else if (hashFile(p) !== m.output[ext]) problems.push(`${m.name}.${ext} 被改動，請重跑併圖`);
    }
  }
  return problems;
}

function main(argv) {
  const arg = (name, def) => { const i = argv.indexOf(name); if (i < 0) return def; const v = argv[i + 1]; return v && !v.startsWith('--') ? v : undefined; };
  const srcArg = arg('--src', DEFAULT_SRC), outArg = arg('--out', DEFAULT_OUT);
  if (!srcArg || !outArg) { console.error('--src／--out 需要路徑'); return 2; }
  const src = path.resolve(srcArg), out = path.resolve(outArg);
  try {
    if (argv.includes('--check')) {
      const problems = check(src, out);
      if (problems.length) { console.error('[soldier-sheets] 檢查失敗（不可退回散圖，請重跑併圖或補素材）：\n  ' + problems.join('\n  ')); return 3; }
      console.log('[soldier-sheets] 檢查通過：' + out);
      return 0;
    }
    const m = build(src, out);
    console.log(JSON.stringify({ out, sheets: m.sheets.map(s => ({ file: s.file, size: `${SIZE}x${SIZE}`, skeletons: s.skeletons.length })), skeletons: m.skeletons.length }, null, 1));
    return 0;
  } catch (e) {
    if (e instanceof BuildError) { console.error('[soldier-sheets] ' + e.message); return 1; }
    throw e;
  }
}

module.exports = { artOf, splitGroups, packSlots, PRIMARY, PAD, GAP, SIZE };
if (require.main === module) process.exit(main(process.argv.slice(2)));
