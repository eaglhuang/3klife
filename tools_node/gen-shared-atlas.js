#!/usr/bin/env node
/**
 * gen-shared-atlas.js — 共用介面圖集（PROG-2-12785）。
 *
 * 來源：tools_node/ui-atlas-plan.js 的 buildPlan()，取「出現在 2 頁以上」的 PNG
 *       （按鈕、面板框、底欄、關閉鈕、紅點、貨幣圖示等共用圖）。
 * 尺寸：先試 1024×1024；裝不下才用 2048×2048。
 * 常駐：大廳、大街、武將詳情都不釋放此圖集（不呼叫 release）。
 * 不進圖集：武將頭像（qhead）、立繪（portrait／standee）等，由 ui-atlas-plan.js 排除。
 * 做法：packItems 裝箱，逐像素複製原圖，不縮放、不改色；ASTC 6×6（同 gen-street-atlas 的 meta 設定）。
 * 原散圖不刪、不改。
 *
 * 輸出（預設 assets/resources/ui-atlas/shared/）：
 *   shared_atlas_<n>.png ＋ .meta，shared_atlas.json ＋ .meta；上一層 shared.meta 為目錄 meta。
 *
 * 用法：node tools_node/gen-shared-atlas.js [--out <目錄>] [--dry-run]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');
const { buildPlan, packItems } = require('./ui-atlas-plan.js');
const { metaFor } = require('./gen-street-atlas.js');
const { applyToMeta, pngHasAlpha } = require('./street-atlas-astc.js');

const ROOT = path.resolve(__dirname, '..');
const PREFIX = 'shared_atlas';
const GROUP = 'shared';
const DEFAULT_OUT = 'assets/resources/ui-atlas/shared';
const CANDIDATES = [1024, 2048];
const PAD = 2;

/**
 * 共用圖：pages 至少 2 頁，或屬於大廳頁（大廳圖集已併入共用，PROG-2-12785）。
 * 大廳獨用的 3 張按鈕（btn_primary_*）因此進共用圖集。
 */
function sharedItems(plan) {
    return plan.included.filter((x) => (x.pages.length >= 2 || x.pages.includes('lobby')) && /\.png$/i.test(x.rel));
}

function run(argv) {
    const dry = argv.includes('--dry-run');
    const oi = argv.indexOf('--out');
    const outDir = path.resolve(ROOT, oi >= 0 && argv[oi + 1] ? argv[oi + 1] : DEFAULT_OUT);

    const items = sharedItems(buildPlan()).sort((a, b) => b.h - a.h || a.rel.localeCompare(b.rel));
    let size = 0;
    let packed = null;
    for (const c of CANDIDATES) {
        const r = packItems(items.map((x) => ({ rel: x.rel, w: x.w, h: x.h, group: GROUP })), c);
        if (!r.failed.length) { size = c; packed = r; break; }
    }
    if (!packed) { console.error('共用圖集裝箱失敗'); return 1; }

    const frames = {};
    const canvas = packed.sheets.map(() => new PNG({ width: size, height: size }));
    for (const pl of packed.placed) {
        const src = PNG.sync.read(fs.readFileSync(path.resolve(ROOT, pl.rel)));
        const dst = canvas[pl.sheet - 1];
        for (let y = 0; y < pl.h; y++) {
            const sRow = y * src.width * 4;
            const dRow = ((pl.y + y) * size + pl.x) * 4;
            src.data.copy(dst.data, dRow, sRow, sRow + pl.w * 4);
        }
        frames[pl.rel] = { sheet: `${PREFIX}_${pl.sheet}.png`, x: pl.x, y: pl.y, w: pl.w, h: pl.h };
    }

    const sheetsOut = packed.sheets.map((sh, i) => {
        const file = `${PREFIX}_${i + 1}.png`;
        let px = 0;
        for (const f of Object.values(frames)) if (f.sheet === file) px += f.w * f.h;
        return {
            file,
            size,
            images: Object.values(frames).filter((f) => f.sheet === file).length,
            usedPct: +((px / (size * size)) * 100).toFixed(1),
        };
    });

    console.log(`共用圖集：${packed.sheets.length} 張，${items.length} 圖，尺寸 ${size}×${size}`);
    for (const s of sheetsOut) console.log(`  ${s.file}：${s.images} 圖，使用率 ${s.usedPct}%`);
    if (dry) return 0;

    fs.mkdirSync(outDir, { recursive: true });
    packed.sheets.forEach((_, i) => {
        const name = `${PREFIX}_${i + 1}.png`;
        const buf = PNG.sync.write(canvas[i]);
        fs.writeFileSync(path.join(outDir, name), buf);
        const uuid = crypto.randomUUID();
        const meta = metaFor(uuid, name, uuid.replace(/-/g, '').slice(0, 5));
        applyToMeta(meta, pngHasAlpha(buf));
        fs.writeFileSync(path.join(outDir, `${name}.meta`), JSON.stringify(meta, null, 2) + '\n');
    });
    const manifest = { sheetSize: size, pad: PAD, group: GROUP, sheets: sheetsOut, frames };
    fs.writeFileSync(path.join(outDir, `${PREFIX}.json`), JSON.stringify(manifest, null, 2) + '\n');

    // json 的 meta：沿用既有 shared_atlas.json.meta 的格式，只換 uuid（大廳圖集已取消，不再讀 lobby 範本）
    const tplJson = path.join(outDir, `${PREFIX}.json.meta`);
    if (!fs.existsSync(tplJson)) throw new Error(`缺少格式範本 ${tplJson}`);
    const jsonMeta = JSON.parse(fs.readFileSync(tplJson, 'utf8'));
    jsonMeta.uuid = crypto.randomUUID();
    fs.writeFileSync(tplJson, JSON.stringify(jsonMeta, null, 2) + '\n');
    const dirMetaPath = path.join(path.dirname(outDir), 'shared.meta');
    if (!fs.existsSync(dirMetaPath)) console.warn(`缺少目錄 meta：${path.relative(ROOT, dirMetaPath)}`);
    console.log(`已寫入 ${path.relative(ROOT, outDir)}`);
    return 0;
}

module.exports = { sharedItems, CANDIDATES };

if (require.main === module) {
    process.exitCode = run(process.argv);
}
