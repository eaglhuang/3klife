// @spec-source → 生活線 i18n 四語系一致性（PROG-2-10966）：新增生活鍵的變數一致、zh-CN 不混繁體
/**
 * LifeI18nConsistency.test.ts
 *
 * 鎖住（只看生活線新增前綴的鍵）：
 *  1. 四語系都有同一組鍵（不缺譯）。
 *  2. 插值變數（{0}、{n}…）四語系一致，避免譯文漏掉或多出佔位符。
 *  3. zh-CN 不混入常見繁體字（以簡體字為準）。
 *  4. zh-TW 玩家可見文字不出現「AI」「系統」。
 */
import { TestSuite, assert } from './TestRunner';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const PREFIXES = ['life.', 'ui.listing.', 'ui.payroll.', 'ui.cityHub.', 'todayThree.'];
/** 只列「繁體專用」字形（簡體有對應不同字形），用來偵測 zh-CN 混入繁體 */
const TRAD_ONLY = '們這個說會國對後時經還點與開關東車學員響應處發實體當總態變來為書機場門體頭專業過畫話語麼裡長題銀將軍寶貝財錢買賣賞慶藝號攤鋪賬飛戲舊歲傳條錄釋寫聽幾氣簡聲隊陣離雙種線嗎罰辦嚴認臺幹聯項寬務劍讓鬥衛豐獲壓養幫亂讀邊鄉錯鍋錦鎮鐵陰際隨雜難靈顯驚龍劉趙備關張';

const flatten = (obj: any, prefix = '', out: Record<string, string> = {}): Record<string, string> => {
    for (const key of Object.keys(obj)) {
        const value = obj[key];
        const full = prefix ? `${prefix}.${key}` : key;
        if (value && typeof value === 'object' && !Array.isArray(value)) flatten(value, full, out);
        else out[full] = String(value);
    }
    return out;
};
const readLocale = (lang: string): Record<string, string> =>
    flatten(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${lang}.json`), 'utf8')));
const placeholders = (text: string): string => (text.match(/\{[^{}]*\}/g) ?? []).sort().join(',');

export function createLifeI18nConsistencySuite(): TestSuite {
    const suite = new TestSuite('LifeI18nConsistency (生活線 i18n 四語系一致性 PROG-2-10966)');
    const locales = Object.fromEntries(LANGS.map(l => [l, readLocale(l)])) as Record<string, Record<string, string>>;
    const lifeKeys = Object.keys(locales['zh-TW']).filter(k => PREFIXES.some(p => k.startsWith(p)));

    suite.test('生活線鍵：四語系都有同一組鍵', () => {
        assert.isTrue(lifeKeys.length > 0, '應有生活線鍵');
        for (const lang of LANGS) {
            const missing = lifeKeys.filter(k => !(k in locales[lang]));
            assert.equals(0, missing.length, `${lang} 缺譯：${missing.slice(0, 5).join(', ')}`);
        }
    });

    suite.test('生活線鍵：插值變數四語系一致', () => {
        const bad: string[] = [];
        for (const key of lifeKeys) {
            const base = placeholders(locales['zh-TW'][key]);
            for (const lang of LANGS) {
                if (placeholders(locales[lang][key] ?? '') !== base) bad.push(`${key}@${lang}`);
            }
        }
        assert.equals(0, bad.length, `變數不一致：${bad.slice(0, 5).join(', ')}`);
    });

    suite.test('生活線鍵：zh-CN 不混入常見繁體字', () => {
        const bad: string[] = [];
        for (const key of lifeKeys) {
            const value = locales['zh-CN'][key] ?? '';
            if ([...value].some(c => TRAD_ONLY.includes(c))) bad.push(`${key}=${value}`);
        }
        assert.equals(0, bad.length, `zh-CN 混入繁體：${bad.slice(0, 5).join(' / ')}`);
    });

    suite.test('生活線鍵：zh-TW 玩家可見文字不出現「AI」「系統」', () => {
        const bad = lifeKeys.filter(k => /AI|系統/.test(locales['zh-TW'][k]));
        assert.equals(0, bad.length, `出現禁用字：${bad.slice(0, 5).join(', ')}`);
    });

    // PROG-2-11149：總檔鍵集合與 zh-TW 完全一致；英文不得殘留中文原文；日文與 zh-TW 相同的條目只准減不准增
    const CJK = /[\u4e00-\u9fff]/;
    // 日文與 zh-TW 同字的條目改用明列清單（tools_node/data/i18n-ja-same-as-zh-allowlist.json：前綴＋逐鍵），不在清單的同字＝漏翻，直接失敗；不再用數量上限
    const JA_SAME_ALLOW = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools_node', 'data', 'i18n-ja-same-as-zh-allowlist.json'), 'utf8')) as { prefixes: string[]; keys: string[] };
    const JA_SAME_KEYS = new Set<string>(JA_SAME_ALLOW.keys);

    suite.test('四語系總檔鍵集合與 zh-TW 一致（無缺、無多）', () => {
        for (const lang of LANGS) {
            const missing = Object.keys(locales['zh-TW']).filter(k => !(k in locales[lang]));
            const extra = Object.keys(locales[lang]).filter(k => !(k in locales['zh-TW']));
            assert.equals(0, missing.length, `${lang} 缺：${missing.slice(0, 5).join(', ')}`);
            assert.equals(0, extra.length, `${lang} 多：${extra.slice(0, 5).join(', ')}`);
        }
    });

    suite.test('英文總檔：非註解鍵不殘留中文原文', () => {
        const bad = Object.keys(locales.en).filter(k => !k.startsWith('_') && CJK.test(locales.en[k]));
        assert.equals(0, bad.length, `英文仍是中文：${bad.slice(0, 5).join(', ')}`);
    });

    suite.test('日文總檔：與 zh-TW 相同的條目必須在明列允許清單內', () => {
        const same = Object.keys(locales['zh-TW']).filter(k => !k.startsWith('_') && !k.startsWith('tactic.desc.') && locales.ja[k] === locales['zh-TW'][k]);
        const bad = same.filter(k => !JA_SAME_KEYS.has(k) && !JA_SAME_ALLOW.prefixes.some(p => k.startsWith(p)));
        assert.equals(0, bad.length, `ja 與 zh-TW 同字但不在允許清單（疑似漏翻）：${bad.slice(0, 8).join(', ')}（共 ${bad.length}）`);
    });

    return suite;
}
