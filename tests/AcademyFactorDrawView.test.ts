/**
 * AcademyFactorDrawView.test.ts — 結業因子抽取演出與天賦覺醒一行的檢視模型單元測試（純函式，尚未接線）
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildFactorDrawView,
    FACTOR_DRAW_FLASH_STAR_MIN,
    type FactorDrawInput,
    type FactorDrawTranslate,
} from '../assets/scripts/core/systems/nurture/AcademyFactorDrawView';
import type { TalentAwakenEffect } from '../assets/scripts/core/systems/nurture/AcademyTalentAwaken';
import * as fs from 'fs';
import * as path from 'path';

const echoT: FactorDrawTranslate = (key, ...params) => [key, ...params].join('|');

function baseInput(overrides: Partial<FactorDrawInput> = {}): FactorDrawInput {
    return {
        generalName: '趙統',
        grade: 'S',
        factors: [
            { color: 'blue', key: 'str', stars: 3 },
            { color: 'red', key: 'lifespan', stars: 5 },
            { color: 'green', key: 'tac_fire_arrow', stars: 1 },
        ],
        talentAwaken: null,
        talentEffect: null,
        ...overrides,
    };
}

function effectOf(overrides: Partial<TalentAwakenEffect> = {}): TalentAwakenEffect {
    return { turn: 20, stat: 'int', statDelta: 12, skillPoints: 30, trainGainPct: 100, ...overrides };
}

const MODULE_KEY_SAMPLE_PREFIX = 'ui.academy.factordraw.';

export function createAcademyFactorDrawViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyFactorDrawView (G09 演出與天賦覺醒行)');

    suite.test('沒有因子：empty=true、steps 為空、回 emptyText 鍵', () => {
        const view = buildFactorDrawView(baseInput({ factors: [] }), echoT);
        assert.isTrue(view.empty);
        assert.equals(0, view.cards.length);
        assert.equals(0, view.steps.length);
        assert.equals('ui.academy.factordraw.empty', view.emptyText ?? '');
    });

    suite.test('三色牌依擲骰順序編號，色名與寫回說明正確', () => {
        const view = buildFactorDrawView(baseInput(), echoT);
        assert.isFalse(view.empty);
        assert.equals(3, view.cards.length);
        assert.equals(0, view.cards[0].index);
        assert.equals(2, view.cards[2].index);
        assert.equals('ui.academy.factordraw.color.blue', view.cards[0].colorText);
        assert.equals('ui.academy.factordraw.color.red', view.cards[1].colorText);
        assert.equals('ui.academy.factordraw.color.green', view.cards[2].colorText);
        assert.equals('stat', view.cards[0].targetKind);
        assert.equals('ui.academy.factordraw.stat.str', view.cards[0].targetText);
        assert.equals('ui.academy.factordraw.writeback.blue|ui.academy.factordraw.stat.str', view.cards[0].writebackText);
        assert.equals('lifespan', view.cards[1].targetKind);
        assert.equals('tactic', view.cards[2].targetKind);
        assert.equals('tac_fire_arrow', view.cards[2].targetText);
    });

    suite.test('戰法名由注入的查名函式取得；查不到就用 id', () => {
        const named = buildFactorDrawView(baseInput({ tacticName: (id) => (id === 'tac_fire_arrow' ? '火箭' : undefined) }), echoT);
        assert.equals('火箭', named.cards[2].targetText);
        const fallback = buildFactorDrawView(baseInput({ tacticName: () => undefined }), echoT);
        assert.equals('tac_fire_arrow', fallback.cards[2].targetText);
    });

    suite.test('星等：五格星列與閃光門檻', () => {
        const view = buildFactorDrawView(baseInput(), echoT);
        assert.equals('★★★☆☆', view.cards[0].starText);
        assert.equals('★★★★★', view.cards[1].starText);
        assert.equals('★☆☆☆☆', view.cards[2].starText);
        assert.isFalse(view.cards[0].flash);
        assert.isTrue(view.cards[1].flash);
    });

    suite.test('星等超界夾到 1～5；無效因子（色不明、鍵空白）被略過', () => {
        const view = buildFactorDrawView(baseInput({
            factors: [
                { color: 'blue', key: 'int', stars: 9 as unknown as 1 },
                { color: 'white' as unknown as 'blue', key: 'str', stars: 2 },
                { color: 'red', key: '   ', stars: 2 },
                { color: 'red', key: 'lifespan', stars: 0 as unknown as 1 },
            ],
        }), echoT);
        assert.equals(2, view.cards.length);
        assert.equals(5, view.cards[0].stars);
        assert.equals(1, view.cards[1].stars);
    });

    suite.test('藍色未知屬性鍵歸為 unknown，不丟例外', () => {
        const view = buildFactorDrawView(baseInput({ factors: [{ color: 'blue', key: 'luk', stars: 2 }] }), echoT);
        assert.equals('unknown', view.cards[0].targetKind);
        assert.equals('luk', view.cards[0].targetText);
    });

    suite.test('三步演出：翻牌、飛入、已寫入（標題帶武將名）', () => {
        const view = buildFactorDrawView(baseInput(), echoT);
        assert.equals(3, view.steps.length);
        assert.equals('reveal', view.steps[0].kind);
        assert.equals('fly', view.steps[1].kind);
        assert.equals('confirm', view.steps[2].kind);
        assert.equals('ui.academy.factordraw.step.confirm|趙統', view.steps[2].title);
        assert.equals('0,1,2', view.steps[0].cardIndexes.join(','));
        assert.equals('0,1,2', view.steps[2].cardIndexes.join(','));
    });

    suite.test('天賦覺醒：未覺醒為 null；只有等級時用 level_only', () => {
        assert.equals(null, buildFactorDrawView(baseInput({ talentAwaken: null }), echoT).talentLine);
        const levelOnly = buildFactorDrawView(baseInput({ talentAwaken: { level: 2 } }), echoT);
        assert.equals('ui.academy.factordraw.talent.level_only|2', levelOnly.talentLine ?? '');
    });

    suite.test('天賦覺醒一行：含主修、點數與訓練增益（超過 100 才顯示）', () => {
        const withTrain = buildFactorDrawView(baseInput({
            talentAwaken: { level: 2, stat: 'int' },
            talentEffect: effectOf({ trainGainPct: 120 }),
        }), echoT);
        assert.equals(
            'ui.academy.factordraw.talent.line|2|ui.academy.factordraw.stat.int|12|30ui.academy.factordraw.talent.train|20',
            withTrain.talentLine ?? '',
        );
        const noTrain = buildFactorDrawView(baseInput({
            talentAwaken: { level: 1, stat: 'int' },
            talentEffect: effectOf({ trainGainPct: 100 }),
        }), echoT);
        assert.isFalse((noTrain.talentLine ?? '').indexOf('talent.train') >= 0);
    });

    suite.test('同輸入同輸出，且不改動輸入', () => {
        const input = baseInput({ talentAwaken: { level: 1, stat: 'str' }, talentEffect: effectOf({ stat: 'str' }) });
        const snapshot = JSON.stringify(input);
        const a = JSON.stringify(buildFactorDrawView(input, echoT));
        const b = JSON.stringify(buildFactorDrawView(input, echoT));
        assert.equals(a, b);
        assert.equals(snapshot, JSON.stringify(input));
    });

    suite.test('所有產出的鍵都存在於四語系 i18n 主檔（ui.academy.factordraw.* 只新增）', () => {
        const used = new Set<string>();
        const recorder: FactorDrawTranslate = (key) => {
            used.add(key);
            return key;
        };
        buildFactorDrawView(baseInput({ talentAwaken: { level: 1, stat: 'int' }, talentEffect: effectOf({ trainGainPct: 110 }) }), recorder);
        buildFactorDrawView(baseInput({ talentAwaken: { level: 1 } }), recorder);
        buildFactorDrawView(baseInput({ factors: [] }), recorder);
        buildFactorDrawView(baseInput({ factors: [{ color: 'blue', key: 'nope', stars: 1 }] }), recorder);
        const keys = [...used].filter((k) => k.indexOf(MODULE_KEY_SAMPLE_PREFIX) === 0);
        assert.isTrue(keys.length >= 15, `鍵數過少：${keys.length}`);
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'];
        for (const lang of langs) {
            const filePath = path.resolve(__dirname, `../assets/resources/i18n/${lang}.json`);
            const table = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, string>;
            const allPrefixed = Object.keys(table).filter((k) => k.indexOf(MODULE_KEY_SAMPLE_PREFIX) === 0);
            assert.equals(21, allPrefixed.length, `${lang} 的 factordraw 鍵數應為 21`);
            for (const key of keys) {
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${lang} 缺鍵 ${key}`);
            }
        }
    });

    return suite;
}
