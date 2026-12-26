#!/usr/bin/env node
/**
 * measure-save-size — 量一份存檔各欄位有多大（PROG-2-12711；總PM 12/26 15:10）。
 *
 * 用法：node tools_node/measure-save-size.js <存檔.json> [--json]
 *   存檔.json＝遊戲匯出的整份存檔快照（PlayerSaveSnapshot）。只讀檔，不改任何東西。
 *
 * 會印：
 *   - 每個頂層欄位的位元組（UTF-8、JSON 序列化後），由大到小，與占整份的比例；
 *   - lifeProfile＋lordDict 對 36KB 上限（LifeProfileStore.LIFE_BYTES_LIMIT；36KB 只管這兩個，不是整份存檔）；
 *   - 伺服器分片（BSaveSlicer：固定分片照欄位合併、名冊每人一片）對單片 256KB 上限（B_SLICE_MAX_BYTES）。
 * 固定分片的欄位表直接讀 assets/scripts/shared/api/BSaveSlicer.ts，跟伺服器同一份，不會漂移。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const LIFE_LIMIT = 36 * 1024;
const SLICE_LIMIT = 256 * 1024;

const bytesOf = (v) => Buffer.byteLength(JSON.stringify(v === undefined ? null : v), 'utf8');

/** 從 BSaveSlicer.ts 讀 B_FIXED_SLICES（分片鍵 → 存檔欄位） */
function fixedSlices() {
    const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/shared/api/BSaveSlicer.ts'), 'utf8');
    const block = src.match(/B_FIXED_SLICES[^=]*=\s*Object\.freeze\(\{([\s\S]*?)\}\);/);
    if (!block) throw new Error('BSaveSlicer.ts 找不到 B_FIXED_SLICES');
    const out = {};
    for (const m of block[1].matchAll(/(\w+)\s*:\s*\[([^\]]*)\]/g)) {
        out[m[1]] = [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    }
    return out;
}

function measureSave(save) {
    const fields = Object.keys(save).map((key) => ({ key, bytes: bytesOf(save[key]) })).sort((a, b) => b.bytes - a.bytes || a.key.localeCompare(b.key));
    const life = { bytes: (save.lifeProfile !== undefined ? bytesOf(save.lifeProfile) : 0) + (save.lordDict !== undefined ? bytesOf(save.lordDict) : 0), limit: LIFE_LIMIT };
    const slices = [];
    if (Array.isArray(save.roster)) {
        save.roster.forEach((entry, i) => {
            const id = entry && typeof entry === 'object' && typeof entry.id === 'string' && entry.id !== '' ? entry.id : `#${i}`;
            slices.push({ key: `roster:${id}`, bytes: bytesOf(entry), limit: SLICE_LIMIT });
        });
    }
    for (const [key, cols] of Object.entries(fixedSlices())) {
        const present = cols.filter((c) => save[c] !== undefined);
        if (present.length === 0) continue;
        const data = {};
        for (const c of present) data[c] = save[c];
        slices.push({ key, bytes: bytesOf(data), limit: SLICE_LIMIT });
    }
    slices.sort((a, b) => b.bytes - a.bytes || a.key.localeCompare(b.key));
    return { totalBytes: bytesOf(save), fields, life, slices };
}

function kb(n) { return `${(n / 1024).toFixed(1)}KB`; }

function main(argv) {
    const file = argv.find((a) => !a.startsWith('--'));
    if (!file) { console.error('用法：node tools_node/measure-save-size.js <存檔.json> [--json]'); process.exit(2); }
    const save = JSON.parse(fs.readFileSync(file, 'utf8'));
    const r = measureSave(save);
    if (argv.includes('--json')) { console.log(JSON.stringify(r, null, 2)); return; }
    console.log(`整份：${kb(r.totalBytes)}`);
    console.log('頂層欄位（前 20）：');
    for (const f of r.fields.slice(0, 20)) console.log(`  ${f.key.padEnd(24)} ${kb(f.bytes).padStart(9)}  ${((f.bytes / Math.max(1, r.totalBytes)) * 100).toFixed(1)}%`);
    console.log(`lifeProfile＋lordDict：${kb(r.life.bytes)} / ${kb(r.life.limit)}（剩 ${kb(r.life.limit - r.life.bytes)}）`);
    const big = r.slices[0];
    console.log(`伺服器分片 ${r.slices.length} 片；最大 ${big ? `${big.key} ${kb(big.bytes)}` : '無'}，單片上限 ${kb(SLICE_LIMIT)}`);
}

module.exports = { measureSave };
if (require.main === module) main(process.argv.slice(2));
