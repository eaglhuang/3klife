#!/usr/bin/env node
/**
 * check-battle-determinism.js — 戰鬥決定性自動檢查（PROG-2-11675，doc_spec_1611 SRV-03 第 2.1、2.4、2.5 節）
 *
 * 掃 assets/scripts/battle/（views/ 除外）與 assets/scripts/shared/：
 * - Math.random：一律不准（表現層音效、粒子等不影響戰鬥狀態的，同一行加 `// determinism-allow: <理由>`）。
 * - 其他禁用（Math.pow／sqrt／三角函數／round、Date.now、new Date、performance.now、toFixed、parseFloat、for…in）：
 *   現有用法記在 tools_node/battle-determinism-baseline.json，數量只能減不能增；新程式不得再加。
 *
 * 用法：node tools_node/check-battle-determinism.js [--write-baseline]
 */
'use strict';
const fs = require('fs');
const path = require('path');

const SCAN_DIRS = ['assets/scripts/battle', 'assets/scripts/shared'];
const BASELINE_FILE = path.join(__dirname, 'battle-determinism-baseline.json');
const ALLOW = 'determinism-allow:';
const RANDOM = /\bMath\.random\b/;
const BANNED = [
    ['Math.pow', /\bMath\.pow\b/g],
    ['Math.exp', /\bMath\.exp\b/g],
    ['Math.log', /\bMath\.log\w*\b/g],
    ['Math.sqrt', /\bMath\.sqrt\b/g],
    ['Math.trig', /\bMath\.(?:sin|cos|tan|asin|acos|atan2?|sinh|cosh|tanh)\b/g],
    ['Math.hypot', /\bMath\.hypot\b/g],
    ['Math.cbrt', /\bMath\.cbrt\b/g],
    ['Math.round', /\bMath\.round\b/g],
    ['Date.now', /\bDate\.now\b/g],
    ['new Date', /\bnew Date\(/g],
    ['performance.now', /\bperformance\.now\b/g],
    ['toFixed', /\.toFixed\(/g],
    ['parseFloat', /\bparseFloat\(/g],
    ['for-in', /\bfor\s*\(\s*(?:const|let|var)\s+\w+\s+in\b/g],
];

function isCommentLine(line) {
    const t = line.trim();
    return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*');
}

/** 掃一個檔案的文字；回傳 Math.random 出現的行號與其他禁用函式的次數 */
function scanSource(file, text) {
    const random = [];
    const banned = {};
    text.split(/\r?\n/).forEach((line, i) => {
        if (isCommentLine(line) || line.includes(ALLOW)) return;
        const code = line.replace(/\/\/.*$/, '');
        if (RANDOM.test(code)) random.push(i + 1);
        for (const [name, re] of BANNED) {
            const n = (code.match(re) || []).length;
            if (n > 0) banned[name] = (banned[name] || 0) + n;
        }
    });
    return { random, banned };
}

function listFiles(root) {
    const out = [];
    const walk = (dir) => {
        if (!fs.existsSync(dir)) return;
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, e.name);
            if (e.isDirectory()) {
                if (e.name === 'views') continue;
                walk(p);
            } else if (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')) out.push(p);
        }
    };
    for (const d of SCAN_DIRS) walk(path.join(root, d));
    return out.sort();
}

function scanAll(root) {
    const result = {};
    for (const file of listFiles(root)) {
        const rel = path.relative(root, file).split(path.sep).join('/');
        result[rel] = scanSource(rel, fs.readFileSync(file, 'utf8'));
    }
    return result;
}

function readBaseline() {
    return fs.existsSync(BASELINE_FILE) ? JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')) : {};
}

function runCheck(root) {
    const scanned = scanAll(root);
    const baseline = readBaseline();
    const randomHits = [];
    const overBaseline = [];
    for (const [file, r] of Object.entries(scanned)) {
        for (const line of r.random) randomHits.push(`${file}:${line} Math.random`);
        for (const [name, n] of Object.entries(r.banned)) {
            const allowed = (baseline[file] && baseline[file][name]) || 0;
            if (n > allowed) overBaseline.push(`${file} ${name} ${n} > 基準 ${allowed}`);
        }
    }
    return { ok: randomHits.length === 0 && overBaseline.length === 0, randomHits, overBaseline };
}

function writeBaseline(root) {
    const scanned = scanAll(root);
    const out = {};
    for (const [file, r] of Object.entries(scanned)) {
        if (Object.keys(r.banned).length > 0) out[file] = Object.fromEntries(Object.entries(r.banned).sort());
    }
    fs.writeFileSync(BASELINE_FILE, JSON.stringify(out, null, 2) + '\n');
    return out;
}

module.exports = { scanSource, runCheck, writeBaseline };

if (require.main === module) {
    const root = path.resolve(__dirname, '..');
    if (process.argv.includes('--write-baseline')) {
        const out = writeBaseline(root);
        console.log(`已寫入基準：${Object.keys(out).length} 個檔案`);
        process.exit(0);
    }
    const res = runCheck(root);
    for (const h of res.randomHits) console.error(`✗ ${h}（戰鬥邏輯不可用 Math.random；表現層請加 // ${ALLOW} <理由>）`);
    for (const h of res.overBaseline) console.error(`✗ ${h}（禁用函式不可新增，見 doc_spec_1611 第 2.4 節）`);
    if (!res.ok) process.exit(1);
    console.log('✓ 戰鬥決定性檢查通過');
}
