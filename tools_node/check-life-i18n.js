#!/usr/bin/env node
// check-life-i18n.js
// 生活圈相關鍵的四語系完整性檢查（zh-TW / zh-CN / en / ja）。
//
// 用法：
//   node tools_node/check-life-i18n.js [--json]
//
// 檢查項目（只針對 LIFE_SCOPE_PREFIXES 內的鍵）：
//   1. missing      任一語系缺鍵（以四語系聯集為準）
//   2. untranslated en 值與 zh-TW 相同且含中文字；ja 同理，但已人工確認的同形鍵
//                   列於 tools_node/data/life-i18n-ja-same-as-zh.json 可豁免
//   3. placeholder  佔位符（{0}、{name}、%d、%s）與 zh-TW 不一致
//   4. forbidden    玩家可見文字含「AI」「系統」等字樣
//   5. script-mix  zh-TW 出現簡體字、zh-CN 出現繁體字（只比對常見字對照表）
//
// 有任一問題即 exit 1。測試見 tools_node/test/life-i18n-completeness.test.js。

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets', 'resources', 'i18n');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const JA_SAME_ALLOW_FILE = path.join(__dirname, 'data', 'life-i18n-ja-same-as-zh.json');

// 生活圈相關鍵 prefix（以 zh-TW 實際鍵名為準）
const LIFE_SCOPE_PREFIXES = [
    'life.',
    'ui.listing.',
    'ui.guide.',
    'ui.payroll.',
    'ui.treasury.',
    'ui.glossary.',
    'ui.cityHub.',
    'ui.insight.',
    'ui.governor.',
    'todayThree.',
];

// 簡繁對照：trad 只會出現在繁體；simp 只會出現在簡體（已排除兩岸共用的歧義字）
const SIMP_TRAD_PAIRS = [
    ['这', '這'], ['个', '個'], ['们', '們'], ['来', '來'], ['说', '說'], ['为', '為'],
    ['会', '會'], ['还', '還'], ['时', '時'], ['间', '間'], ['过', '過'], ['对', '對'],
    ['业', '業'], ['点', '點'], ['开', '開'], ['关', '關'], ['发', '發'], ['门', '門'],
    ['问', '問'], ['资', '資'], ['经', '經'], ['号', '號'], ['体', '體'], ['钱', '錢'],
    ['处', '處'], ['将', '將'], ['应', '應'], ['让', '讓'], ['价', '價'], ['听', '聽'],
    ['见', '見'], ['义', '義'], ['数', '數'], ['万', '萬'], ['与', '與'], ['车', '車'],
    ['长', '長'], ['东', '東'], ['种', '種'], ['录', '錄'], ['无', '無'], ['网', '網'],
    ['图', '圖'], ['务', '務'], ['梦', '夢'], ['压', '壓'], ['验', '驗'], ['药', '藥'],
    ['试', '試'], ['语', '語'], ['读', '讀'], ['买', '買'], ['卖', '賣'], ['货', '貨'],
    ['进', '進'], ['选', '選'], ['游', '遊'], ['运', '運'], ['达', '達'], ['远', '遠'],
    ['错', '錯'], ['气', '氣'], ['强', '強'], ['红', '紅'], ['纸', '紙'], ['级', '級'],
    ['给', '給'], ['结', '結'], ['统', '統'], ['组', '組'], ['约', '約'], ['续', '續'],
    ['线', '線'], ['练', '練'], ['习', '習'], ['联', '聯'], ['脑', '腦'], ['旧', '舊'],
    ['节', '節'], ['艺', '藝'], ['补', '補'], ['复', '複'], ['制', '製'], ['场', '場'],
    ['头', '頭'], ['从', '從'], ['观', '觀'], ['书', '書'], ['专', '專'], ['员', '員'],
    ['师', '師'], ['吗', '嗎'], ['请', '請'], ['乐', '樂'], ['齐', '齊'], ['宝', '寶'],
    ['爱', '愛'], ['欢', '歡'], ['战', '戰'], ['视', '視'], ['报', '報'], ['边', '邊'],
    ['归', '歸'], ['历', '歷'], ['灵', '靈'], ['龙', '龍'], ['马', '馬'], ['农', '農'],
    ['声', '聲'], ['实', '實'], ['术', '術'], ['团', '團'], ['围', '圍'], ['园', '園'],
    ['写', '寫'], ['饭', '飯'], ['贵', '貴'], ['钟', '鐘'], ['铺', '鋪'], ['仓', '倉'],
    ['库', '庫'], ['们', '們'], ['厂', '廠'], ['币', '幣'], ['盐', '鹽'], ['页', '頁'],
];
const SIMP_CHARS = SIMP_TRAD_PAIRS.map(p => p[0]).join('');
const TRAD_CHARS = SIMP_TRAD_PAIRS.map(p => p[1]).join('');
const SIMP_RE = new RegExp(`[${SIMP_CHARS}]`);
const TRAD_RE = new RegExp(`[${TRAD_CHARS}]`);
const CJK_RE = /\p{Script=Han}/u;
const PLACEHOLDER_RE = /\{[^{}]*\}|%[sd]/g;
const FORBIDDEN = {
    'zh-TW': [/AI/, /系統/],
    'zh-CN': [/AI/, /系统|系統/],
    en: [/\bAI\b/, /\bsystem\b/i],
    ja: [/AI/, /システム/],
};

function inScope(key) {
    return LIFE_SCOPE_PREFIXES.some(p => key.startsWith(p));
}

function loadLocales(dir = I18N_DIR) {
    const out = {};
    for (const loc of LOCALES) {
        const raw = fs.readFileSync(path.join(dir, `${loc}.json`), 'utf8').replace(/^﻿/, '');
        out[loc] = JSON.parse(raw);
    }
    return out;
}

function placeholdersOf(value) {
    return (String(value).match(PLACEHOLDER_RE) || []).slice().sort().join('|');
}

/**
 * 純函式：給定四語系物件，回傳問題陣列 [{ check, locale, key, detail }]。
 * @param {Record<string, Record<string,string>>} locales
 * @param {{ scope?: (key:string)=>boolean }} [opts]
 */
function loadJaSameAllow() {
    const data = JSON.parse(fs.readFileSync(JA_SAME_ALLOW_FILE, 'utf8'));
    return new Set(data.keys || []);
}

function checkLocales(locales, opts = {}) {
    const scope = opts.scope || inScope;
    const jaSameAllow = opts.jaSameAllow || loadJaSameAllow();
    const issues = [];
    const base = locales['zh-TW'] || {};
    const keys = new Set();
    for (const loc of LOCALES) {
        for (const k of Object.keys(locales[loc] || {})) {
            if (!k.startsWith('_') && scope(k)) keys.add(k);
        }
    }
    const sorted = [...keys].sort();

    for (const key of sorted) {
        // 1. 缺鍵
        for (const loc of LOCALES) {
            if (!(key in (locales[loc] || {}))) {
                issues.push({ check: 'missing', locale: loc, key, detail: '缺鍵' });
            }
        }
        const baseVal = base[key];
        if (typeof baseVal !== 'string') continue;

        for (const loc of LOCALES) {
            const v = locales[loc] && locales[loc][key];
            if (typeof v !== 'string') continue;

            // 2. 未翻譯：en/ja 與 zh-TW 相同且含中文字即視為未翻，
            //    ja 已人工確認的同形鍵（allowlist）除外。
            if ((loc === 'en' || loc === 'ja') && v === baseVal && CJK_RE.test(v)) {
                const allowed = loc === 'ja' && jaSameAllow.has(key);
                if (!allowed) {
                    issues.push({ check: 'untranslated', locale: loc, key, detail: `與 zh-TW 相同：${v}` });
                }
            }
            // 3. 佔位符
            if (loc !== 'zh-TW' && placeholdersOf(v) !== placeholdersOf(baseVal)) {
                issues.push({
                    check: 'placeholder', locale: loc, key,
                    detail: `zh-TW=[${placeholdersOf(baseVal)}] ${loc}=[${placeholdersOf(v)}]`,
                });
            }
            // 4. 禁用字樣
            for (const re of FORBIDDEN[loc] || []) {
                if (re.test(v)) {
                    issues.push({ check: 'forbidden', locale: loc, key, detail: `含禁用字樣：${v}` });
                    break;
                }
            }
            // 5. 簡繁混用
            if (loc === 'zh-TW' && SIMP_RE.test(v.replace(/先發制人|制約|制度|限制|控制|管制|克制|制止|制裁|體制|壓制|牽制|抑制|制衡|制定|制服|游標/g, ''))) {
                issues.push({ check: 'script-mix', locale: loc, key, detail: `出現簡體字：${v}` });
            }
            if (loc === 'zh-CN' && TRAD_RE.test(v)) {
                issues.push({ check: 'script-mix', locale: loc, key, detail: `出現繁體字：${v}` });
            }
        }
    }
    return issues;
}

/** 掃描原始文字找出重複的頂層鍵（JSON.parse 會靜默吃掉重複，要另外查）。 */
function checkDuplicateKeys(dir = I18N_DIR, opts = {}) {
    const scope = opts.scope || inScope;
    const issues = [];
    for (const loc of LOCALES) {
        const raw = fs.readFileSync(path.join(dir, `${loc}.json`), 'utf8');
        const seen = new Map();
        const re = /^ {2}"((?:[^"\\]|\\.)*)"\s*:/gm;
        let m;
        while ((m = re.exec(raw)) !== null) {
            seen.set(m[1], (seen.get(m[1]) || 0) + 1);
        }
        for (const [key, count] of seen) {
            if (count > 1 && scope(key)) {
                issues.push({ check: 'duplicate', locale: loc, key, detail: `重複 ${count} 次` });
            }
        }
    }
    return issues;
}

function main() {
    const asJson = process.argv.includes('--json');
    const locales = loadLocales();
    const issues = checkLocales(locales).concat(checkDuplicateKeys());
    if (asJson) {
        console.log(JSON.stringify(issues, null, 2));
    } else if (issues.length === 0) {
        console.log('[check-life-i18n] OK：生活圈鍵四語系完整');
    } else {
        for (const it of issues) {
            console.error(`[check-life-i18n] ${it.check} ${it.locale} ${it.key} — ${it.detail}`);
        }
        console.error(`[check-life-i18n] FAIL：${issues.length} 項問題`);
    }
    process.exit(issues.length === 0 ? 0 : 1);
}

if (require.main === module) main();

module.exports = { checkLocales, checkDuplicateKeys, loadLocales, loadJaSameAllow, inScope, LIFE_SCOPE_PREFIXES, LOCALES };
