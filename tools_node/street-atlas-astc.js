#!/usr/bin/env node
/**
 * street-atlas-astc.js — 大街介面圖集（street_atlas_N.png）的 ASTC 6×6 壓縮設定（PROG-2-12785）。
 *
 * 規則取自 origin/pkg/1229-a 的 tools_node/astc-presets.js（版本設定，不自行編）：
 * - compressSettings = { useCompressTexture: true, presetId: 'astc6x6-alpha' | 'astc6x6-opaque' }
 * - 帶透明度（PNG color type 4/6 或 tRNS）→ alpha 預設，並 fixAlphaTransparencyArtifacts = true
 * - 貼圖子資源 mipfilter 一律 none（壓縮紋理只有第 0 層）
 * 只改圖集本身的 .meta；散圖的 .meta 不動。builder.json 的 preset 定義不在這支腳本內。
 *
 * 用法：
 *   node tools_node/street-atlas-astc.js            乾跑（預設，只列出）
 *   node tools_node/street-atlas-astc.js --write    寫入
 *   選項：--root <專案根>（測試用，預設為本檔上一層）
 */
'use strict';

const fs = require('fs');
const path = require('path');

const BLOCK = '6x6';
const SHEET_DIR_REL = 'assets/resources/ui-atlas/street';

function presetIdOf(alpha) {
    return `astc${BLOCK}-${alpha ? 'alpha' : 'opaque'}`;
}

/** PNG 檔頭判斷透明度：color type 4／6，或帶 tRNS。 */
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
    const fd = fs.openSync(file, 'r');
    try {
        const buf = Buffer.alloc(65536);
        const n = fs.readSync(fd, buf, 0, buf.length, 0);
        return pngHasAlpha(buf.subarray(0, n));
    } finally {
        fs.closeSync(fd);
    }
}

/** 依規則把 meta 的 userData 改成目標值；回傳是否有改。 */
function applyToMeta(json, alpha) {
    let dirty = false;
    const ud = (json.userData = json.userData || {});
    const want = { useCompressTexture: true, presetId: presetIdOf(alpha) };
    if (JSON.stringify(ud.compressSettings || null) !== JSON.stringify(want)) { ud.compressSettings = want; dirty = true; }
    if (alpha && ud.fixAlphaTransparencyArtifacts !== true) { ud.fixAlphaTransparencyArtifacts = true; dirty = true; }
    for (const sub of Object.values(json.subMetas || {})) {
        const sud = sub && sub.importer === 'texture' ? sub.userData : null;
        if (sud && sud.mipfilter !== 'none') { sud.mipfilter = 'none'; dirty = true; }
    }
    return dirty;
}

/**
 * 掃描大街圖集 manifest 列出的 sheet，計算（並選擇性寫入）.meta。
 * @returns {{rows: {sheet:string, alpha:boolean, preset:string, changed:boolean}[], problems: string[]}}
 */
function run({ root, write }) {
    const dir = path.join(root, SHEET_DIR_REL);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'street_atlas.json'), 'utf8'));
    const rows = [];
    const problems = [];
    for (const s of manifest.sheets) {
        const png = path.join(dir, s.file);
        const metaFile = `${png}.meta`;
        if (!fs.existsSync(png)) { problems.push(`缺圖：${s.file}`); continue; }
        if (!fs.existsSync(metaFile)) { problems.push(`缺 meta：${s.file}（需先匯入）`); continue; }
        const alpha = imageHasAlpha(png);
        const text = fs.readFileSync(metaFile, 'utf8');
        const json = JSON.parse(text);
        const changed = applyToMeta(json, alpha);
        rows.push({ sheet: s.file, alpha, preset: presetIdOf(alpha), changed });
        if (changed && write) {
            const eol = text.includes('\r\n') ? '\r\n' : '\n';
            let out = JSON.stringify(json, null, 2);
            if (eol === '\r\n') out = out.replace(/\n/g, '\r\n');
            fs.writeFileSync(metaFile, /\n$/.test(text) ? out + eol : out);
        }
    }
    return { rows, problems };
}

module.exports = { run, pngHasAlpha, presetIdOf, applyToMeta, SHEET_DIR_REL };

if (require.main === module) {
    const args = process.argv.slice(2);
    const write = args.includes('--write');
    const ri = args.indexOf('--root');
    const root = ri >= 0 ? path.resolve(args[ri + 1]) : path.resolve(__dirname, '..');
    const { rows, problems } = run({ root, write });
    for (const r of rows) console.log(`${r.changed ? (write ? '已寫' : '需寫') : '已是最新'}  ${r.sheet}  ${r.preset}`);
    for (const p of problems) console.log(`問題：${p}`);
    if (!write) console.log('[street-atlas-astc] 乾跑：加 --write 才會寫入。');
    if (problems.length) process.exitCode = 1;
}
