#!/usr/bin/env node
/**
 * gen-general-detail-atlas.js — 武將詳情（gen_detail）介面散圖離線合併成圖集（PROG-2-12785，仿 gen-street-atlas.js）。
 *
 * 來源：tools_node/ui-atlas-plan.js 的 buildPlan()，取 pages 含 gen_detail 的 PNG（不含排除項）。
 * 不進圖集：非 PNG、武將頭像（qhead）、立繪（portrait／standee）等，由 ui-atlas-plan.js 的排除規則處理。
 * 做法：packItems（shelf 裝箱，間距 PAD）排進 2048×2048；逐像素複製原圖，不縮放、不改色。
 * 輸出（預設 assets/resources/ui-atlas/general-detail/）：
 *   general_detail_atlas_<n>.png ＋ .meta（image／texture 子資源；ASTC 6×6 預設，同大街 street-atlas-astc.js）
 *   general_detail_atlas.json：圖集尺寸、每張使用率、frames（原散圖路徑 → 圖集檔名＋矩形）
 * 原散圖不刪、不改。
 *
 * 用法：node tools_node/gen-general-detail-atlas.js [--out <目錄>] [--dry-run]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');
const { buildPlan, packItems } = require('./ui-atlas-plan.js');
const { metaFor, SHEET } = require('./gen-street-atlas.js');
const { applyToMeta, pngHasAlpha } = require('./street-atlas-astc.js');

const ROOT = path.resolve(__dirname, '..');
const PAGE = 'gen_detail';
const GROUP = 'general-detail';
const PREFIX = 'general_detail_atlas';
const DEFAULT_OUT = 'assets/resources/ui-atlas/general-detail';

function run(argv) {
    const dry = argv.includes('--dry-run');
    const oi = argv.indexOf('--out');
    const outRel = oi >= 0 && argv[oi + 1] ? argv[oi + 1] : DEFAULT_OUT;
    const outDir = path.resolve(ROOT, outRel);

    const plan = buildPlan();
    const all = plan.included.filter((x) => x.pages.includes(PAGE) && x.pages.length === 1);
    const items = all.filter((x) => /\.png$/i.test(x.rel));
    const skipped = all.filter((x) => !/\.png$/i.test(x.rel)).map((x) => x.rel);
    if (skipped.length) console.log('非 PNG 留在散圖：', skipped.join(', '));
    // 同組（gen_detail 單獨頁、gen_detail+lobby 共用）依群組排序，裝箱時盡量同張
    items.sort((a, b) => a.group.localeCompare(b.group) || b.h - a.h || a.rel.localeCompare(b.rel));
    const packed = packItems(items.map((x) => ({ rel: x.rel, w: x.w, h: x.h, group: x.group })));
    if (packed.failed.length) {
        console.error('裝箱失敗：', packed.failed);
        return 1;
    }

    const frames = {};
    const sheetCanvas = packed.sheets.map(() => new PNG({ width: SHEET, height: SHEET }));
    for (const pl of packed.placed) {
        const idx = pl.sheet - 1;
        const src = PNG.sync.read(fs.readFileSync(path.resolve(ROOT, pl.rel)));
        const dst = sheetCanvas[idx];
        for (let y = 0; y < pl.h; y++) {
            const sRow = y * src.width * 4;
            const dRow = ((pl.y + y) * SHEET + pl.x) * 4;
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
            size: SHEET,
            images: Object.values(frames).filter((f) => f.sheet === file).length,
            usedPct: +((px / (SHEET * SHEET)) * 100).toFixed(1),
        };
    });

    console.log(`武將詳情圖集：${packed.sheets.length} 張，${items.length} 圖，尺寸 ${SHEET}×${SHEET}`);
    for (const s of sheetsOut) console.log(`  ${s.file}：${s.images} 圖，使用率 ${s.usedPct}%`);
    if (dry) return 0;

    fs.mkdirSync(outDir, { recursive: true });
    packed.sheets.forEach((_, i) => {
        const name = `${PREFIX}_${i + 1}.png`;
        const buf = PNG.sync.write(sheetCanvas[i]);
        fs.writeFileSync(path.join(outDir, name), buf);
        const uuid = crypto.randomUUID();
        const subId = uuid.replace(/-/g, '').slice(0, 5);
        const meta = metaFor(uuid, name, subId);
        applyToMeta(meta, pngHasAlpha(buf));
        fs.writeFileSync(path.join(outDir, `${name}.meta`), JSON.stringify(meta, null, 2) + '\n');
    });
    const manifest = { sheetSize: SHEET, pad: 2, group: GROUP, sheets: sheetsOut, frames };
    fs.writeFileSync(path.join(outDir, `${PREFIX}.json`), JSON.stringify(manifest, null, 2) + '\n');
    console.log(`已寫入 ${path.relative(ROOT, outDir)}`);
    return 0;
}

module.exports = { PREFIX, GROUP, PAGE };

if (require.main === module) {
    process.exitCode = run(process.argv);
}
