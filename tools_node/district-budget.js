#!/usr/bin/env node
/**
 * 各區要下載多少、貼圖佔多少記憶體（推估：寬×高×4 位元組，不含 mipmap 與引擎額外開銷）。
 * 用法：node tools_node/district-budget.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', 'assets', 'resources');
const json = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const pieces = json('data/district/pieces.json').pieces;
const street = json('data/life-market-street.json');

/** PNG 檔頭的寬高 */
function sizeOf(art) {
    const file = path.join(root, `${art}.png`);
    const b = fs.readFileSync(file);
    return { bytes: b.length, mem: b.readUInt32BE(16) * b.readUInt32BE(20) * 4 };
}
function report(name, arts, dataFiles) {
    let bytes = 0;
    let mem = 0;
    for (const a of new Set(arts)) { const s = sizeOf(a); bytes += s.bytes; mem += s.mem; }
    const data = dataFiles.reduce((n, f) => n + fs.statSync(path.join(root, f)).size, 0);
    const mb = (n) => (n / 1048576).toFixed(2);
    console.log(`${name}：圖 ${new Set(arts).size} 張、下載 ${mb(bytes)} MB、貼圖記憶體（推估）${mb(mem)} MB、排列資料 ${(data / 1024).toFixed(1)} KB`);
}

report('市井', street.art, ['data/life-market-street.json']);
for (const [zone, name] of [['military', '軍營'], ['residence', '住宅'], ['government', '官署'], ['culture', '文教'], ['outskirts', '郊外'], ['mountain', '深山']]) {
    const layout = json(`data/district/luoyang-${zone}.json`);
    const ids = [...layout.ground, ...layout.items].map((i) => i.piece);
    const arts = ids.map((id) => pieces[id].art).filter(Boolean).map((a) => a.replace('{season}', 'summer'));
    report(name, arts, [`data/district/luoyang-${zone}.json`, 'data/district/pieces.json']);
}
