/**
 * AcademyTermTheme.test.ts — 學府校訓：資料完整、四語系、修正值小、抽選確定性、查詢與套用。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_TERM_MAX_ABS_PCT,
    ACADEMY_TERM_MODIFIER_KEYS,
    ACADEMY_TERM_THEMES,
    applyTermPct,
    getTermTheme,
    pickTermTheme,
    termModifiersOf,
    termThemeDesc,
    termThemeName,
    type AcademyTermLang,
} from '../assets/scripts/core/systems/nurture/AcademyTermTheme';

const LANGS: readonly AcademyTermLang[] = ['zh-TW', 'zh-CN', 'ja', 'en'];
const CJK = /[぀-ヿ㐀-鿿]/;

export function createAcademyTermThemeSuite(): TestSuite {
    const suite = new TestSuite('AcademyTermTheme');

    suite.test('至少 8 個主題，id 不重複', () => {
        assert.isTrue(ACADEMY_TERM_THEMES.length >= 8, '主題數');
        const ids = new Set(ACADEMY_TERM_THEMES.map(t => t.id));
        assert.equals(ACADEMY_TERM_THEMES.length, ids.size, 'id 重複');
    });

    suite.test('四語系都有名稱與說明，en 不含中日文', () => {
        for (const t of ACADEMY_TERM_THEMES) {
            for (const lang of LANGS) {
                assert.isTrue(t.name[lang].length > 0, `${t.id} name ${lang}`);
                assert.isTrue(t.desc[lang].length > 0, `${t.id} desc ${lang}`);
            }
            assert.isFalse(CJK.test(t.name.en), `${t.id} en name 不得有中日文`);
            assert.isFalse(CJK.test(t.desc.en), `${t.id} en desc 不得有中日文`);
            assert.isTrue(t.name.en !== t.name['zh-TW'], `${t.id} en name 與繁中相同`);
        }
    });

    suite.test('每條校訓都有開學致詞（2～3 句）與結業評語，四語系齊全，en 與 ja 確實翻譯', () => {
        const KANA = /[぀-ヿ]/;
        for (const t of ACADEMY_TERM_THEMES) {
            for (const lang of LANGS) {
                assert.isTrue(t.opening[lang].length > 0, `${t.id} opening ${lang}`);
                assert.isTrue(t.review[lang].length > 0, `${t.id} review ${lang}`);
            }
            // 句數：中日文算「。」，英文算「.」
            const zhOpen = (s: string) => s.split('。').filter(x => x.trim()).length;
            assert.isTrue(zhOpen(t.opening['zh-TW']) >= 2 && zhOpen(t.opening['zh-TW']) <= 3, `${t.id} zh-TW 致詞句數`);
            assert.isTrue(zhOpen(t.opening['zh-CN']) >= 2 && zhOpen(t.opening['zh-CN']) <= 3, `${t.id} zh-CN 致詞句數`);
            assert.isTrue(zhOpen(t.opening.ja) >= 2 && zhOpen(t.opening.ja) <= 3, `${t.id} ja 致詞句數`);
            const enOpen = t.opening.en.split('.').filter(x => x.trim()).length;
            assert.isTrue(enOpen >= 2 && enOpen <= 3, `${t.id} en 致詞句數`);
            assert.isTrue(zhOpen(t.review['zh-TW']) === 1 && zhOpen(t.review['zh-CN']) === 1, `${t.id} 評語應為一句`);
            // en 不含中日文，ja 必須含假名（真的是日文，不是照抄繁中）
            assert.isFalse(CJK.test(t.opening.en), `${t.id} en 致詞不得有中日文`);
            assert.isFalse(CJK.test(t.review.en), `${t.id} en 評語不得有中日文`);
            assert.isTrue(KANA.test(t.opening.ja), `${t.id} ja 致詞需為日文`);
            assert.isTrue(KANA.test(t.review.ja), `${t.id} ja 評語需為日文`);
            assert.isTrue(t.opening.en !== t.opening['zh-TW'], `${t.id} en 致詞未翻譯`);
            assert.isTrue(t.review.en !== t.review['zh-TW'], `${t.id} en 評語未翻譯`);
            assert.isTrue(t.opening.ja !== t.opening['zh-TW'], `${t.id} ja 致詞未翻譯`);
            assert.isTrue(t.review.ja !== t.review['zh-TW'], `${t.id} ja 評語未翻譯`);
            // 玩家可見文字不出現「AI」「系統」
            for (const lang of LANGS) {
                assert.isFalse(/AI|系統/.test(t.opening[lang] + t.review[lang]), `${t.id} ${lang} 不得出現 AI／系統`);
            }
        }
    });

    suite.test('修正值為整數、不超過上限，且每個主題有好有壞或只有小好處', () => {
        for (const t of ACADEMY_TERM_THEMES) {
            const keys = Object.keys(t.modifiers);
            assert.isTrue(keys.length >= 1 && keys.length <= 3, `${t.id} 修正項數`);
            for (const k of keys) {
                assert.isTrue((ACADEMY_TERM_MODIFIER_KEYS as readonly string[]).includes(k), `${t.id} 未知欄位 ${k}`);
                const v = (t.modifiers as Record<string, number>)[k];
                assert.isTrue(Number.isInteger(v), `${t.id}.${k} 整數`);
                assert.isTrue(Math.abs(v) <= ACADEMY_TERM_MAX_ABS_PCT, `${t.id}.${k} 超過上限`);
            }
        }
        assert.isTrue(ACADEMY_TERM_MAX_ABS_PCT <= 20, '上限要小');
    });

    suite.test('所有校訓修正值加總為 0（正負平衡）', () => {
        let total = 0;
        for (const t of ACADEMY_TERM_THEMES) {
            for (const k of Object.keys(t.modifiers)) {
                total += (t.modifiers as Record<string, number>)[k];
            }
        }
        assert.equals(0, total, '全部校訓修正值加總');
    });

    suite.test('新增四條校訓（春困、鐵腕、迎客、節儉）存在且四語系齊全', () => {
        for (const id of ['term.spring_fever', 'term.iron_wrist', 'term.open_gate', 'term.thrift']) {
            const t = getTermTheme(id);
            assert.isTrue(t !== null, `${id} 必須存在`);
            for (const lang of LANGS) {
                assert.isTrue(t!.opening[lang].length > 0, `${id} opening ${lang}`);
                assert.isTrue(t!.review[lang].length > 0, `${id} review ${lang}`);
            }
        }
    });

    suite.test('同樣輸入抽到同一條，結果補滿 8 個欄位', () => {
        const a = pickTermTheme('seed-A', 'ACAD_YINGCHUAN', 0);
        const b = pickTermTheme('seed-A', 'ACAD_YINGCHUAN', 0);
        assert.equals(a.id, b.id, '確定性');
        assert.equals(ACADEMY_TERM_MODIFIER_KEYS.length, Object.keys(a.modifiers).length, '欄位數');
        for (const k of ACADEMY_TERM_MODIFIER_KEYS) {
            assert.isTrue(Number.isInteger(a.modifiers[k]), `${k} 整數`);
        }
    });

    suite.test('不同種子與學期能抽到多種主題，且每條都抽得到', () => {
        const seen = new Set<string>();
        for (let i = 0; i < 400; i++) {
            const p = pickTermTheme(`seed-${i}`, 'ACAD_LUOYANG', i % 4);
            assert.isTrue(getTermTheme(p.id) !== null, '抽到的 id 必須存在');
            seen.add(p.id);
        }
        assert.equals(ACADEMY_TERM_THEMES.length, seen.size, '8 條都應出現');
    });

    suite.test('查詢：名稱說明依語系、未知 id 安全回退', () => {
        const id = ACADEMY_TERM_THEMES[0].id;
        assert.equals(ACADEMY_TERM_THEMES[0].name.en, termThemeName(id, 'en'), 'en 名稱');
        assert.equals(ACADEMY_TERM_THEMES[0].desc.ja, termThemeDesc(id, 'ja'), 'ja 說明');
        assert.equals('', termThemeName('term.nope', 'en'), '未知名稱');
        const none = termModifiersOf('term.nope');
        for (const k of ACADEMY_TERM_MODIFIER_KEYS) assert.equals(0, none[k], `${k} 回 0`);
        const nothing = termModifiersOf(null);
        assert.equals(0, nothing.wenTrainPct, 'null 回 0');
    });

    suite.test('applyTermPct：四捨五入、不為負', () => {
        assert.equals(11, applyTermPct(10, 10), '+10%');
        assert.equals(8, applyTermPct(10, -20), '-20%');
        assert.equals(10, applyTermPct(10, 0), '0%');
        assert.equals(0, applyTermPct(0, 10), '0 基底');
        assert.equals(0, applyTermPct(5, -100), '不為負');
    });

    return suite;
}
