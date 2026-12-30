#!/usr/bin/env node
/**
 * check-replay-determinism.js — 重演決定性守門（PROG-2-12378，SRV-14 doc_spec_1654 第 8 章第 1 條、TC-SRV-BSAVE-12）
 *
 * 重演範圍＝tools_node/replay-scope.json 的入口檔，加上它們沿「相對路徑 import」能走到的所有 .ts 檔。
 * 範圍內一律不准（發現即失敗，沒有基準可放寬）：
 * - 隱藏輸入：Date.now、Math.random、performance.now、crypto.getRandomValues、crypto.randomUUID、無參數 new Date()
 * - 全域單例：import GameSession 或 ServiceLoader（services()）
 * 真的不影響重演結果的（例如只寫 log），同一行加 `// determinism-allow: <理由>`。
 * 新登錄重演器時，把它的檔案加進 replay-scope.json 的 entries。
 *
 * 用法：node tools_node/check-replay-determinism.js
 * Unity 對照：像在 Build 前跑的 Editor 檢查腳本，掃到「會讓兩台機器算出不同結果」的呼叫就讓 Build 失敗。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const SCOPE_FILE = path.join(__dirname, 'replay-scope.json');
const ALLOW = 'determinism-allow:';
const RULES = [
    ['Date.now', /\bDate\.now\b/],
    ['Math.random', /\bMath\.random\b/],
    ['performance.now', /\bperformance\.now\b/],
    ['crypto.getRandomValues', /\bcrypto\.getRandomValues\b/],
    ['crypto.randomUUID', /\bcrypto\.randomUUID\b/],
    ['new Date()', /\bnew Date\(\s*\)/],
];
const SINGLETON_IMPORT = /\bfrom\s+['"][^'"]*\/(?:GameSession|ServiceLoader)['"]/;

function isCommentLine(line) {
    const t = line.trim();
    return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*');
}

/** 掃一段原始碼；回傳 [{ line, rule }]，同一行多種違規各一筆 */
function scanSource(text) {
    const hits = [];
    text.split(/\r?\n/).forEach((line, i) => {
        if (isCommentLine(line) || line.includes(ALLOW)) return;
        const code = line.replace(/\/\/.*$/, '');
        for (const [name, re] of RULES) if (re.test(code)) hits.push({ line: i + 1, rule: name });
        if (SINGLETON_IMPORT.test(code)) hits.push({ line: i + 1, rule: 'singleton' });
    });
    return hits;
}

const IMPORT_RE = /\b(?:import|export)\s[^'"]*?from\s+['"](\.{1,2}\/[^'"]+)['"]|\bimport\s+['"](\.{1,2}\/[^'"]+)['"]/g;

function resolveImport(fromAbs, spec) {
    const base = path.resolve(path.dirname(fromAbs), spec);
    for (const cand of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
        if (cand.endsWith('.ts') && fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
    }
    return null;
}

/** 從入口沿相對 import 收集重演範圍；回傳相對 root 的路徑（/ 分隔、排序） */
function collectScope(root, entries) {
    const seen = new Set();
    const stack = entries.map((e) => path.resolve(root, e));
    while (stack.length > 0) {
        const abs = stack.pop();
        if (seen.has(abs) || !fs.existsSync(abs)) continue;
        seen.add(abs);
        const text = fs.readFileSync(abs, 'utf8');
        for (const m of text.matchAll(IMPORT_RE)) {
            // 只型別的 import 不會在執行期載入，不必納入
            if (/^\s*(?:import|export)\s+type\b/.test(m[0])) continue;
            const next = resolveImport(abs, m[1] || m[2]);
            if (next && !seen.has(next)) stack.push(next);
        }
    }
    return [...seen].map((abs) => path.relative(root, abs).split(path.sep).join('/')).sort();
}

function readScope(root) {
    const file = root === path.resolve(__dirname, '..') ? SCOPE_FILE : path.join(root, 'tools_node/replay-scope.json');
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function runCheck(root) {
    const scope = readScope(root);
    const files = collectScope(root, scope.entries);
    const missing = scope.entries.filter((e) => !fs.existsSync(path.resolve(root, e)));
    const hits = missing.map((e) => `${e}: 入口檔不存在`);
    for (const f of files) {
        for (const h of scanSource(fs.readFileSync(path.join(root, f), 'utf8'))) hits.push(`${f}:${h.line} ${h.rule}`);
    }
    return { ok: hits.length === 0, files, hits };
}

module.exports = { scanSource, collectScope, runCheck };

if (require.main === module) {
    const root = path.resolve(__dirname, '..');
    const res = runCheck(root);
    if (res.ok) {
        console.log(`✓ 重演範圍決定性檢查通過：${res.files.length} 個檔案，沒有隱藏輸入或全域單例`);
        process.exit(0);
    }
    console.error(`✗ 重演範圍有 ${res.hits.length} 處禁用呼叫（SRV-14 第 8 章第 1 條）：`);
    for (const h of res.hits) console.error(`  ${h}`);
    console.error('修正：改由 ReplayContext／CommandRecord 傳入時間與種子；真的不影響結果的，同一行加 `// determinism-allow: <理由>`。');
    process.exit(1);
}
