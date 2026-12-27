// @spec-source → 每季換季後大廳看得到「這一季的正事」，按下去到得了
import { TestSuite, assert } from './TestRunner';
import { createEmptyYear1GoalsState, getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { firstYearGoalTable } from '../assets/scripts/core/systems/FirstYearGoals';
import { Year1GoalsController } from '../assets/scripts/ui/core/Year1GoalsController';

const viewAt = (season: number | null, completed: string[] = [], yearsLater = 0) => {
    const base = getYear1GoalTable();
    const state = createEmptyYear1GoalsState();
    state.completed.push(...completed);
    return new Year1GoalsController({
        session: { year1Goals: state, currentYear: base.year + yearsLater, hasNurtureChild: false, markYear1GoalClaimed: async () => undefined, excludeFromYearSilverIncome: () => undefined },
        claim: async () => ({ ok: false } as never),
        t: (key: string) => key,
        toast: () => undefined,
        table: season === null ? base : firstYearGoalTable(base, season),
        focusSeason: () => season,
    }).getView();
};

export function createFirstYearSeasonTaskSuite(): TestSuite {
    const suite = new TestSuite('FirstYearSeasonTask（這一季的正事）');

    suite.test('四季各指到本季那一件，前一季沒做也不卡住', () => {
        const seen = [1, 2, 3, 4].map((s) => viewAt(s));
        assert.equals('year1.first.learn.errand_guild_v2,year1.first.work.summer_guild_v2,year1.first.defend.sortie_v2', seen.slice(0, 3).map((v) => v.nextActionText).join(','));
        assert.equals('street,street,battle,battle', seen.map((v) => v.nextAction).join(','));
        assert.isTrue(seen.every((v) => v.progressText.startsWith('這一季的正事')));
    });

    suite.test('本季做完：不預告下一季、沒有前往', () => {
        const view = viewAt(1, ['y1_first_talk', 'y1_meet_youths']);
        assert.equals('這一季的正事做完了。還可以打工、練手藝，或推進季節', view.nextActionText);
        assert.equals(null, view.nextAction);
        assert.equals('這一季的正事　已完成', view.progressText);
    });

    suite.test('本季做完但之前欠的還在：補欠的', () => {
        assert.equals('year1.first.learn.errand_guild_v2', viewAt(2, ['y1_first_affairs', 'y1_first_friend']).nextActionText);
    });

    suite.test('第二年春天只講入學，不追第一年沒做完的', () => {
        const view = viewAt(1, [], 1);
        assert.equals('year1.first.enroll.action', view.nextActionText);
        assert.equals('academy', view.nextAction);
    });

    suite.test('一般存檔不變', () => {
        assert.isTrue(viewAt(null).progressText.startsWith('year1.panel.step'));
    });

    return suite;
}
