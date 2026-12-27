/**
 * AmiLetterDeferred.test.ts — 名帖被彈窗上限擠掉後回大廳補出；目標鈕開名帖
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { firstYearGoalTable } from '../assets/scripts/core/systems/FirstYearGoals';
import { getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { AmiLetterDeferred } from '../assets/scripts/ui/core/AmiLetterDeferred';

export function createAmiLetterDeferredSuite(): TestSuite {
    const suite = new TestSuite('AmiLetterDeferred');

    suite.test('沒被擠掉：回大廳不補', () => {
        const d = new AmiLetterDeferred();
        d.leftHall();
        assert.isFalse(d.takeOnReturn());
    });

    suite.test('被擠掉：離開大廳再回來補一次，不重複', () => {
        const d = new AmiLetterDeferred();
        d.defer();
        assert.isFalse(d.takeOnReturn(), '還沒離開大廳不能馬上又跳');
        d.leftHall();
        d.leftHall();
        assert.isTrue(d.takeOnReturn());
        d.leftHall();
        assert.isFalse(d.takeOnReturn());
    });

    suite.test('接線：掛在整頁開關的同步上', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        const sync = scene.slice(scene.indexOf('private _syncSubpage('), scene.indexOf('private _suppressLobbyOverlays('));
        assert.contains(sync, 'if (open) this._amiDeferred.leftHall();');
        assert.contains(sync, 'this._amiDeferred.takeOnReturn()) this._showAmiTenLettersNow();');
        assert.contains(scene, "if (!lobbyPopupBudget.take('amiLetters')) { this._amiDeferred.defer(); return; }");
    });

    suite.test('目標鈕：秋、冬都開名帖，不是轉蛋', () => {
        const goal = (season: number) => firstYearGoalTable(getYear1GoalTable(), season).goals.find((g) => g.trigger.type === 'ami-letters')!;
        assert.equals(undefined, goal(2).nextAction);
        assert.equals('letters', goal(3).nextAction);
        assert.equals('letters', goal(4).nextAction);
        let opened = 0;
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const panels = require('../assets/scripts/ui/scenes/lobby/LobbySeasonPanels');
        panels.runYear1GoalsNext({ year1Goals: { getView: () => ({ nextAction: 'letters' }) }, showAmiLetters: () => { opened++; } });
        assert.equals(1, opened);
    });

    return suite;
}
