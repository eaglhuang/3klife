// @spec-source → 第一年畫面指引：目標卡叫得回、第 6 步說明何時結算、沒孩子時指去結親
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { createEmptyYear1GoalsState, getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { Year1GoalsController } from '../assets/scripts/ui/core/Year1GoalsController';

const read = (p: string): string => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

const viewAt = (doneBefore: number, hasNurtureChild: boolean, t = (key: string, ...args: string[]) => [key, ...args].join('|')) => {
    const table = getYear1GoalTable();
    const state = createEmptyYear1GoalsState();
    state.completed.push(...table.goals.slice(0, doneBefore).map((g) => g.id));
    return new Year1GoalsController({
        session: { year1Goals: state, currentYear: table.year, hasNurtureChild, markYear1GoalClaimed: async () => undefined, excludeFromYearSilverIncome: () => undefined },
        claim: async () => ({ ok: false } as never),
        t,
        toast: () => undefined,
    }).getView();
};

export function createFirstYearGuideSuite(): TestSuite {
    const suite = new TestSuite('FirstYearGuide（第一年畫面指引）');

    suite.test('六步每一步都有導向，完成一步就換下一步', () => {
        const table = getYear1GoalTable();
        const seen = table.goals.map((_g, i) => viewAt(i, true));
        assert.equals('battle,gacha,domestic,bonding,nurture,generalList', seen.map((v) => v.nextAction).join(','));
        assert.equals(6, new Set(seen.map((v) => v.hintText)).size);
    });

    suite.test('第 5 步沒有孩子：改去結親，字也跟著改', () => {
        const view = viewAt(4, false);
        assert.equals('bonding', view.nextAction);
        assert.equals('先結親生個孩子，再回來陪孩子', view.nextActionText);
        assert.equals('nurture', viewAt(4, true).nextAction);
    });

    suite.test('第 6 步說明要推進到年底才結算', () => {
        // 整句一個鍵、目標文字當參數；缺字時中文原句帶入同一參數
        assert.equals('year1.goal.top3_sprint.line|year1.goal.top3_sprint.action_roster', viewAt(5, true).nextActionText);
        assert.equals('year1.goal.top3_sprint.action_roster，推進到年底就會結算', viewAt(5, true, (key: string) => key).nextActionText);
        assert.equals('generalList', viewAt(5, true).nextAction);
    });

    suite.test('整頁或季末小報收掉的目標卡記得叫回來', () => {
        const scene = read('assets/scripts/ui/scenes/LobbyScene.ts');
        assert.contains(scene, 'panel.node.active = false; this._year1HiddenByPanel = true; return;');
        assert.contains(scene, '|| this._seasonNewsShowing)');
    });

    return suite;
}
