/**
 * I18nLenGuard.test.ts — 多語長度守門（12/12 lenguard 裁決）
 *  - 警告層：全域 en／ja 字元數 > zh-TW × 1.8 只警告（學府／戰場／生活圈），摘要輸出，不擋 CI。
 *  - 擋 CI 層：tests/i18n-width-budget.json 標註的鍵，顯示寬度超標即失敗。
 */
import { TestSuite, assert } from './TestRunner';
import {
    displayWidth, collectLenWarnings, checkWidthBudget, readBudget, loadMergedLocale,
    reportWarnings, summarizeWarnings, scopeOf,
} from './i18nLenGuard';

export function createI18nLenGuardSuite(): TestSuite {
    const suite = new TestSuite('I18nLenGuard (多語長度守門)');

    suite.test('顯示寬度：中日文字算 2，英數與半形算 1', () => {
        assert.equals(8, displayWidth('季初機遇'));
        assert.equals(4, displayWidth('Back'));
        assert.equals(6, displayWidth('Goab回'));
        assert.equals(8, displayWidth('カード'.concat('AB')));
        assert.equals(5, displayWidth('{0}ab'));
        assert.equals(0, displayWidth(''));
    });

    suite.test('警告層：超過 1.8 倍才列入，範圍分組正確', () => {
        const zh = { 'ui.academy.a': '返回', 'battle.b': '開戰', 'ui.life.c': '休息' };
        const en = { 'ui.academy.a': 'Back to home', 'battle.b': 'Go', 'ui.life.c': 'Rest well now' };
        const ja = { 'ui.academy.a': '戻る', 'battle.b': '開戦', 'ui.life.c': '休む' };
        const ws = collectLenWarnings(zh, en, ja);
        assert.equals(2, ws.length);
        assert.equals('academy', scopeOf(ws[0].key));
        assert.isTrue(summarizeWarnings(ws).includes('academy=1'));
        assert.equals(1, collectLenWarnings(zh, en, ja, (k) => k.startsWith('battle.') || k.startsWith('ui.life.')).length);
    });

    suite.test('擋 CI 層：超過欄寬回報違規，缺鍵也回報', () => {
        const locales = { en: { k1: 'Season Opportunity', k2: 'Back' }, ja: { k1: '季初の機遇', k2: '戻る' } };
        const v = checkWidthBudget({ k1: 12, k2: 4, k3: 4 }, locales);
        assert.isTrue(v.some((x) => x.key === 'k1' && x.lang === 'en' && x.width === 18));
        assert.isFalse(v.some((x) => x.key === 'k2'));
        assert.isTrue(v.some((x) => x.key === 'k3' && x.lang.endsWith('missing')));
        assert.equals(0, checkWidthBudget({ _comment: 1 }, locales).length);
    });

    suite.test('全域警告：只輸出摘要，不擋 CI', () => {
        const zh = loadMergedLocale('zh-TW');
        const ws = collectLenWarnings(zh, loadMergedLocale('en'), loadMergedLocale('ja'), (k) => scopeOf(k) !== 'other');
        reportWarnings(ws);
        assert.isTrue(true);
    });

    // PM 12/12：欄寬標註逐步補齊；12/12 使用者本人同意上限 40→150
    suite.test('欄寬標註檔：學府短欄位 20～150 鍵，各語系顯示寬度皆在欄寬內', () => {
        const budget = readBudget();
        const keys = Object.keys(budget).filter((k) => !k.startsWith('_'));
        assert.isTrue(keys.length >= 20 && keys.length <= 150, `標註鍵數 ${keys.length}`);
        const locales = { 'zh-TW': loadMergedLocale('zh-TW'), 'zh-CN': loadMergedLocale('zh-CN'), en: loadMergedLocale('en'), ja: loadMergedLocale('ja') };
        const v = checkWidthBudget(budget, locales);
        assert.equals(0, v.length, v.slice(0, 10).map((x) => `${x.key} ${x.lang} ${x.width}>${x.max}「${x.text}」`).join('; '));
    });

    return suite;
}
