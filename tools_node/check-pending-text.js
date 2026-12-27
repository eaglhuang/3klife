#!/usr/bin/env node
/**
 * check-pending-text.js — 打包前檢查：任何翻譯或內建中文退路還是「待寫」就失敗。
 *
 * 用法：npm run check:pending-text（或 node tools_node/check-pending-text.js [--root <專案目錄>]）
 * release-web-build.js 與 build-web.js 會自動跑。
 *
 * 明列放行名單 tools_node/pending-text-allowlist.json（預設空白）：
 *   { "entries": [ { "key": "翻譯鍵", "switch": { "file": "assets/resources/data/x.json", "path": "enabled" }, "reason": "為什麼可以先出包" } ] }
 *   只放行這個鍵在翻譯表／申請檔裡的「待寫」（程式字串與資料檔內文不放行），畫面照樣不顯示。
 *   switch 指向功能開關：值是 false 才放行，開了（或讀不到、不是布林）就失敗。
 *   鍵已不含待寫或不存在只警告。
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
const ALLOWLIST = 'tools_node/pending-text-allowlist.json';
/** 這些目錄的字串才有「翻譯鍵」可列名單 */
const KEYED_DIRS = ['assets/resources/i18n', 'i18n-src', 'i18n-requests'];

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

/** 回報的鍵：翻譯表用鍵名；申請檔的列用它的 key 欄；其他資料用路徑。id＝翻譯鍵（沒有就是 null） */
function scanJson(value, trail, file, hits, ids, rowKey) {
    if (typeof value === 'string') {
        const id = KEYED_DIRS.some((dir) => file.startsWith(`${dir}/`)) ? rowKey || trail.replace(/^translations\.[\w-]+\./, '') : null;
        if (id) ids.add(id);
        if (PENDING_TEXT_PATTERN.test(value)) hits.push({ file, key: trail, text: value, id });
    } else if (value && typeof value === 'object') {
        const row = typeof value.key === 'string' && typeof value.zhTW === 'string' ? value.key : null;
        for (const [k, v] of Object.entries(value)) {
            // 申請列的 note／screen 是給譯者看的說明，不是顯示文字
            if (row && k !== 'zhTW') continue;
            scanJson(v, row || (trail ? `${trail}.${k}` : k), file, hits, ids, row || rowKey);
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

/** 不看名單的全部結果 */
function findPendingText(root, ids = new Set()) {
    const hits = [];
    for (const dir of JSON_DIRS) {
        for (const file of listFiles(root, dir, '.json')) {
            if (file.endsWith('.schema.json') || path.basename(file).startsWith('_')) continue;
            let doc;
            try { doc = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')); } catch (error) {
                hits.push({ file, key: '(JSON 讀不出)', text: error.message });
                continue;
            }
            scanJson(doc, '', file, hits, ids, null);
        }
    }
    for (const file of listFiles(root, CODE_DIR, '.ts')) scanCode(root, file, hits);
    return hits;
}

/** 開關現在的值；讀不到回 undefined */
function readSwitch(root, spec) {
    try {
        const doc = JSON.parse(fs.readFileSync(path.join(root, spec.file), 'utf8'));
        return spec.path.split('.').reduce((node, part) => node[part], doc);
    } catch {
        return undefined;
    }
}

/** 套用放行名單。errors＝名單本身不合格或開關已開；warnings＝名單過期 */
function checkPendingText(root) {
    const ids = new Set();
    const all = findPendingText(root, ids);
    const errors = [];
    const warnings = [];
    let entries = [];
    const listFile = path.join(root, ALLOWLIST);
    if (fs.existsSync(listFile)) {
        try {
            entries = JSON.parse(fs.readFileSync(listFile, 'utf8')).entries;
            if (!Array.isArray(entries)) throw new Error('缺 entries 陣列');
        } catch (error) {
            errors.push(`名單讀不出：${error.message}`);
            entries = [];
        }
    }
    const allowed = new Set();
    for (const entry of entries) {
        const spec = entry && entry.switch;
        if (!entry || typeof entry.key !== 'string' || !entry.key || !spec || typeof spec.file !== 'string' || typeof spec.path !== 'string') {
            errors.push(`名單項缺 key 或 switch.file／switch.path：${JSON.stringify(entry)}`);
            continue;
        }
        const value = readSwitch(root, spec);
        if (value !== false) {
            errors.push(value === true
                ? `${entry.key}：功能開關 ${spec.file} ${spec.path} 已開，寫好文字並移出名單`
                : `${entry.key}：功能開關 ${spec.file} ${spec.path} 讀不到或不是布林`);
            continue;
        }
        if (all.some((hit) => hit.id === entry.key)) allowed.add(entry.key);
        else warnings.push(`${entry.key}：${ids.has(entry.key) ? '已不含「待寫」' : '鍵不存在'}，請移出名單`);
    }
    return { hits: all.filter((hit) => !allowed.has(hit.id)), allowed: [...allowed], errors, warnings };
}

function main(argv) {
    const at = argv.indexOf('--root');
    const root = at >= 0 && argv[at + 1] ? path.resolve(argv[at + 1]) : path.resolve(__dirname, '..');
    const { hits, allowed, errors, warnings } = checkPendingText(root);
    warnings.forEach((warning) => console.warn(`[pending-text] 警告：${warning}`));
    hits.forEach((hit) => console.error(`[pending-text] ${hit.file} ${hit.key}：${hit.text}`));
    errors.forEach((error) => console.error(`[pending-text] 名單：${error}`));
    if (hits.length > 0 || errors.length > 0) {
        console.error(`[pending-text] 失敗：${hits.length} 處仍是「待寫」，名單問題 ${errors.length} 項`);
        return 1;
    }
    console.log(allowed.length > 0 ? `[pending-text] OK（名單放行 ${allowed.join('、')}）` : '[pending-text] OK');
    return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { findPendingText, checkPendingText, PENDING_TEXT_PATTERN };
