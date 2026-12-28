import { assert, TestSuite } from './TestRunner';
import { createEmptyYear1GoalsState, getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { Year1GoalsController } from '../assets/scripts/ui/core/Year1GoalsController';

export function createYear1MinorHeadSuite(): TestSuite {
    const suite = new TestSuite('Year1MinorHead');
    const view = (done: string[], adult: boolean) => {
        const table = getYear1GoalTable();
        const state = { ...createEmptyYear1GoalsState(), completed: done };
        return new Year1GoalsController({
            session: {
                year1Goals: state, currentYear: table.year, hasNurtureChild: false, isAdultHousehold: adult,
                markYear1GoalClaimed: async () => undefined, excludeFromYearSilverIncome: () => undefined,
            },
            claim: async () => ({ ok: false, replayed: false, silver: 0 }),
            t: (key: string) => key,
            toast: () => undefined,
        }).getView();
    };
    const THREE = ['y1_first_battle', 'y1_first_recruit', 'y1_first_affairs'];
    suite.test('未成年當家不提示娶親，改指下一件', () => {
        assert.equals('bonding', view(THREE, true).nextAction);
        assert.isTrue(view(THREE, false).nextAction !== 'bonding');
        assert.isTrue(!view(THREE, false).hintText.includes('spouse'));
    });
    suite.test('未成年當家沒有子嗣時不提示結親生子', () => {
        const done = [...THREE, 'y1_first_spouse'];
        assert.isTrue(view(done, true).nextActionText!.includes('先結親生個孩子'));
        const minor = view(done, false);
        assert.isTrue(minor.nextAction !== 'bonding' && !(minor.nextActionText ?? '').includes('結親'));
    });
    return suite;
}
