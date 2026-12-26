#!/usr/bin/env node
/**
 * build-mission-bundle.js — 把 data/missions 下的任務小檔合成一份 data/mission-defs-bundle.json（進大廳少 60 多個請求）。
 *
 * 小檔仍是唯一的編輯來源；改過任務定義或 mission-index.json 後重跑本腳本。
 *   node tools_node/build-mission-bundle.js          寫檔
 *   node tools_node/build-mission-bundle.js --check  只檢查是否最新，過期 exit 1
 */
'use strict';

const fs = require('fs');
const path = require('path');

const DATA = path.resolve(__dirname, '..', 'assets', 'resources', 'data');
const OUT = path.join(DATA, 'mission-defs-bundle.json');

const read = (p) => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8'));
const defs = {};
for (const entry of read('mission-index.json').defs) defs[entry.path] = read(entry.path);
const text = JSON.stringify({ schema: 'mission-defs-bundle.v1', defs }) + '\n';

if (process.argv.includes('--check')) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== text) {
        console.error('[mission-bundle] 過期：請跑 node tools_node/build-mission-bundle.js');
        process.exit(1);
    }
} else {
    fs.writeFileSync(OUT, text);
    console.log(`[mission-bundle] ${Object.keys(defs).length} 筆 → ${OUT}`);
}
