'use strict';
// i18n 分檔讀取共用：i18n/parts/index.json 列出分檔名稱，每個名稱對應 parts/<名稱>.<語系>.json。
// 規則與 assets/scripts/core/systems/I18nPartsMerge.ts 一致：總檔優先，先到者優先，撞鍵回報衝突。
const fs = require('fs');
const path = require('path');

function readPartNames(i18nDir) {
    const indexFile = path.join(i18nDir, 'parts', 'index.json');
    if (!fs.existsSync(indexFile)) return [];
    const list = JSON.parse(fs.readFileSync(indexFile, 'utf8')).parts;
    return Array.isArray(list) ? list.filter((n) => typeof n === 'string') : [];
}

/** 回傳 { parts: [{name, file, strings|null}], conflicts: [{key, part}] }；strings 為 null 代表缺檔 */
function readLocaleParts(i18nDir, locale, baseKeys) {
    const seen = new Set(baseKeys || []);
    const parts = [];
    const conflicts = [];
    for (const name of readPartNames(i18nDir)) {
        const file = path.join(i18nDir, 'parts', `${name}.${locale}.json`);
        if (!fs.existsSync(file)) { parts.push({ name, file, strings: null }); continue; }
        const strings = JSON.parse(fs.readFileSync(file, 'utf8'));
        for (const key of Object.keys(strings)) {
            if (seen.has(key)) conflicts.push({ key, part: name });
            else seen.add(key);
        }
        parts.push({ name, file, strings });
    }
    return { parts, conflicts };
}

/** 總檔字串表 + 分檔（總檔優先）合併後的新物件 */
function mergeLocaleStrings(i18nDir, locale, baseStrings) {
    const merged = { ...baseStrings };
    for (const part of readLocaleParts(i18nDir, locale, Object.keys(baseStrings)).parts) {
        if (!part.strings) continue;
        for (const key of Object.keys(part.strings)) {
            if (!(key in merged)) merged[key] = part.strings[key];
        }
    }
    return merged;
}

module.exports = { readPartNames, readLocaleParts, mergeLocaleStrings };
