/**
 * TutorialScoutSkip — 首戰教學戰跳過戰前偵查（PROG-2-10741）測試
 *
 * 規則：還沒通關任何關卡（教學戰）時出陣不開戰前偵查面板，直接進戰場；
 * 通關過任何關卡後的一般關卡仍照舊詢問偵查。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { shouldAskScoutBeforeSortie } from '../assets/scripts/shared/BattleEntryParams';

import { readLobbySceneSources } from './helpers/readLobbySceneSources';
const ROOT = path.resolve(__dirname, '..');

export function createTutorialScoutSkipSuite(): TestSuite {
    const suite = new TestSuite('TutorialScoutSkip (教學戰跳過戰前偵查 PROG-2-10741)');

    suite.test('教學戰（尚未通關任何關卡）不詢問戰前偵查', () => {
        assert.isFalse(shouldAskScoutBeforeSortie([]));
    });

    suite.test('一般關卡（已通關過關卡）仍詢問戰前偵查', () => {
        assert.isTrue(shouldAskScoutBeforeSortie(['stage-1']));
        assert.isTrue(shouldAskScoutBeforeSortie(['stage-1', 'stage-2']));
    });

    suite.test('LobbyScene 的偵查入口接上教學戰跳過判斷', () => {
        const source = readLobbySceneSources();
        assert.isTrue(
            source.includes('if (!shouldAskScoutBeforeSortie(services().session.clearedStageIds)) return true;'),
            'LobbyScene._askScoutBeforeSortie 沒有教學戰跳過判斷',
        );
    });

    return suite;
}
