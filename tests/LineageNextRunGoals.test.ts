/**
 * LineageNextRunGoals.test.ts — 二周目傳承目標推薦純函式單元測試（尚未接畫面）
 */
import { assert, TestSuite } from './TestRunner';
import {
    LINEAGE_NEXT_RUN_GOALS_CONFIG,
    recommendLineageNextRunGoals,
} from '../assets/scripts/core/systems/LineageNextRunGoals';
import { EMPTY_LINEAGE_ACADEMY_INPUT, type LineageAcademyInput } from '../assets/scripts/core/systems/LineageAcademyBridge';

const FULL_POOL = [
    { color: 'blue', key: 'str', stars: 4, sourceId: 'g1' },
    { color: 'red', key: 'int', stars: 4, sourceId: 'g2' },
];

function inputOf(patch: Partial<LineageAcademyInput>): LineageAcademyInput {
    return { ...EMPTY_LINEAGE_ACADEMY_INPUT, ...patch };
}

export function createLineageNextRunGoalsSuite(): TestSuite {
    const suite = new TestSuite('LineageNextRunGoals (二周目傳承目標推薦)');

    suite.test('空道場回傳 3 個不重複目標，每個都有文案鍵', () => {
        const goals = recommendLineageNextRunGoals(EMPTY_LINEAGE_ACADEMY_INPUT);
        assert.equals(3, goals.length);
        const ids = new Set(goals.map(g => g.goalId));
        assert.equals(3, ids.size);
        for (const g of goals) {
            assert.isTrue(Object.prototype.hasOwnProperty.call(LINEAGE_NEXT_RUN_GOALS_CONFIG.reasons, g.reasonKey));
        }
        // 空道場：池顏色全缺（2 色 ×2 分）、星數 0（4 分）、師恩未結（3 分）是前三名
        assert.equals('pool-breadth', goals[0].goalId);
        assert.equals('top-star', goals[1].goalId);
        assert.isTrue(goals.some(g => g.goalId === 'gratitude' && g.reasonKey === 'gratitude.none'));
        assert.isFalse(goals.some(g => g.goalId === 'title'));
    });

    suite.test('池已齊、星數達標、師恩足夠、有稱號時，只剩 0 分目標排序穩定', () => {
        const input = inputOf({
            active: true,
            gratitudeLevel: 5,
            poolFactors: FULL_POOL,
            graduationTitleId: 'title-x',
        });
        const goals = recommendLineageNextRunGoals(input);
        assert.equals(3, goals.length);
        assert.equals('gratitude', goals[0].goalId);
        assert.equals('pool-breadth', goals[1].goalId);
        assert.equals('top-star', goals[2].goalId);
        assert.equals('gratitude.ok', goals[0].reasonKey);
        assert.equals('breadth.full', goals[1].reasonKey);
        assert.equals('star.ok', goals[2].reasonKey);
    });

    suite.test('缺的顏色與星數會反映在理由參數與排序', () => {
        const input = inputOf({
            active: true,
            gratitudeLevel: 1,
            poolFactors: [{ color: 'blue', key: 'str', stars: 3, sourceId: 'g1' }],
            graduationTitleId: 'title-x',
        });
        const goals = recommendLineageNextRunGoals(input);
        const breadth = goals.find(g => g.goalId === 'pool-breadth');
        assert.isTrue(breadth !== undefined);
        assert.equals('breadth.missing', breadth!.reasonKey);
        assert.equals(1, breadth!.params.count);
        const star = goals.find(g => g.goalId === 'top-star');
        assert.equals('star.low', star!.reasonKey);
        assert.equals(1, star!.score);
    });

    suite.test('同一輸入結果一致，且不改動輸入', () => {
        const input = inputOf({ gratitudeLevel: 1, poolFactors: FULL_POOL });
        const before = JSON.stringify(input);
        const a = JSON.stringify(recommendLineageNextRunGoals(input));
        const b = JSON.stringify(recommendLineageNextRunGoals(input));
        assert.equals(a, b);
        assert.equals(before, JSON.stringify(input));
    });

    suite.test('缺欄位與 null 輸入不拋錯，視同空道場', () => {
        const empty = JSON.stringify(recommendLineageNextRunGoals(EMPTY_LINEAGE_ACADEMY_INPUT));
        assert.equals(empty, JSON.stringify(recommendLineageNextRunGoals(null)));
        assert.equals(empty, JSON.stringify(recommendLineageNextRunGoals(undefined)));
        const broken = { ...EMPTY_LINEAGE_ACADEMY_INPUT, poolFactors: undefined as unknown as [] };
        assert.equals(empty, JSON.stringify(recommendLineageNextRunGoals(broken)));
    });

    suite.test('每句理由都有四語系，且英文不含中日文字', () => {
        const cjk = /[぀-ヿ㐀-鿿]/;
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
        for (const key of Object.keys(LINEAGE_NEXT_RUN_GOALS_CONFIG.reasons)) {
            const entry = LINEAGE_NEXT_RUN_GOALS_CONFIG.reasons[key];
            for (const lang of langs) {
                assert.isTrue(typeof entry[lang] === 'string' && entry[lang].trim() !== '', `${key} ${lang}`);
            }
            assert.isFalse(cjk.test(entry.en), `${key} en 含中日文字`);
        }
    });

    return suite;
}
