/**
 * AcademyTrainBreakthrough.test.ts — 學府頓悟（設定完整性、機率、可重播、與彩圈分開）測試。
 */
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_BREAKTHROUGH_CONFIG,
    applyBreakthroughGrowth,
    combineGrowthMultiplierPct,
    trainBreakthroughChance,
    trainBreakthroughLine,
    trainBreakthroughStatLines,
    rollBreakthrough,
    type AcademyBreakthroughLang,
    type AcademyBreakthroughState,
} from '../assets/scripts/core/systems/nurture/AcademyTrainBreakthrough';
import { ACADEMY_STAT_KEYS } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const LANGS: readonly AcademyBreakthroughLang[] = ['zh-TW', 'zh-CN', 'ja', 'en'];
const CJK = /[一-鿿]/;

const BASE_STATE: AcademyBreakthroughState = { mood: 50, bondMax: 0, sameStatStreak: 1 };
const MAX_STATE: AcademyBreakthroughState = { mood: 90, bondMax: 80, sameStatStreak: 4 };

/** 測試用 64 字元小寫 hex 種子 */
function seedOf(n: number): string {
    return n.toString(16).padStart(64, '0');
}

export function createAcademyTrainBreakthroughSuite(): TestSuite {
    const suite = new TestSuite('AcademyTrainBreakthrough (學府頓悟)');
    const cfg = ACADEMY_BREAKTHROUGH_CONFIG;

    suite.test('設定檔：機率與倍率合理，上限不低於基礎值，條件 id 不重複', () => {
        assert.equals(1, cfg.schemaVersion);
        assert.isTrue(cfg.baseChancePermille > 0 && cfg.baseChancePermille < 100, 'base 應為稀有');
        assert.isTrue(cfg.maxChancePermille >= cfg.baseChancePermille, 'max 不可低於 base');
        assert.isTrue(cfg.maxChancePermille <= 1000, 'max 不可超過 1000');
        assert.equals(200, cfg.growthMultiplierPct);
        const ids = new Set(cfg.conditions.map((c) => c.id));
        assert.equals(cfg.conditions.length, ids.size);
    });

    suite.test('台詞：四語系都有真的翻譯（非空、彼此不同、en 不含中文字）', () => {
        for (const lang of LANGS) {
            assert.isTrue(cfg.line[lang].length > 0, `${lang} 不可為空`);
        }
        assert.notEquals(cfg.line['zh-TW'], cfg.line['zh-CN']);
        assert.notEquals(cfg.line['zh-TW'], cfg.line.en);
        assert.notEquals(cfg.line.ja, cfg.line.en);
        assert.isFalse(CJK.test(cfg.line.en), 'en 不可用中文佔位');
        assert.equals(cfg.line['zh-TW'], trainBreakthroughLine('zh-TW'));
        assert.equals(cfg.line.en, trainBreakthroughLine('en'));
    });

    suite.test('機率：無條件為基礎值；全部條件達成為基礎值加總，且不超過上限', () => {
        const none = trainBreakthroughChance(BASE_STATE);
        assert.equals(cfg.baseChancePermille, none.chancePermille);
        assert.equals(0, none.appliedConditionIds.length);

        const all = trainBreakthroughChance(MAX_STATE);
        const sum = cfg.baseChancePermille + cfg.conditions.reduce((s, c) => s + c.bonusPermille, 0);
        assert.equals(Math.min(cfg.maxChancePermille, sum), all.chancePermille);
        assert.equals(cfg.conditions.length, all.appliedConditionIds.length);
    });

    suite.test('機率：條件門檻邊界正確（剛好達標算達成，差 1 不算）', () => {
        const moodCond = cfg.conditions.find((c) => c.type === 'moodAtLeast')!;
        const atMin = trainBreakthroughChance({ ...BASE_STATE, mood: moodCond.min });
        const belowMin = trainBreakthroughChance({ ...BASE_STATE, mood: moodCond.min - 1 });
        assert.isTrue(atMin.appliedConditionIds.indexOf(moodCond.id) >= 0);
        assert.isFalse(belowMin.appliedConditionIds.indexOf(moodCond.id) >= 0);
    });

    suite.test('可重播：同種子同狀態必得同結果；不同種子可能不同', () => {
        const a = rollBreakthrough(MAX_STATE, seedOf(7));
        const b = rollBreakthrough(MAX_STATE, seedOf(7));
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    suite.test('觸發率：大量種子下約落在設定機率附近（不是 0 也不是全部）', () => {
        const N = 2000;
        let hits = 0;
        for (let i = 0; i < N; i++) {
            if (rollBreakthrough(MAX_STATE, seedOf(i + 1)).triggered) hits++;
        }
        const expected = (N * trainBreakthroughChance(MAX_STATE).chancePermille) / 1000;
        // 約 4 個標準差的寬鬆區間，避免測試偶然失敗
        assert.inRange(hits, Math.floor(expected * 0.75), Math.ceil(expected * 1.25));
    });

    suite.test('觸發時：倍率為設定值、帶台詞鍵；未觸發：倍率 100、台詞鍵為 null', () => {
        let triggeredSeen = false;
        let missSeen = false;
        for (let i = 0; i < 400 && !(triggeredSeen && missSeen); i++) {
            const r = rollBreakthrough(MAX_STATE, seedOf(i + 1));
            if (r.triggered) {
                triggeredSeen = true;
                assert.equals(cfg.growthMultiplierPct, r.growthMultiplierPct);
                assert.equals(cfg.lineKey, r.lineKey);
            } else {
                missSeen = true;
                assert.equals(100, r.growthMultiplierPct);
                assert.equals(null, r.lineKey);
            }
        }
        assert.isTrue(triggeredSeen, '應至少觸發一次');
        assert.isTrue(missSeen, '應至少有一次未觸發');
    });

    suite.test('成長套用：觸發時 x2（向下取整），未觸發原值不變', () => {
        const hit = { triggered: true, chancePermille: 0, appliedConditionIds: [], growthMultiplierPct: 200, lineKey: 'k' };
        const miss = { triggered: false, chancePermille: 0, appliedConditionIds: [], growthMultiplierPct: 100, lineKey: null };
        assert.equals(14, applyBreakthroughGrowth(7, hit));
        assert.equals(7, applyBreakthroughGrowth(7, miss));
        assert.equals(200, combineGrowthMultiplierPct(200, 150, 100), '多來源取最大不相乘');
        assert.equals(100, combineGrowthMultiplierPct(), '無來源為 100');
        assert.isTrue(cfg.maxChancePermille <= 80, 'review16：上限不超過 8%');
        assert.equals(0, applyBreakthroughGrowth(0, hit));
    });

    suite.test('與彩圈分開：彩圈相關欄位不影響結果（同種子同學習狀態結果一致）', () => {
        const polluted = { ...MAX_STATE, rainbowTotalCount: 99, rainbowLastTurn: { int: 1 } } as unknown as AcademyBreakthroughState;
        const clean = rollBreakthrough(MAX_STATE, seedOf(42));
        const dirty = rollBreakthrough(polluted, seedOf(42));
        assert.equals(JSON.stringify(clean), JSON.stringify(dirty));
    });

    suite.test('種子為空會丟錯，不默默改用預設種子', () => {
        assert.throws(() => rollBreakthrough(MAX_STATE, ''));
    });

    suite.test('屬性台詞：五種屬性各 3 句，四語系都有，en 不含中文字，同屬性句子彼此不重複', () => {
        for (const stat of ACADEMY_STAT_KEYS) {
            for (const lang of LANGS) {
                const lines = trainBreakthroughStatLines(stat, lang);
                assert.equals(3, lines.length, `${stat}/${lang} 應為 3 句`);
                for (const line of lines) {
                    assert.isTrue(line.length > 0, `${stat}/${lang} 不可為空句`);
                }
                assert.equals(3, new Set(lines).size, `${stat}/${lang} 句子不可重複`);
            }
            const en = trainBreakthroughStatLines(stat, 'en');
            for (const line of en) {
                assert.isFalse(CJK.test(line), `${stat} en 不可用中文佔位`);
            }
            assert.notEquals(trainBreakthroughStatLines(stat, 'zh-TW')[0], trainBreakthroughStatLines(stat, 'en')[0]);
        }
    });

    return suite;
}
