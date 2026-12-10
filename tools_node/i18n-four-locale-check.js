#!/usr/bin/env node
// i18n-four-locale-check.js
// 四語系（zh-TW 基準、zh-CN、en、ja）字串鍵比對工具。
//
// 用法：
//   node tools_node/i18n-four-locale-check.js                      # 全部缺鍵與異常值
//   node tools_node/i18n-four-locale-check.js --since 2026-12-05    # 只列該日期後新增（zh-TW 新增鍵）的缺漏
//   node tools_node/i18n-four-locale-check.js --json               # 輸出 JSON（給其他工具接）
//   node tools_node/i18n-four-locale-check.js --strict             # 有缺鍵或空值時 exit 1
//
// 資料來源與 runtime 一致（I18nSystem.ts）：
//   總檔 assets/resources/i18n/<locale>.json（優先）＋ 分檔 assets/resources/i18n/parts/<名稱>.<locale>.json（全部，不看 index.json）。
//   以 "_" 開頭的鍵（例如 _comment）不納入比對。
//
// 檢查項目：
//   missing      zh-TW 有、該語系完全沒有的鍵
//   empty        該語系值為空字串或只有空白
//   cjkInEn      en 值仍含中文字（未譯佔位）
//   sameAsZhTW   ja 值與 zh-TW 完全相同且含中文字（僅列為需人工確認，不計入失敗；日文漢字詞常與繁中相同）
//   simplifiedHint  zh-CN 值與 zh-TW 完全相同（僅提示，不計入失敗；可能本來就同字）

'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets', 'resources', 'i18n');
const PARTS_DIR = path.join(I18N_DIR, 'parts');
const BASE = 'zh-TW';
const OTHERS = ['zh-CN', 'en', 'ja'];
const CJK_RE = /[㐀-鿿豈-﫿]/;

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const strict = args.includes('--strict');
const sinceIdx = args.indexOf('--since');
const since = sinceIdx >= 0 ? args[sinceIdx + 1] : null;

if (args.includes('--help')) {
    console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 22).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    process.exit(0);
}

/** 讀取某語系的全部鍵：{ map: Map<key, {value, source}>, conflicts: [{key, source}] } */
function loadLocale(locale) {
    const map = new Map();
    const conflicts = [];
    const put = (key, value, source) => {
        if (key.startsWith('_')) return;
        if (map.has(key)) { conflicts.push({ key, source }); return; }
        map.set(key, { value, source });
    };
    const mainFile = path.join(I18N_DIR, `${locale}.json`);
    if (fs.existsSync(mainFile)) {
        const obj = JSON.parse(fs.readFileSync(mainFile, 'utf8'));
        for (const key of Object.keys(obj)) put(key, obj[key], 'main');
    }
    const suffix = `.${locale}.json`;
    if (fs.existsSync(PARTS_DIR)) {
        for (const file of fs.readdirSync(PARTS_DIR).sort()) {
            if (!file.endsWith(suffix)) continue;
            const name = file.slice(0, -suffix.length);
            const obj = JSON.parse(fs.readFileSync(path.join(PARTS_DIR, file), 'utf8'));
            for (const key of Object.keys(obj)) put(key, obj[key], `parts/${name}`);
        }
    }
    return { map, conflicts };
}

/**
 * 找出 zh-TW 鍵的「新增 commit」：--since 之後 zh-TW 相關檔案新增了該鍵的日期。
 * 回傳 Map<key, {hash, date, subject}>；git 不可用或無 since 時回傳 null。
 */
function keysAddedSince(date) {
    let out;
    try {
        out = cp.execFileSync('git', [
            '-C', ROOT, 'log', `--since=${date}`, '-p', '--date=short',
            '--format=@@COMMIT %H %ad %s', '--', 'assets/resources/i18n/zh-TW.json', 'assets/resources/i18n/parts',
        ], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
    } catch (err) {
        console.error(`[i18n-four-locale-check] git log 失敗，略過 --since 過濾：${err.message}`);
        return null;
    }
    const added = new Map();
    let commit = null;
    for (const line of out.split('\n')) {
        if (line.startsWith('@@COMMIT ')) {
            const [, hash, date2, ...rest] = line.split(' ');
            commit = { hash: hash.slice(0, 9), date: date2, subject: rest.join(' ') };
            continue;
        }
        const m = /^\+\s*"((?:[^"\\]|\\.)+)"\s*:/.exec(line);
        if (m && commit && !added.has(m[1])) added.set(m[1], commit);
    }
    return added;
}

function main() {
    const loaded = {};
    for (const locale of [BASE, ...OTHERS]) loaded[locale] = loadLocale(locale);
    const base = loaded[BASE].map;

    const report = { base: BASE, baseKeyCount: base.size, locales: {}, sinceFilter: since, notes: [] };
    for (const locale of OTHERS) {
        report.locales[locale] = { keyCount: loaded[locale].map.size, missing: [], empty: [], cjkInEn: [], sameAsZhTW: [], simplifiedHint: [], conflicts: loaded[locale].conflicts };
    }
    if (loaded[BASE].conflicts.length) report.notes.push(`${BASE} 撞鍵 ${loaded[BASE].conflicts.length} 筆（總檔優先，後到者被忽略）`);

    for (const locale of OTHERS) {
        const target = report.locales[locale];
        for (const [key, b] of base) {
            const entry = loaded[locale].map.get(key);
            if (!entry) { target.missing.push({ key, source: b.source, baseValue: b.value }); continue; }
            const v = entry.value;
            if (typeof v !== 'string') continue;
            if (v.trim() === '') { target.empty.push({ key, source: entry.source }); continue; }
            const bv = typeof b.value === 'string' ? b.value : '';
            if (locale === 'en' && CJK_RE.test(v)) target.cjkInEn.push({ key, source: entry.source, value: v });
            if (locale === 'ja' && v === bv && CJK_RE.test(v)) target.sameAsZhTW.push({ key, source: entry.source, value: v });
            if (locale === 'zh-CN' && v === bv && CJK_RE.test(v)) target.simplifiedHint.push({ key, source: entry.source, value: v });
        }
    }

    if (since) {
        const added = keysAddedSince(since);
        if (added) {
            for (const locale of OTHERS) {
                const t = report.locales[locale];
                const keep = (item) => added.has(item.key);
                t.missing = t.missing.filter(keep).map((i) => ({ ...i, addedIn: added.get(i.key) }));
                t.empty = t.empty.filter(keep);
                t.cjkInEn = t.cjkInEn.filter(keep);
                t.sameAsZhTW = t.sameAsZhTW.filter(keep);
                t.simplifiedHint = t.simplifiedHint.filter(keep);
            }
        }
    }

    // 失敗項：缺鍵、空值、en 含中文。ja 同繁中僅列為「需人工確認」（日文漢字詞與繁中相同很常見，例如「無敵」「洛陽」）。
    const failures = OTHERS.reduce((n, l) => {
        const t = report.locales[l];
        return n + t.missing.length + t.empty.length + t.cjkInEn.length;
    }, 0);
    report.failures = failures;

    if (asJson) {
        console.log(JSON.stringify(report, null, 2));
    } else {
        console.log(`基準 ${BASE}：${report.baseKeyCount} 鍵${since ? `（只看 ${since} 後新增）` : ''}`);
        for (const locale of OTHERS) {
            const t = report.locales[locale];
            console.log(`\n[${locale}] 共 ${t.keyCount} 鍵`);
            console.log(`  缺鍵 ${t.missing.length}｜空值 ${t.empty.length}｜en 含中文 ${t.cjkInEn.length}｜ja 同繁中（待確認）${t.sameAsZhTW.length}｜zh-CN 同繁中（提示）${t.simplifiedHint.length}`);
            for (const m of t.missing.slice(0, 200)) console.log(`  - 缺 ${m.key}  (${m.source}${m.addedIn ? `, ${m.addedIn.hash} ${m.addedIn.date}` : ''})`);
            for (const m of t.empty) console.log(`  - 空值 ${m.key} (${m.source})`);
            for (const m of t.cjkInEn) console.log(`  - en 含中文 ${m.key} (${m.source}): ${m.value}`);
            for (const m of t.sameAsZhTW) console.log(`  - ja 待確認 ${m.key} (${m.source}): ${m.value}`);
        }
        for (const n of report.notes) console.log(`\n註：${n}`);
        console.log(`\n失敗項合計 ${failures}`);
    }

    if (strict && failures > 0) process.exit(1);
}

main();
