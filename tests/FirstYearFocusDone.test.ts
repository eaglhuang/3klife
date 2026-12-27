/**
 * FirstYearFocusDone.test.ts — 本季正事做完的提示、歲末「推進季節」、入學令明年用
 */
import { assert, TestSuite } from './TestRunner';
import { claimer, mountPanel, newGame, nextSeason, practice, withFlag } from './FirstYearSpringStreet.test';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { firstYearFlowConfig } from '../assets/scripts/core/systems/FirstYearFlow';
import { firstYearGoalTable } from '../assets/scripts/core/systems/FirstYearGoals';
import { getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { year1CardFit } from '../assets/scripts/ui/core/Year1CardFit';
import { year1PortraitLines } from '../assets/scripts/ui/core/Year1GoalsController';
import { bagDetail } from '../assets/scripts/ui/coreux/BagModel';
import { bagText } from '../assets/scripts/ui/coreux/BagText';

export function createFirstYearFocusDoneSuite(): TestSuite {
    const suite = new TestSuite('FirstYearFocusDone');

    suite.test('春天兩步做完：說本季做完、不預告夏天、沒有前往；到夏天又指路', () => withFlag(true, async () => {
        const session = await newGame();
        const panel = await mountPanel();
        practice(session);
        for (const id of firstYearFlowConfig().youthIds) await session.markGeneralFirstMet(id);
        await claimer(session).settle();
        assert.equals('這一季的正事做完了。還可以打工、練手藝，或推進季節', panel.view().hintText);
        assert.equals(null, panel.view().nextAction);
        assert.equals('可打工、練手藝，或推進季節', year1PortraitLines(panel.view()).second);
        // 手機橫拿（縮放 0.36）：短句用原字級放得下，不再往下縮
        const fit = year1CardFit(null, 0.36);
        assert.isTrue(fit.font * 0.36 >= 12 && year1PortraitLines(panel.view()).second.length * fit.font <= fit.textWidth);
        await nextSeason(session);
        assert.equals('street', panel.view().nextAction);
    }));

    suite.test('歲末結算只在冬天給推進季節，按下去走推進流程', () => withFlag(true, async () => {
        const goal = (season: number) => firstYearGoalTable(getYear1GoalTable(), season).goals.find((g) => g.id === 'y1_top3_sprint')!;
        assert.equals(undefined, goal(3).nextAction);
        assert.equals('season', goal(4).nextAction);
        await newGame();
        let advanced = 0;
        const panels = require('../assets/scripts/ui/scenes/lobby/LobbySeasonPanels');
        panels.runYear1GoalsNext({ year1Goals: { getView: () => ({ nextAction: 'season' }) }, advanceSeason: () => { advanced++; } });
        assert.equals(1, advanced);
        assert.isTrue(!!services().session);
    }));

    suite.test('入學令說明：第一年多一句明年春天入學用', () => {
        const row = { itemId: 'ITEM_ADMISSION_TOKEN', name: '入學令', count: 1, category: '特殊' } as never;
        assert.equals('培育子嗣入學的時候用。明年春天入學用。', bagDetail(row, '', bagText(), true).about);
        assert.equals('培育子嗣入學的時候用。', bagDetail(row, '', bagText()).about);
    });

    return suite;
}
