/**
 * HardcodedShopI18n1230a.test.ts — 商店（百寶閣）直接寫死的中文改走 i18n 的申請檔一致性。
 *
 * 檢查：申請檔的繁中（zhTW）與程式後備原文一字不差、佔位符 {0}… 連續且與各語系譯文對得上。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { offerEffectText } from '../assets/scripts/ui/core/ShopMainController';
import { ITEM_VITALITY_PILL } from '../assets/scripts/core/systems/ItemDef';

const ROOT = path.join(__dirname, '..');
const REQUEST = path.join(ROOT, 'i18n-requests', 'PROG-hardcoded-shop-1230a.json');
const TRANSLATIONS = path.join(ROOT, 'i18n-requests', 'PROG-hardcoded-shop-1230a.translations.json');
const SOURCE = path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'ShopMainController.ts');

interface Req { key: string; zhTW: string; maxWidth: number }

function placeholders(text: string): string[] {
    return (text.match(/\{\d+\}/g) ?? []).slice().sort();
}

export function createHardcodedShopI18n1230aSuite(): TestSuite {
    const suite = new TestSuite('HardcodedShopI18n1230a (商店寫死中文 i18n 申請檔)');
    const requests: Req[] = JSON.parse(fs.readFileSync(REQUEST, 'utf8')).requests;
    const translations: Record<string, Record<string, string>> = JSON.parse(fs.readFileSync(TRANSLATIONS, 'utf8')).translations;
    const source = fs.readFileSync(SOURCE, 'utf8');

    suite.test('申請檔有鍵，且每列都有 maxWidth', () => {
        assert.isTrue(requests.length > 0, '申請檔不可為空');
        for (const r of requests) assert.isTrue(typeof r.maxWidth === 'number' && r.maxWidth > 0, `${r.key} 缺 maxWidth`);
    });

    suite.test('申請檔的繁中與程式後備一字不差（fallback 寫在 ShopMainController.ts）', () => {
        for (const r of requests) assert.contains(source, `'${r.key}', '${r.zhTW}'`, `${r.key} 的後備與申請檔不同`);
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

    suite.test('功能欄文字不指定翻譯時仍為原文', () => {
        assert.equals('精力 +50', offerEffectText(ITEM_VITALITY_PILL));
        assert.equals('精力 +50', offerEffectText(ITEM_VITALITY_PILL, (_k, f) => f));
    });

    return suite;
}
