/**
 * AcademyEventPageModel.test.ts — 突發事件與期中考成績頁的資料轉換（選項上限、效果字、達標判定、五維順序）。
 */
import { TestSuite, assert } from './TestRunner';
import { eventPageView, midtermPageView } from '../assets/scripts/ui/coreux/AcademyEventPageModel';
import type { AcademyEventViewModel } from '../assets/scripts/ui/core/AcademyEventView';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function eventVm(optionCount: number): AcademyEventViewModel {
    const options = Array.from({ length: optionCount }, (_, i) => ({ id: `opt-${i}`, label: `選項${i}`, statDelta: { str: i + 1 } }));
    return { event: { source: 'school', id: 'ev-1', title: '學堂要辯論', description: '你要上台嗎？', options }, turn: 10, childName: '張苞' };
}

function stats(v: number): Record<AcademyStatKey, number> {
    return { str: v, lea: v, int: v, pol: v, cha: v } as Record<AcademyStatKey, number>;
}

export function createAcademyEventPageModelSuite(): TestSuite {
    const suite = new TestSuite('AcademyEventPageModel (突發事件與期中考成績頁資料)');

    suite.test('事件頁：選項最多 3 個、順序保留、焦點不預選', () => {
        const view = eventPageView({ vm: eventVm(4), heroId: 'zhang-bao' });
        assert.equals(view.choices.length, 3, '上限 3');
        assert.equals(view.choices[0].label, '選項0');
        assert.equals(view.choices[2].label, '選項2');
        assert.isTrue(view.choices.every((c) => !c.focus));
    });

    suite.test('事件頁：標題、內文、回合、學子名與頭像照來源填', () => {
        const view = eventPageView({ vm: eventVm(2), heroId: 'zhang-bao' });
        assert.equals(view.title, '學堂要辯論');
        assert.equals(view.line, '你要上台嗎？');
        assert.equals(view.turnLabel, '第 10 回合');
        assert.equals(view.heroName, '張苞');
        assert.equals(view.heroId, 'zhang-bao');
        assert.equals(view.speakerId, 'zhang-bao');
    });

    suite.test('事件頁：沒有學子名時不編名字', () => {
        const vm = eventVm(2);
        vm.childName = undefined;
        const view = eventPageView({ vm, heroId: '' });
        assert.equals(view.heroName, '');
        assert.equals(view.speaker, '');
    });

    suite.test('期中考：五維依 ACADEMY_STAT_KEYS 順序，每維一列，值照輸入、比例夾在 0～100', () => {
        const view = midtermPageView({ turn: 24, stats: { ...stats(50), str: 120, cha: -5 } as Record<AcademyStatKey, number>, heroName: '趙雲', heroId: 'zhao-yun' });
        assert.equals(view.stats.length, ACADEMY_STAT_KEYS.length);
        assert.equals(view.stats[0].value, 120);
        assert.equals(view.stats[0].pct, 100, '超過上限夾 100');
        assert.equals(view.stats[4].pct, 0, '負值夾 0');
    });

    suite.test('期中考：達標判定沿用 midtermGoal 門檻，過與未過文字不同', () => {
        const goal = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
        const per = Math.ceil(goal / ACADEMY_STAT_KEYS.length);
        const pass = midtermPageView({ turn: 24, stats: stats(per), heroName: '趙雲', heroId: 'zhao-yun' });
        const miss = midtermPageView({ turn: 24, stats: stats(0), heroName: '趙雲', heroId: 'zhao-yun' });
        assert.equals(pass.verdict, '期中過關');
        assert.equals(miss.verdict, '期中未過');
        assert.isTrue(pass.comment.includes('達標'));
        assert.isTrue(miss.comment.includes('未達'));
    });

    suite.test('期中考：門檻可由呼叫端覆寫（測試用）', () => {
        const view = midtermPageView({ turn: 1, stats: stats(10), heroName: '趙雲', heroId: 'zhao-yun', threshold: 1 });
        assert.equals(view.verdict, '期中過關');
    });

    return suite;
}
