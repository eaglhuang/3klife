/**
 * HardcodedGachaI18n1230a.test.ts — 轉蛋／招募抽卡直接寫死的中文改走 i18n 的申請檔一致性。
 *
 * 檢查：申請檔的繁中（zhTW）與程式後備原文一字不差、佔位符 {0}… 連續且與各語系譯文對得上；
 * 另外確認翻譯函式有接上（帶入譯文時畫面文字跟著換）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { gachaWalletLabelTexts } from '../assets/scripts/ui/core/GachaApiTexts';

const ROOT = path.join(__dirname, '..');
const REQUEST = path.join(ROOT, 'i18n-requests', 'PROG-hardcoded-gacha-1230a.json');
const TRANSLATIONS = path.join(ROOT, 'i18n-requests', 'PROG-hardcoded-gacha-1230a.translations.json');
const SOURCES = ['GachaResultTexts.ts', 'GachaApiTexts.ts', 'GachaScreenNodes.ts', 'GachaFlowCoordinator.ts']
    .map((f) => fs.readFileSync(path.join(ROOT, 'assets', 'scripts', f === 'GachaResultTexts.ts' ? 'core/systems' : 'ui/core', f), 'utf8'))
    .join('\n');

interface Req { key: string; zhTW: string; maxWidth: number }

function placeholders(text: string): string[] {
    return (text.match(/\{\d+\}/g) ?? []).slice().sort();
}

/** 程式裡寫成 `'鍵', '原文'`（tr／_text 的後備）或 `'鍵': '原文'`（結果文字表）都算有寫進去 */
/** 後備原文寫在常數或對照表裡的鍵：鍵 → 原始碼中的片段 */
const FALLBACK_IN_TABLE: Readonly<Record<string, string>> = {
    'ui.gacha.loading': "GACHA_LOADING_TEXT = '載入中…'",
    'ui.gacha.currency.tickets': "tickets: '召喚券'",
    'ui.gacha.currency.bronze': "bronze: '銅錢符'",
};

function hasFallback(key: string, zh: string): boolean {
    if (SOURCES.includes(`'${key}', '${zh}'`) || SOURCES.includes(`'${key}': '${zh}'`)) return true;
    const table = FALLBACK_IN_TABLE[key];
    return table !== undefined && table.includes(`'${zh}'`) && SOURCES.includes(table);
}

export function createHardcodedGachaI18n1230aSuite(): TestSuite {
    const suite = new TestSuite('HardcodedGachaI18n1230a (轉蛋寫死中文 i18n 申請檔)');
    const requests: Req[] = JSON.parse(fs.readFileSync(REQUEST, 'utf8')).requests;
    const translations: Record<string, Record<string, string>> = JSON.parse(fs.readFileSync(TRANSLATIONS, 'utf8')).translations;

    suite.test('申請檔有鍵，且每列都有 maxWidth', () => {
        assert.isTrue(requests.length > 0, '申請檔不可為空');
        for (const r of requests) assert.isTrue(typeof r.maxWidth === 'number' && r.maxWidth > 0, `${r.key} 缺 maxWidth`);
    });

    suite.test('申請檔的繁中與程式後備一字不差（寫在轉蛋的 .ts 裡）', () => {
        for (const r of requests) assert.isTrue(hasFallback(r.key, r.zhTW), `${r.key} 的後備與申請檔不同或不存在`);
    });

    suite.test('繁中佔位符連續（{0}、{1}…）', () => {
        for (const r of requests) {
            const found = placeholders(r.zhTW);
            const expected = found.map((_, i) => `{${i}}`).sort();
            assert.isTrue(JSON.stringify(found) === JSON.stringify(expected), `${r.key} 佔位符不連續：${found.join(',')}`);
        }
    });

    suite.test('三個語系都有譯文，佔位符與繁中一致', () => {
        for (const lang of ['zh-CN', 'en', 'ja']) {
            const table = translations[lang];
            assert.isTrue(!!table, `缺 ${lang} 譯文`);
            for (const r of requests) {
                const text = table[r.key];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺 ${r.key}`);
                assert.isTrue(JSON.stringify(placeholders(text)) === JSON.stringify(placeholders(r.zhTW)),
                    `${lang} ${r.key} 佔位符與繁中不同`);
            }
        }
    });

    suite.test('錢包文字接上翻譯函式；沒有翻譯時仍是原文', () => {
        const wallet = { gems: 0 } as never;
        const plain = Object.values(gachaWalletLabelTexts(wallet, 'gems'));
        assert.equals('靈玉 0', plain[0]);
        const translated = Object.values(gachaWalletLabelTexts(wallet, 'gems', (key, zh) => (key === 'UI_SHOP_TAB_GEM' ? 'Jade' : zh)));
        assert.equals('Jade 0', translated[0]);
    });

    return suite;
}
