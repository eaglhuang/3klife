#!/usr/bin/env node
/**
 * pack-soldier-shared-atlas.js — 戰場小兵 Spine 圖集離線合併（PROG-2-10566）
 *
 * 背景：每個兵種（藍／紅各一）自帶一張 512x512 圖集，同屏用到的圖集不同就無法合批，draw call 隨排序交錯而增加。
 * 這些 512 頁只用了約 40～60% 面積（其餘是空白），所以把所有「單頁、非騎乘」小兵的 region 重新緊密排進一張共用圖集：
 *   - 同屏所有小兵只剩一張貼圖，Spine 批次可跨兵種合併；
 *   - 總像素反而比原本 N 張 512 頁少（見輸出的統計），不增加記憶體。
 * 做法（可重現、不覆蓋原檔）：
 *   輸入  <spine 根>/soldiers/<name>/<name>.{json,atlas,png}（原檔唯讀）
 *   輸出  <out 根>/soldiers/soldiers_sheet.png ＋ 每個骨架一份 <name>.json（原骨架位元組複製）與 <name>.atlas（頁名指向共用圖集、bounds 改寫）。
 *   region 內容逐像素複製（外擴 PAD 像素邊緣，與原圖集的透明邊一致），骨架 JSON、slot 順序、動畫全部不動。
 * 騎兵／馬（多頁、mount）屬騎兵骨架工作，不在處理範圍；多頁的武將也不處理。
 *
 * 用法：node tools_node/pack-soldier-shared-atlas.js [--spine <spine 根>] [--out <輸出根>] [--width 2048] [--pad 2] [--dry-run]
 * 預設 --spine assets/resources/spine、--out assets/resources/spine-shared（已加入 .gitignore，與原 Spine 美術同為私有資產）。
 * 輸出 manifest：<out>/soldiers/manifest.json（骨架清單、圖集尺寸、原總像素 vs 合併後像素）。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

/** 純函式：解析單頁 atlas 文字；回傳 { page, size:[w,h], header:[行], regions:[{name, attrs:[行], bounds:{x,y,w,h}}] }，不支援的格式回傳 { error }。 */
function parseAtlas(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l !== '');
  if (!lines.length) return { error: 'empty' };
  const page = lines[0];
  if (!/\.png$/i.test(page)) return { error: 'page-not-png' };
  const header = [];
  let i = 1;
  for (; i < lines.length && lines[i].includes(':'); i += 1) header.push(lines[i]);
  const size = /^size\s*:\s*(\d+)\s*,\s*(\d+)/.exec(header.find(l => /^size\s*:/.test(l)) || '');
  if (!size) return { error: 'no-size' };
  if (header.some(l => /^pma\s*:\s*true/i.test(l))) return { error: 'pma-true' };
  const regions = [];
  while (i < lines.length) {
    if (lines[i].includes(':')) return { error: 'unexpected-attr:' + lines[i] };
    if (/\.png$/i.test(lines[i])) return { error: 'multi-page' };
    const region = { name: lines[i], attrs: [], bounds: null };
    i += 1;
    for (; i < lines.length && lines[i].includes(':'); i += 1) {
      const b = /^bounds\s*:\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*$/.exec(lines[i]);
      if (b) region.bounds = { x: +b[1], y: +b[2], w: +b[3], h: +b[4] };
      else if (/^(rotate|offsets|index)\s*:/.test(lines[i]) && !/^(rotate\s*:\s*false|index\s*:\s*-1)/.test(lines[i])) return { error: 'unsupported:' + lines[i] };
      else region.attrs.push(lines[i]);
    }
    if (!region.bounds) return { error: 'no-bounds:' + region.name };
    regions.push(region);
  }
  return { page, size: [+size[1], +size[2]], header, regions };
}

/** 純函式：貨架式裝箱（高度遞減），回傳每個矩形的位置與總高；寬度固定。放不下回傳 null。 */
function shelfPack(rects, width, maxHeight) {
  const order = rects.map((r, idx) => ({ ...r, idx })).sort((a, b) => b.h - a.h || b.w - a.w || a.idx - b.idx);
  const pos = new Array(rects.length);
  let x = 0, y = 0, rowH = 0;
  for (const r of order) {
    if (r.w > width) return null;
    if (x + r.w > width) { y += rowH; x = 0; rowH = 0; }
    pos[r.idx] = { x, y };
    x += r.w; rowH = Math.max(rowH, r.h);
  }
  const height = Math.ceil((y + rowH) / 4) * 4;
  return height > maxHeight ? null : { pos, height };
}

/** 純函式：產生新 atlas 文字（頁名、size 換成共用圖集，region 的 bounds 平移到新位置；其餘屬性原樣）。 */
function buildAtlasText(parsed, sheetName, sheetW, sheetH, newOrigins) {
  const out = [sheetName, `size: ${sheetW},${sheetH}`];
  for (const h of parsed.header) if (!/^size\s*:/.test(h)) out.push(h);
  parsed.regions.forEach((r, i) => {
    out.push(r.name);
    out.push(`bounds: ${newOrigins[i].x},${newOrigins[i].y},${r.bounds.w},${r.bounds.h}`);
    for (const a of r.attrs) out.push(a);
  });
  return out.join('\n') + '\n';
}

function copyRect(src, dst, sx, sy, w, h, dx, dy) {
  for (let row = 0; row < h; row += 1) {
    const so = ((sy + row) * src.width + sx) * 4, d0 = ((dy + row) * dst.width + dx) * 4;
    src.data.copy(dst.data, d0, so, so + w * 4);
  }
}

function main(argv) {
  const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
  const root = path.resolve(__dirname, '..');
  const spineRoot = path.resolve(arg('--spine', path.join(root, 'assets', 'resources', 'spine')));
  const outRoot = path.resolve(arg('--out', path.join(root, 'assets', 'resources', 'spine-shared')));
  const width = +arg('--width', '2048');
  const pad = +arg('--pad', '2');
  const dry = argv.includes('--dry-run');
  const soldiersDir = path.join(spineRoot, 'soldiers');
  if (!fs.existsSync(soldiersDir)) { console.error('找不到 ' + soldiersDir); return 2; }

  // 1. 收集單頁、非騎乘小兵
  const skeletons = [];
  const skipped = [];
  for (const name of fs.readdirSync(soldiersDir).sort()) {
    const dir = path.join(soldiersDir, name);
    if (!fs.statSync(dir).isDirectory()) continue;
    const atlasPath = path.join(dir, `${name}.atlas`);
    if (!fs.existsSync(atlasPath) || !fs.existsSync(path.join(dir, `${name}.json`))) { skipped.push([name, 'no-atlas-or-json']); continue; }
    if (/cavalry|mount/.test(name)) { skipped.push([name, 'cavalry/mount（騎兵骨架工作，不處理）']); continue; }
    const parsed = parseAtlas(fs.readFileSync(atlasPath, 'utf8'));
    if (parsed.error) { skipped.push([name, parsed.error]); continue; }
    const pngPath = path.join(dir, parsed.page);
    if (!fs.existsSync(pngPath)) { skipped.push([name, 'png-missing']); continue; }
    skeletons.push({ name, dir, parsed, pngPath });
  }
  if (!skeletons.length) { console.error('沒有可合併的骨架'); return 2; }

  // 2. 收集所有 region（外擴 pad，貼齊來源圖邊界）
  const items = [];
  for (const sk of skeletons) {
    sk.png = PNG.sync.read(fs.readFileSync(sk.pngPath));
    sk.originalPixels = sk.png.width * sk.png.height;
    sk.parsed.regions.forEach((r, ri) => {
      const x0 = Math.max(0, r.bounds.x - pad), y0 = Math.max(0, r.bounds.y - pad);
      const x1 = Math.min(sk.png.width, r.bounds.x + r.bounds.w + pad), y1 = Math.min(sk.png.height, r.bounds.y + r.bounds.h + pad);
      items.push({ sk, ri, sx: x0, sy: y0, w: x1 - x0, h: y1 - y0, padL: r.bounds.x - x0, padT: r.bounds.y - y0 });
    });
  }
  const maxHeight = 4096;
  const packed = shelfPack(items, width, maxHeight);
  if (!packed) { console.error('裝箱失敗（超過 ' + width + 'x' + maxHeight + '）'); return 1; }
  const sheetW = width, sheetH = packed.height;
  const originalPixels = skeletons.reduce((s, k) => s + k.originalPixels, 0);
  const stats = { skeletons: skeletons.length, sheet: `${sheetW}x${sheetH}`, originalPages: skeletons.length, originalPixels, mergedPixels: sheetW * sheetH, ratio: +(sheetW * sheetH / originalPixels).toFixed(3) };
  console.log(JSON.stringify({ stats, skipped }, null, 1));
  if (dry) return 0;

  // 3. 輸出
  const outDir = path.join(outRoot, 'soldiers');
  fs.mkdirSync(outDir, { recursive: true });
  const sheet = new PNG({ width: sheetW, height: sheetH }); // 全透明
  const origins = new Map(); // sk.name -> region 新左上角
  items.forEach((it, i) => {
    const p = packed.pos[i];
    copyRect(it.sk.png, sheet, it.sx, it.sy, it.w, it.h, p.x, p.y);
    if (!origins.has(it.sk.name)) origins.set(it.sk.name, []);
    origins.get(it.sk.name)[it.ri] = { x: p.x + it.padL, y: p.y + it.padT };
  });
  const sheetName = 'soldiers_sheet.png';
  fs.writeFileSync(path.join(outDir, sheetName), PNG.sync.write(sheet, { colorType: 6 }));
  const manifest = { generator: 'pack-soldier-shared-atlas.js', sheet: sheetName, ...stats, pad, skeletons: [] };
  for (const sk of skeletons) {
    fs.copyFileSync(path.join(sk.dir, `${sk.name}.json`), path.join(outDir, `${sk.name}.json`));
    fs.writeFileSync(path.join(outDir, `${sk.name}.atlas`), buildAtlasText(sk.parsed, sheetName, sheetW, sheetH, origins.get(sk.name)));
    manifest.skeletons.push({ name: sk.name, regions: sk.parsed.regions.length, source: `spine/soldiers/${sk.name}/${sk.name}` });
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`輸出 ${skeletons.length} 個骨架 → ${outDir}`);
  return 0;
}

module.exports = { parseAtlas, shelfPack, buildAtlasText };
if (require.main === module) process.exit(main(process.argv.slice(2)));
