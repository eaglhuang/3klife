#!/usr/bin/env node
// check-i18n-missing-keys.js — 掃 assets/scripts 的翻譯呼叫字面鍵，找出「四語任一語缺、且呼叫端無繁中後備字」的鍵。
//
// 規則：
//   - 語系鍵 = assets/resources/i18n/<locale>.json（總檔）＋ parts/<名稱>.<locale>.json（分檔）。
//   - 呼叫：t / _t / tr / _tr / tx 的第一個參數是單引號或雙引號字面鍵（含點號）。動態組字（樣板字串、變數）跳過。
//   - 後備字：tr／_tr／tx 的第二個參數是非空字串字面量（例：_tr('k', '虎符總覽')）；t／_t 的第二參數須含中文才算後備字。有後備字就不列。
//   - 程式內後備表（宣告名含 FALLBACK／PENDING／ZH 的物件字面量，值含中文）與樣板鍵 [`${K}suffix`] 也算已有後備字。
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
 * 依呼叫點所在的「翻譯輔助函式定義」推前綴：
 *   找呼叫點之前最近一個同名定義（const t = (…) => / private _t(…) / function t(…)），
 *   讀其定義本體（至多 400 字元）內的 `K + key` 或 `\`ns.${key}\`` 取前綴。
 * 定義不存在或讀不到前綴時回傳空字串（呼叫端鍵照原樣比對）。
 */
function prefixFor(src, callIndex, fname) {
    const defRe = new RegExp(
        `^[ \\t]*(?:export\\s+)?(?:const\\s+${fname}\\s*=|(?:(?:private|public|protected|static)\\s+)?${fname}\\s*\\([^\\n]*\\)\\s*(?::[^{\\n]*)?\\{|function\\s+${fname}\\s*\\()`,
        'gm',
    );
    // 先取呼叫點之前最近的定義；沒有則取之後第一個（類別方法常定義在呼叫端下方）
    let before = null;
    let after = null;
    let m;
    while ((m = defRe.exec(src)) !== null) {
        if (m.index < callIndex) before = m;
        else if (!after) after = m;
    }
    const def = before || after;
    if (!def) return '';
    // 定義本體：到第一個語句結尾（;）或區塊結尾（換行後的 }）為止，最多 400 字元
    const rest = src.slice(def.index, def.index + 400);
    const cut = rest.search(/;\s*\n|\n\s*\}/);
    const body = cut > 0 ? rest.slice(0, cut) : rest;
    const consts = {};
    for (const c of src.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*'([^'\n]*\.)'/g)) consts[c[1]] = c[2];
    const own = prefixInBody(body, consts);
    if (own) return own;
    // 一跳：輔助函式把 key 轉交給同檔另一個函式（如 academyTextOf / supportDeckText），取那個函式定義裡的前綴
    for (const h of body.matchAll(/\b([A-Za-z_$][\w$]*)\(\s*[\w.$]+\s*,\s*key\b/g)) {
        const fd = new RegExp(`^[ \\t]*(?:export\\s+)?(?:function\\s+${h[1]}\\s*\\(|const\\s+${h[1]}\\s*=)`, 'm').exec(src);
        if (!fd) continue;
        const r2 = src.slice(fd.index, fd.index + 400);
        const c2 = r2.search(/;\s*\n|\n\s*\}/);
        const p2 = prefixInBody(c2 > 0 ? r2.slice(0, c2) : r2, consts);
        if (p2) return p2;
    }
    return '';
}

/** 定義本體內的前綴：`K + key`（K 為字面常數）或 `` `ns.${key}` ``。 */
function prefixInBody(body, consts) {
    const plus = /\b([A-Za-z_$][\w$]*)\s*\+\s*key\b/.exec(body);
    if (plus && consts[plus[1]]) return consts[plus[1]];
    const tpl = /`([^`$\n]*\.)\$\{key\}`/.exec(body);
    return tpl ? tpl[1] : '';
}

/**
 * 收集程式內「繁中後備表」的鍵：宣告名含 FALLBACK／PENDING／ZH 的物件字面量裡，值含中文的 `'key': '…'` 項。
 * 這些鍵即使四語主檔缺，畫面仍會退回中文，視為已有後備字。
 */
function collectCodeFallbackKeys(scriptsDir) {
    const covered = new Set();
    for (const abs of walkTs(scriptsDir, [])) {
        const src = fs.readFileSync(abs, 'utf8');
        const fileConsts = {};
        for (const c of src.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*'([^'\n]*)'/g)) fileConsts[c[1]] = c[2];
        const declRe = /(?:const|let|var)\s+([A-Za-z_$][\w$]*(?:FALLBACK|PENDING|ZH)[\w$]*)\b[^=;]*=\s*\{/g;
        let d;
        while ((d = declRe.exec(src)) !== null) {
            const close = src.indexOf('\n};', d.index);
            const body = src.slice(d.index, close < 0 ? src.length : close);
            for (const e of body.matchAll(/['"]([\w.-]+)['"]\s*:\s*(['"`])([^'"`\n]*)\2/g)) {
                if (CJK_RE.test(e[3])) covered.add(e[1]);
            }
            // 樣板鍵：[`${K}title.intro`]: '…'，K 取檔內字面常數
            for (const e of body.matchAll(/\[`\$\{([A-Za-z_$][\w$]*)\}([\w.-]+)`\]\s*:\s*(['"`])([^'"`\n]*)\3/g)) {
                if (CJK_RE.test(e[4]) && fileConsts[e[1]] !== undefined) covered.add(fileConsts[e[1]] + e[2]);
            }
        }
    }
    return covered;
}

/** 掃描呼叫點：回傳 [{ key, candidates, file, line, hasFallback }] */
function collectCalls(scriptsDir) {
    const calls = [];
    for (const abs of walkTs(scriptsDir, [])) {
        const src = fs.readFileSync(abs, 'utf8');
        const rel = path.relative(ROOT, abs).split(path.sep).join('/');
        CALL_RE.lastIndex = 0;
        let m;
        while ((m = CALL_RE.exec(src)) !== null) {
            const raw = m[3];
            if (!KEY_RE.test(raw)) continue;
            const prefix = prefixFor(src, m.index, m[1]);
            const candidates = prefix && !raw.startsWith(prefix) ? [raw, prefix + raw] : [raw];
            const fallback = m[6];
            const line = src.slice(0, m.index).split('\n').length;
            // 物件方法呼叫（x.t(…)，非 this.）且前綴推不出：前綴由實作端注入，允許後備表以 ·.raw 結尾的鍵覆蓋
            const viaObject = /[\w$]\.(?!this\b)[\w$.]*\b_?t(?:r)?\(|[\w$]\.tx\(/.test(m[0]) && !/this\.[\w$]*_?t(?:r)?\(/.test(m[0]) && candidates.length === 1;
            calls.push({ key: candidates[candidates.length - 1], candidates, file: rel, line, viaObject, hasFallback: fallback !== undefined && (/^_?tr$|^tx$/.test(m[1]) ? fallback.length > 0 : CJK_RE.test(fallback)) });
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
    const codeFallback = collectCodeFallbackKeys(scriptsDir);
    for (const c of collectCalls(scriptsDir)) {
        if (c.hasFallback) continue;
        if (c.candidates.some((k) => codeFallback.has(k))) continue;
        if (c.viaObject && [...codeFallback].some((k) => k.endsWith('.' + c.key))) continue;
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

module.exports = { scan, baselineId, readBaseline, newMissing, writeBaseline, loadLocaleKeys, collectCalls, prefixFor, collectCodeFallbackKeys, BASELINE };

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
