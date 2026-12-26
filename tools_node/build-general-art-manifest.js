#!/usr/bin/env node
// @spec-source → 規格-武將圖統一讀取器-1225
// 掃 data/general-art-paths.json 指到的資料夾，產生 data/general-art-manifest.json（不可手改）。
// 用法：node tools_node/build-general-art-manifest.js [--check]
//   --check：不寫檔；清單與資料夾不一致、或同一武將同一種有兩個檔時 exit 1。
// 新增或刪除武將圖之後要重跑並一起提交。
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const RES = path.join(ROOT, 'assets/resources');
const PATHS_JSON = path.join(RES, 'data/general-art-paths.json');
const OUT = path.join(RES, 'data/general-art-manifest.json');
// 清單的種類 → general-art-paths.json 的欄位
const KINDS = { full: 'portrait', battle: 'battle', bust: 'bust', avatar: 'avatar', chibi: 'chibi', qhead: 'qhead', student: 'student' };
const IMAGE_EXT = /\.(png|jpe?g|webp)$/i;
// 共用替身，不是任何武將
const NOT_GENERALS = new Set(['generic']);

function filesOf(dir) {
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => IMAGE_EXT.test(f)) : [];
}

function scanGeneralArt(resDir = RES, config = JSON.parse(fs.readFileSync(PATHS_JSON, 'utf8'))) {
    const kinds = {};
    const duplicates = [];
    for (const [kind, field] of Object.entries(KINDS)) {
        const found = new Map();
        for (const template of config[field] || []) {
            const dir = path.posix.dirname(template);
            const pattern = new RegExp(`^${path.posix.basename(template).replace(/\{(file|id)\}/g, '([a-z0-9_-]+)')}$`);
            for (const file of filesOf(path.join(resDir, dir))) {
                const match = pattern.exec(file.replace(IMAGE_EXT, ''));
                if (!match) continue;
                const stem = match[1].replace(/-/g, '_');
                if (NOT_GENERALS.has(stem)) continue;
                if (!found.has(stem)) found.set(stem, []);
                found.get(stem).push(`${dir}/${file}`);
            }
        }
        for (const [stem, files] of found) if (files.length > 1) duplicates.push({ kind, stem, files });
        kinds[kind] = [...found.keys()].sort();
    }
    return { kinds, duplicates };
}

function renderManifest(kinds) {
    return `${JSON.stringify({
        $comment: '自動產生：node tools_node/build-general-art-manifest.js。不可手改。值是武將 id（底線形式）。',
        version: 1,
        kinds,
    }, null, 2)}\n`;
}

function main(argv) {
    const { kinds, duplicates } = scanGeneralArt();
    for (const d of duplicates) console.error(`[重複] ${d.kind} ${d.stem}: ${d.files.join(', ')}`);
    const text = renderManifest(kinds);
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
    const counts = Object.entries(kinds).map(([k, v]) => `${k}=${v.length}`).join(' ');
    if (argv.includes('--check')) {
        if (current !== text) console.error('[清單過期] 請重跑 node tools_node/build-general-art-manifest.js');
        const ok = current === text && duplicates.length === 0;
        console.log(`${ok ? 'OK' : 'FAIL'} ${counts}`);
        return ok ? 0 : 1;
    }
    fs.writeFileSync(OUT, text, 'utf8');
    console.log(`寫入 ${path.relative(ROOT, OUT)}：${counts}`);
    return duplicates.length === 0 ? 0 : 1;
}

module.exports = { scanGeneralArt, renderManifest, OUT };

if (require.main === module) process.exit(main(process.argv.slice(2)));
