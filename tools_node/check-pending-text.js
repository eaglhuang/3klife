#!/usr/bin/env node
/**
 * check-pending-text.js — 打包前檢查：任何翻譯或內建中文退路還是「待寫」就失敗。
 *
 * 用法：npm run check:pending-text（或 node tools_node/check-pending-text.js [--root <專案目錄>]）
 * release-web-build.js 與 build-web.js 會自動跑。
 *
 * 掃：assets/resources/i18n（含 parts）、i18n-src、i18n-requests、assets/resources/data 的字串值，
 *     以及 assets/scripts 的字串字面值（註解不算）。
 */
'use strict';

const fs = require('fs');
const path = require('path');

/** 與 core/systems/LocaleFallback.ts 的 PENDING_TEXT_PATTERN 相同（測試比對）；「待寫回」是正常用語 */
const PENDING_TEXT_PATTERN = /待[寫写](?!回)/;

const JSON_DIRS = ['assets/resources/i18n', 'i18n-src', 'i18n-requests', 'assets/resources/data'];
const CODE_DIR = 'assets/scripts';

function listFiles(root, dir, ext) {
    const base = path.join(root, dir);
    if (!fs.existsSync(base)) return [];
    const out = [];
    for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) out.push(...listFiles(root, rel, ext));
        else if (entry.name.endsWith(ext)) out.push(rel);
    }
    return out.sort();
}

/** 回報的鍵：翻譯表用鍵名；申請檔的列用它的 key 欄；其他資料用路徑 */
function scanJson(value, trail, file, hits) {
    if (typeof value === 'string') {
        if (PENDING_TEXT_PATTERN.test(value)) hits.push({ file, key: trail, text: value });
    } else if (value && typeof value === 'object') {
        const row = typeof value.key === 'string' && typeof value.zhTW === 'string' ? value.key : null;
        for (const [k, v] of Object.entries(value)) {
            // 申請列的 note／screen 是給譯者看的說明，不是顯示文字
            if (row && k !== 'zhTW') continue;
            scanJson(v, row || (trail ? `${trail}.${k}` : k), file, hits);
        }
    }
}

function scanCode(root, file, hits) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    if (!PENDING_TEXT_PATTERN.test(source)) return;
    const ts = require('typescript');
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const visit = (node) => {
        const literal = ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
        if (literal && PENDING_TEXT_PATTERN.test(node.text)) {
            const line = tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;
            hits.push({ file, key: `第 ${line} 行`, text: node.text });
        }
        ts.forEachChild(node, visit);
    };
    visit(tree);
}

/** @returns {{file: string, key: string, text: string}[]} */
function findPendingText(root) {
    const hits = [];
    for (const dir of JSON_DIRS) {
        for (const file of listFiles(root, dir, '.json')) {
            if (file.endsWith('.schema.json') || path.basename(file).startsWith('_')) continue;
            let doc;
            try { doc = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')); } catch (error) {
                hits.push({ file, key: '(JSON 讀不出)', text: error.message });
                continue;
            }
            scanJson(doc, '', file, hits);
        }
    }
    for (const file of listFiles(root, CODE_DIR, '.ts')) scanCode(root, file, hits);
    return hits;
}

function main(argv) {
    const at = argv.indexOf('--root');
    const root = at >= 0 && argv[at + 1] ? path.resolve(argv[at + 1]) : path.resolve(__dirname, '..');
    const hits = findPendingText(root);
    hits.forEach((hit) => console.error(`[pending-text] ${hit.file} ${hit.key}：${hit.text}`));
    if (hits.length > 0) {
        console.error(`[pending-text] 失敗：${hits.length} 處仍是「待寫」`);
        return 1;
    }
    console.log('[pending-text] OK');
    return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { findPendingText, PENDING_TEXT_PATTERN };
