#!/usr/bin/env node
// check-i18n-missing-keys.js — 掃 assets/scripts 的翻譯呼叫字面鍵，找出「四語任一語缺、且呼叫端無繁中後備字」的鍵。
//
// 規則：
//   - 語系鍵 = assets/resources/i18n/<locale>.json（總檔）＋ parts/<名稱>.<locale>.json（分檔）。
//   - 呼叫：t / _t / tr / _tr / tx 的第一個參數是單引號或雙引號字面鍵（含點號）。動態組字（樣板字串、變數）跳過。
//   - 後備字：呼叫第二個參數是含中文的字串字面量（例：_tr('k', '虎符總覽')）。有後備字就不列。
//   - 輸出 { key, file, line, group }；group 為 battle（戰場／出征編制／虎符）或 other。
//
// 用法：
//   node tools_node/check-i18n-missing-keys.js            列清單（文字）
//   node tools_node/check-i18n-missing-keys.js --json     列清單（JSON）
//   node tools_node/check-i18n-missing-keys.js --write-baseline   寫入 tools_node/i18n-missing-keys-baseline.json
//
// 守門測試 tests/I18nMissingKeys.test.ts 只在「新增缺鍵」時失敗（對照基準檔）。

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets', 'resources', 'i18n');
const PARTS_DIR = path.join(I18N_DIR, 'parts');
const SCRIPTS_DIR = path.join(ROOT, 'assets', 'scripts');
const BASELINE = path.join(__dirname, 'i18n-missing-keys-baseline.json');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const CJK_RE = /[㐀-鿿豈-﫿]/;
const CALL_RE = /(?:^|[^\w$.])(?:[\w$]+\.)?(_?t|_?tr|tx)\(\s*(['"])([^'"\n]+)\2(\s*,\s*(['"])([^'"\n]*)\5)?/g;
const KEY_RE = /^[A-Za-z][\w-]*(\.[\w-]+)+$/;
const BATTLE_RE = /battle|sortie|tally|tiger|虎符|出征|戰場/i;

/** 讀取某語系全部鍵（總檔優先、分檔補入）。 */
function loadLocaleKeys(locale) {
    const keys = new Set();
    const mainFile = path.join(I18N_DIR, `${locale}.json`);
    if (fs.existsSync(mainFile)) {
        for (const k of Object.keys(JSON.parse(fs.readFileSync(mainFile, 'utf8')))) keys.add(k);
    }
    const suffix = `.${locale}.json`;
    if (fs.existsSync(PARTS_DIR)) {
        for (const file of fs.readdirSync(PARTS_DIR).sort()) {
            if (!file.endsWith(suffix)) continue;
            for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(PARTS_DIR, file), 'utf8')))) keys.add(k);
        }
    }
    return keys;
}

function walkTs(dir, out) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) walkTs(p, out);
        else if (ent.isFile() && ent.name.endsWith('.ts') && !ent.name.endsWith('.d.ts')) out.push(p);
    }
    return out;
}

/**
 * 檔內翻譯輔助函式若會自動加命名空間（如 `K + key`、`` `ui.domestic.${key}` ``），回傳該前綴；
 * 找不到或有多個不同前綴時回傳空字串（呼叫端鍵照原樣比對）。
 */
function findHelperPrefix(src) {
    const found = new Set();
    const consts = {};
    for (const m of src.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*'([^'\n]*\.)'/g)) consts[m[1]] = m[2];
    for (const m of src.matchAll(/\b([A-Za-z_$][\w$]*)\s*\+\s*key\b/g)) {
        if (consts[m[1]]) found.add(consts[m[1]]);
    }
    for (const m of src.matchAll(/`([^`$\n]*\.)\$\{key\}`/g)) found.add(m[1]);
    return found.size === 1 ? [...found][0] : '';
}

/** 掃描呼叫點：回傳 [{ key, file(相對路徑，/ 分隔), line, hasFallback }] */
function collectCalls(scriptsDir) {
    const calls = [];
    for (const abs of walkTs(scriptsDir, [])) {
        const src = fs.readFileSync(abs, 'utf8');
        const rel = path.relative(ROOT, abs).split(path.sep).join('/');
        const prefix = findHelperPrefix(src);
        CALL_RE.lastIndex = 0;
        let m;
        while ((m = CALL_RE.exec(src)) !== null) {
            const raw = m[3];
            if (!KEY_RE.test(raw)) continue;
            const candidates = prefix && !raw.startsWith(prefix) ? [raw, prefix + raw] : [raw];
            const fallback = m[6];
            const line = src.slice(0, m.index).split('\n').length;
            calls.push({ key: candidates[candidates.length - 1], candidates, file: rel, line, hasFallback: fallback !== undefined && CJK_RE.test(fallback) });
        }
    }
    return calls;
}

/** 主流程：回傳缺鍵清單（每個呼叫點一筆，已排序）。 */
function scan(opts = {}) {
    const scriptsDir = opts.scriptsDir || SCRIPTS_DIR;
    const sets = LOCALES.map((l) => loadLocaleKeys(l));
    const missingIn = (key) => LOCALES.filter((_, i) => !sets[i].has(key));
    const out = [];
    for (const c of collectCalls(scriptsDir)) {
        if (c.hasFallback) continue;
        // 任一候選鍵（原字面 或 加前綴後）四語齊全即視為已有譯文
        const cover = c.candidates.map((k) => missingIn(k));
        if (cover.some((miss) => miss.length === 0)) continue;
        const miss = cover[cover.length - 1];
        out.push({
            key: c.key,
            file: c.file,
            line: c.line,
            missingLocales: miss,
            group: BATTLE_RE.test(c.key) ? 'battle' : 'other',
        });
    }
    out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
    return out;
}

/** 基準鍵值：key|file（不含行號，行號漂移不影響守門）。 */
function baselineId(entry) {
    return `${entry.key}|${entry.file}`;
}

function readBaseline(file = BASELINE) {
    if (!fs.existsSync(file)) return new Set();
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return new Set(data.entries);
}

/** 回傳不在基準檔中的新增缺鍵。 */
function newMissing(entries, baseline) {
    return entries.filter((e) => !baseline.has(baselineId(e)));
}

function writeBaseline(entries, file = BASELINE) {
    const ids = [...new Set(entries.map(baselineId))].sort();
    const body = { _note: '現況缺鍵基準（key|file）；守門測試只擋新增。補了翻譯或後備字後請重寫基準。', entries: ids };
    fs.writeFileSync(file, JSON.stringify(body, null, 2) + '\n', 'utf8');
    return ids.length;
}

module.exports = { scan, baselineId, readBaseline, newMissing, writeBaseline, loadLocaleKeys, collectCalls, BASELINE };

if (require.main === module) {
    const args = process.argv.slice(2);
    const entries = scan();
    if (args.includes('--write-baseline')) {
        const n = writeBaseline(entries);
        console.log(`baseline written: ${n} entries -> ${BASELINE}`);
    } else if (args.includes('--json')) {
        console.log(JSON.stringify(entries, null, 2));
    } else {
        for (const e of entries) console.log(`[${e.group}] ${e.key}  ${e.file}:${e.line}  missing=${e.missingLocales.join(',')}`);
        console.log(`total: ${entries.length}`);
    }
}
