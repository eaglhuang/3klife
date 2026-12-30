/**
 * AcademyGoddessPrayerOutcomes.test.ts — 女神祈禱結果文案與小效果（PROG-2-11882）的資料測試：
 * 5 則、id 不重複、心情變化 -6～8、學識點 0～5（皆為整數）、四語系文案齊全、en／ja 不留中文殘留、zh-TW 不出現禁用字。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_GODDESS_PRAYER_CONFIG as CFG } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';

const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const CJK = /[぀-ヿ㐀-鿿]/;

function loadI18n(lang: string): Record<string, string> {
    const file = path.resolve(__dirname, '../assets/resources/i18n', `${lang}.json`);
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
}

export function createAcademyGoddessPrayerOutcomesSuite(): TestSuite {
    const suite = new TestSuite('AcademyGoddessPrayerOutcomes (PROG-2-11882)');
    const outcomes = CFG.outcomes ?? [];

    suite.test('共 5 則，id 不重複', () => {
        assert.equals(5, outcomes.length, '祈禱結果文案應為 5 則');
        assert.equals(outcomes.length, new Set(outcomes.map((o) => o.id)).size, 'id 不可重複');
    });

    suite.test('心情變化在 -6～8 之間且為整數', () => {
        for (const o of outcomes) {
            assert.inRange(o.moodDelta, -6, 8, `${o.id} moodDelta`);
            assert.isTrue(Number.isInteger(o.moodDelta), `${o.id} moodDelta 須為整數`);
        }
    });

    suite.test('學識點在 0～5 之間且為整數', () => {
        for (const o of outcomes) {
            assert.inRange(o.pointsDelta, 0, 5, `${o.id} pointsDelta`);
            assert.isTrue(Number.isInteger(o.pointsDelta), `${o.id} pointsDelta 須為整數`);
        }
    });

    suite.test('每則文案在四語系都有非空字串', () => {
        const maps = Object.fromEntries(LANGS.map((l) => [l, loadI18n(l)]));
        for (const o of outcomes) {
            for (const lang of LANGS) {
                const text = maps[lang][o.textKey];
                assert.isTrue(typeof text === 'string' && text.trim().length > 0, `${lang} 缺少 ${o.textKey}`);
            }
        }
    });

    suite.test('en 不留中文或日文，ja 有實際假名（真的翻譯）', () => {
        const en = loadI18n('en');
        const ja = loadI18n('ja');
        for (const o of outcomes) {
            assert.isFalse(CJK.test(en[o.textKey]), `en ${o.textKey} 不可含 CJK 字元`);
            assert.isTrue(/[぀-ヿ]/.test(ja[o.textKey]), `ja ${o.textKey} 應含假名`);
            assert.isTrue(ja[o.textKey] !== loadI18n('zh-TW')[o.textKey], `ja ${o.textKey} 不可與 zh-TW 相同`);
        }
    });

    suite.test('zh-TW 文案不含「AI」「系統」字樣', () => {
        const zh = loadI18n('zh-TW');
        for (const o of outcomes) {
            assert.isFalse(zh[o.textKey].includes('AI') || zh[o.textKey].includes('系統'), `${o.textKey} 含禁用字`);
        }
    });

    return suite;
}
