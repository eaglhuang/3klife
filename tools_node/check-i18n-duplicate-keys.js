#!/usr/bin/env node
// check-i18n-duplicate-keys.js
// 檢查四語系字串 JSON（assets/resources/i18n/*.json）是否有重複鍵。
// 執行期 JSON.parse 會靜默取最後一個值，重複鍵會讓維護者以為兩處都生效，故一律失敗。
//
// 用法：node tools_node/check-i18n-duplicate-keys.js
// 結束碼：有重複鍵 exit(1)。

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets', 'resources', 'i18n');

// 找出文本中重複的鍵（只看頂層扁平物件的 `  "key": value` 行，與 i18n JSON 格式一致）。
// 回傳 [{ key, lines: [行號...] }]
function findDuplicateKeys(text) {
    const KEY_RE = /^ {2}"((?:[^"\\]|\\.)*)"\s*:/;
    const seen = new Map();
    text.split(/\r?\n/).forEach((line, idx) => {
        const m = line.match(KEY_RE);
        if (!m) return;
        const key = JSON.parse(`"${m[1]}"`);
        if (!seen.has(key)) seen.set(key, []);
        seen.get(key).push(idx + 1);
    });
    return [...seen.entries()]
        .filter(([, lines]) => lines.length > 1)
        .map(([key, lines]) => ({ key, lines }));
}

function listLocaleFiles(dir) {
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
}

function main() {
    let failed = 0;
    for (const file of listLocaleFiles(I18N_DIR)) {
        const dups = findDuplicateKeys(fs.readFileSync(path.join(I18N_DIR, file), 'utf8'));
        for (const { key, lines } of dups) {
            failed++;
            console.error(`[i18n-dup] ${file}: 鍵 "${key}" 重複於行 ${lines.join(', ')}`);
        }
    }
    if (failed > 0) {
        console.error(`[i18n-dup] 共 ${failed} 個重複鍵，請刪除多餘的一份（保留實際生效的值）。`);
        process.exit(1);
    }
    console.log('[i18n-dup] 四語系字串無重複鍵。');
}

if (require.main === module) main();

module.exports = { findDuplicateKeys };
