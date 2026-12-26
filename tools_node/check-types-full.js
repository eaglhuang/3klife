#!/usr/bin/env node
'use strict';
/**
 * check-types-full：全專案型別檢查（assets/scripts 全部 .ts），只擋「比基準多出來」的錯誤。
 *
 * 用法：node tools_node/check-types-full.js            檢查；有新錯誤就列出並以 1 結束
 *       node tools_node/check-types-full.js --update   修掉舊錯後重寫基準
 *
 * 沿用 tsconfig.cc-check.json（cc 型別用倉庫內的 @cocos/creator-types），另加
 * --resolveJsonModule（否則 400 多筆 JSON 匯入假錯）與 --strictNullChecks（否則聯合型別不收窄的假錯）。
 * 基準以「檔案｜錯誤碼｜訊息」計數，不含行號，改檔平移不會誤報。
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const baselineFile = path.join(__dirname, 'types-full-baseline.json');
const tsc = require.resolve('typescript/bin/tsc', { paths: [root] });
const run = spawnSync(process.execPath, [tsc, '-p', 'tsconfig.cc-check.json', '--noEmit', '--pretty', 'false',
    '--resolveJsonModule', '--strictNullChecks'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const found = {};
const lines = {};
for (const line of `${run.stdout}${run.stderr}`.split(/\r?\n/)) {
    const m = /^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(line) || /^()()error (TS\d+): (.*)$/.exec(line);
    if (!m) continue;
    const key = `${m[1].replace(/\\/g, '/')}|${m[3]}|${m[4]}`;
    found[key] = (found[key] || 0) + 1;
    (lines[key] = lines[key] || []).push(line);
}
const total = Object.values(found).reduce((a, b) => a + b, 0);
// 語法／設定錯會讓 tsc 跳過語意檢查，這時的結果不能拿來比對或寫基準
const broken = Object.keys(found).filter((k) => /\|TS(1\d{3}|2688|5\d{3}|6\d{3}|18003)\|/.test(k));
if (run.error || run.signal || broken.length || (run.status !== 0 && total === 0)) {
    console.error('tsc 沒有正常跑完：', run.error || run.signal || broken.join('\n') || run.stdout || run.stderr);
    process.exit(2);
}

if (process.argv.includes('--update')) {
    const sorted = Object.fromEntries(Object.keys(found).sort().map((k) => [k, found[k]]));
    fs.writeFileSync(baselineFile, `${JSON.stringify(sorted, null, 2)}\n`);
    console.log(`基準已寫入：${total} 筆`);
    process.exit(0);
}

const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
const added = Object.keys(found).filter((k) => found[k] > (baseline[k] || 0));
const gone = Object.keys(baseline).filter((k) => baseline[k] > (found[k] || 0));
if (added.length) {
    console.error(`新增的型別錯誤 ${added.length} 類：`);
    for (const k of added) for (const line of lines[k]) console.error(`  ${line}`);
    process.exit(1);
}
console.log(`全專案型別檢查通過：${total} 筆皆在基準內${gone.length ? `（有 ${gone.length} 類已修掉，可用 --update 收緊基準）` : ''}`);
