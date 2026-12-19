/**
 * AcademyGradPageModel.test.ts — 畢業成績頁資料轉換（戰法與因子的占位格、名稱查不到不編、評級與五維）。
 */
import { TestSuite, assert } from './TestRunner';
import { factorCells, gradPageView, tacticCells, type GradPageInput } from '../assets/scripts/ui/coreux/AcademyGradPageModel';
import type { AcademyGraduationResult } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function result(over: Partial<AcademyGraduationResult> = {}): AcademyGraduationResult {
    return {
        general: {} as never,
        grade: 'B',
        statTotal: 300,
        newTactics: ['tactic-long-spear', 'tactic-cheer'],
        traits: [],
        graduationFactors: [{ key: 'zhang-fei-brave', stars: 2 }] as never,
        ...over,
    } as AcademyGraduationResult;
}

function input(over: Partial<GradPageInput> = {}): GradPageInput {
    const stats = { str: 92, lea: 70, int: 64, pol: 55, cha: 48 } as Record<AcademyStatKey, number>;
    return { result: result(), stats, score: 596, turn: 36, heroName: '張苞', heroId: 'zhang-bao', ...over };
}

export function createAcademyGradPageModelSuite(): TestSuite {
    const suite = new TestSuite('AcademyGradPageModel (畢業成績頁資料)');

    suite.test('戰法格：有名的依序放，剩下補一格「空位（還有 n 個）」，上限 3', () => {
        assert.equals(tacticCells(['A', 'B']).join('|'), 'A|B|空位（還有 1 個）');
        assert.equals(tacticCells([]).join('|'), '空位（還有 3 個）');
        assert.equals(tacticCells(['A', 'B', 'C', 'D']).length, 3, '超過上限截斷');
    });

    suite.test('因子格：有的依序放，沒有補「未取得」一格，上限 2', () => {
        assert.equals(factorCells(['F1']).join('|'), 'F1|未取得');
        assert.equals(factorCells([]).join('|'), '未取得');
    });

    suite.test('評級與評級分：評級沿用 result.grade，評級分照輸入顯示', () => {
        const view = gradPageView(input());
        assert.equals(view.grade, 'B');
        assert.equals(view.scoreLabel, '結業評級分 596（B）');
        assert.equals(view.subtitle, '學府・結業（第 36 回合）');
    });

    suite.test('五維依 ACADEMY_STAT_KEYS 順序，值照輸入，比例夾在 0～100', () => {
        const view = gradPageView(input({ stats: { str: 150, lea: 70, int: 64, pol: 55, cha: -3 } as Record<AcademyStatKey, number> }));
        assert.equals(view.stats.length, ACADEMY_STAT_KEYS.length);
        assert.equals(view.stats[0].pct, 100);
        assert.equals(view.stats[4].pct, 0);
        assert.equals(view.stats[4].value, -3, '值照輸入，不改');
    });

    suite.test('戰法名查不到就寫「一門戰法」，不編名字；有查到就用查到的名', () => {
        const unknown = gradPageView(input());
        assert.equals(unknown.tactics[0], '一門戰法');
        const named = gradPageView(input({ tacticName: (id) => (id === 'tactic-long-spear' ? '長槍突刺' : undefined) }));
        assert.equals(named.tactics[0], '長槍突刺');
        assert.equals(named.tactics[1], '一門戰法');
        assert.equals(named.tactics[2], '空位（還有 1 個）');
    });

    suite.test('傳承因子：查不到名就用 key；沒有因子補「未取得」', () => {
        const view = gradPageView(input());
        assert.equals(view.factors[0], 'zhang-fei-brave');
        assert.equals(view.factors[1], '未取得');
        const none = gradPageView(input({ result: result({ graduationFactors: [] }) }));
        assert.equals(none.factors[0], '未取得');
    });

    return suite;
}
