// @spec-source → 戰場戰報回合行英文仍是中文（PROG-2-10826）：回合更新行改走 i18n，四語系齊全
/**
 * BattleTurnLogI18n.test.ts
 *
 * 鎖住：
 *  1. battle.log.turn / battle.log.wisdom 四語系都有譯文，且佔位符與 zh-TW 一致。
 *  2. 英文、日文譯文不含中文「回合更新」寫死字樣（en／ja 必須是各自語言）。
 *  3. BattleUIBridge 回合更新行改走 hlTranslate，不再以模板字串寫死中文。
 */
import { TestSuite, assert } from './TestRunner';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const KEYS = ['battle.log.turn', 'battle.log.wisdom'];
const readLocale = (lang: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${lang}.json`), 'utf8'));
const placeholders = (text: string): string => (text.match(/\{\d+\}/g) ?? []).sort().join(',');

export function createBattleTurnLogI18nSuite(): TestSuite {
    const suite = new TestSuite('BattleTurnLogI18n (戰報回合行 i18n PROG-2-10826)');

    suite.test('回合戰報鍵四語系齊全，佔位符與 zh-TW 一致', () => {
        const base = readLocale('zh-TW');
        for (const key of KEYS) {
            assert.isTrue(typeof base[key] === 'string' && base[key].length > 0, `zh-TW 缺 ${key}`);
            for (const lang of LANGS) {
                const text = readLocale(lang)[key];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺 ${key}`);
                assert.equals(placeholders(base[key]), placeholders(text), `${lang} ${key} 佔位符不一致`);
            }
        }
    });

    suite.test('英文與日文譯文不沿用中文寫死字樣', () => {
        const en = readLocale('en');
        const ja = readLocale('ja');
        for (const key of KEYS) {
            assert.isFalse(/[一-鿿]/.test(en[key]), `en ${key} 含中文`);
        }
        assert.isTrue(en['battle.log.turn'].startsWith('Round'), 'en 回合行應以 Round 開頭');
        assert.isFalse(/回合更新/.test(en['battle.log.turn']), 'en 回合行仍含「回合更新」');
        assert.isFalse(/回合更新/.test(ja['battle.log.turn']), 'ja 回合行仍含「回合更新」');
    });

    suite.test('BattleUIBridge 回合更新行走 i18n，不再寫死中文模板', () => {
        const bridge: string = fs.readFileSync(path.join(ROOT, 'assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        assert.isTrue(bridge.includes("hlTranslate('battle.log.turn'"), '回合行未走 hlTranslate');
        assert.isTrue(bridge.includes("hlTranslate('battle.log.wisdom'"), '智謀片段未走 hlTranslate');
        assert.isFalse(bridge.includes('`回合更新：第'), '仍有寫死的回合更新模板字串');
    });

    return suite;
}
