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
    // 468＝467 加上 PROG-2-11490 新增的 life.find.name.lubu（呂布，日文漢字同字，與既有 張飛／関羽 慣例一致）；467＝原 456 加上 master 新增、日文本來就同字的 11 筆（騎射、穿雲、通商使節、西域商路、金等）；tactic.desc.* 是 master 標記待翻的複本，不計入
    // 514＝468 加上 PROG-2-11500：41 位武將名（人名固有名詞，日文表記即同形漢字，已列入 life-i18n-ja-same-as-zh.json）＋ battle.glyph.attack／hp／troops／food 與 battle.log.gambit_bracket 共 5 鍵（攻命兵糧與【】在日文同形）；上限取剛好所需數
    // 515＝514 加上 PROG-2-11211 第七批戰場 i18n 新增的 1 筆日文同形鍵；上限取剛好所需數
    // 516＝515 加上 PROG-2-11350 學府修業畫面接線新增的 1 筆日文同形鍵
    // 519＝516 加上勝利結算「全部」（ui.result.victory.loot.all）與戰利品名「木材」「石材」，三者日文同字（PROG-2-11545）；上限取剛好所需數
    // 530＝519 加上隆中草廬八門與發明名日文同字（生門、景門、傷門、杜門、休門、死門、驚門、開門、木牛流馬、諸葛連弩、八陣演武沙盤，PROG-2-11623）；上限取剛好所需數
    // 537＝530 加上幽州／江東／洛陽學府的日文同字名（尚書、春秋、九品寒士、七品秀才、三品公卿子弟、艨艟衝鋒陣、赤馬走舸火攻陣，PROG-2-11647）；上限取剛好所需數
    // 637＝537 加上 PROG-2-12321 併入的日文同字專名：州名／城名／勢力名／師承線人名／單字印章／年份等（洛陽、曹操軍、橋玄、蝗…），上限取剛好所需數
    const JA_SAME_AS_ZHTW_CEILING = 637;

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

    suite.test('日文總檔：與 zh-TW 相同的條目不超過白名單上限', () => {
        const same = Object.keys(locales['zh-TW']).filter(k => !k.startsWith('_') && !k.startsWith('tactic.desc.') && locales.ja[k] === locales['zh-TW'][k]);
        assert.isTrue(same.length <= JA_SAME_AS_ZHTW_CEILING, `ja 與 zh-TW 相同 ${same.length} 筆，超過上限 ${JA_SAME_AS_ZHTW_CEILING}`);
    });

    return suite;
}
