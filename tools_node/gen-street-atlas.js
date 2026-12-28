#!/usr/bin/env node
/**
 * gen-street-atlas.js — 大街（life）介面散圖離線合併成圖集（v66 第一步）。
 *
 * 來源：tools_node/ui-atlas-plan.js 的 buildPlan()，只取 group === 'street' 的散圖（不含排除項）。
 * 做法：packItems（shelf 裝箱，間距 PAD）排進 2048×2048；逐像素複製原圖，不縮放、不改色。
 * 輸出（預設 assets/resources/ui-atlas/street/）：
 *   street_atlas_<n>.png ＋ .meta（image／texture 子資源，uuid 新產生）
 *   street_atlas.json：圖集尺寸、每張使用率、frames（原散圖路徑 → 圖集檔名＋矩形）
 * 原散圖不刪、不改；是否刪除由呼叫端改接線後另案處理。
 *
 * 用法：node tools_node/gen-street-atlas.js [--out <目錄>] [--dry-run]
 * 注意：ASTC 6x6 壓縮為編輯器／建置端設定，專案內沒有現成 .meta 範例，本腳本不寫入壓縮欄位。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');
const { buildPlan, packItems } = require('./ui-atlas-plan.js');

const ROOT = path.resolve(__dirname, '..');
const SHEET = 2048;
const GROUP = 'street';
const DEFAULT_OUT = 'assets/resources/ui-atlas/street';

function metaFor(uuid, pngName, subId) {
    const subUuid = `${uuid}@${subId}`;
    const sub = {
        importer: 'texture',
        uuid: subUuid,
        displayName: pngName.replace(/\.png$/, ''),
        id: subId,
        name: 'texture',
        userData: {
            wrapModeS: 'clamp-to-edge',
            wrapModeT: 'clamp-to-edge',
            minfilter: 'linear',
            magfilter: 'linear',
            mipfilter: 'none',
            anisotropy: 0,
            isUuid: true,
            imageUuidOrDatabaseUri: uuid,
            visible: false,
        },
        ver: '1.0.22',
        imported: true,
        files: ['.json'],
        subMetas: {},
    };
    return {
        ver: '1.0.27',
        importer: 'image',
        imported: true,
        uuid,
        files: ['.json', '.png'],
        subMetas: { [subId]: sub },
        userData: { type: 'sprite', packable: false },
    };
}

function run(argv) {
    const dry = argv.includes('--dry-run');
    const oi = argv.indexOf('--out');
    const outRel = oi >= 0 && argv[oi + 1] ? argv[oi + 1] : DEFAULT_OUT;
    const outDir = path.resolve(ROOT, outRel);

    const plan = buildPlan();
    const all = plan.included.filter((x) => x.group === GROUP);
    // pngjs 只讀 PNG；非 PNG（目前為 city_map_paper.jpg）留在散圖，不進圖集
    const items = all.filter((x) => /\.png$/i.test(x.rel));
    const skipped = all.filter((x) => !/\.png$/i.test(x.rel)).map((x) => x.rel);
    if (skipped.length) console.log('非 PNG 留在散圖：', skipped.join(', '));
    const packed = packItems(items.map((x) => ({ rel: x.rel, w: x.w, h: x.h })));
    if (packed.failed.length) {
        console.error('裝箱失敗：', packed.failed);
        return 1;
    }

    const sheetsOut = [];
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
        frames[pl.rel] = { sheet: `street_atlas_${pl.sheet}.png`, x: pl.x, y: pl.y, w: pl.w, h: pl.h };
    }
    packed.sheets.forEach((sh, i) => {
        const name = `street_atlas_${i + 1}.png`;
        sheetsOut.push({ file: name, size: SHEET, images: items.filter((x) => frames[x.rel] && frames[x.rel].sheet === name).length, usedPct: sh.usedPct ?? null });
    });

    // usedPct：以實際落點面積計（不含間距）
    for (const s of sheetsOut) {
        let px = 0;
        for (const f of Object.values(frames)) if (f.sheet === s.file) px += f.w * f.h;
        s.usedPct = +((px / (SHEET * SHEET)) * 100).toFixed(1);
    }

    console.log(`大街圖集：${packed.sheets.length} 張，${items.length} 圖，尺寸 ${SHEET}×${SHEET}`);
    for (const s of sheetsOut) console.log(`  ${s.file}：${s.images} 圖，使用率 ${s.usedPct}%`);
    if (dry) return 0;

    fs.mkdirSync(outDir, { recursive: true });
    packed.sheets.forEach((_, i) => {
        const name = `street_atlas_${i + 1}.png`;
        fs.writeFileSync(path.join(outDir, name), PNG.sync.write(sheetCanvas[i]));
        const uuid = crypto.randomUUID();
        const subId = uuid.replace(/-/g, '').slice(0, 5);
        fs.writeFileSync(path.join(outDir, `${name}.meta`), JSON.stringify(metaFor(uuid, name, subId), null, 2) + '\n');
    });
    const manifest = { sheetSize: SHEET, pad: 2, group: GROUP, sheets: sheetsOut, frames };
    fs.writeFileSync(path.join(outDir, 'street_atlas.json'), JSON.stringify(manifest, null, 2) + '\n');
    console.log(`已寫入 ${path.relative(ROOT, outDir)}`);
    return 0;
}

module.exports = { metaFor, SHEET, GROUP };

if (require.main === module) {
    process.exitCode = run(process.argv);
}
