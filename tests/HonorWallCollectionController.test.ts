import assert from 'node:assert/strict';
import {
    archiveYearEndHonorRecord,
    migrateHonorWallSaveSlice,
    updateSeasonHonorSnapshot,
} from '../assets/scripts/core/systems/HonorWallModel';
import { HonorWallCollectionController } from '../assets/scripts/ui/core/HonorWallCollectionController';
import { TestSuite } from './TestRunner';

export function createHonorWallCollectionControllerSuite(): TestSuite {
    const suite = new TestSuite('HonorWallCollectionController');
    suite.test('HonorWallCollectionController：規格斷言（原頂層 assert 全數保留）', () => {
        const mockT = (key: string, ...args: string[]): string => `${key}:${args.join(',')}`;

        // 1. 首年開局空歷史時，依然有「今年進行中」置頂預覽卡片，且 emptyNotice 顯示提示
        const ctrl = new HonorWallCollectionController();
        const initSlice = migrateHonorWallSaveSlice(null);
        ctrl.open(initSlice, 1, (id) => `徽章(${id})`);

        const emptyView = ctrl.getView(mockT);
        assert.equal(emptyView.open, true);
        assert.equal(emptyView.actives.yearCard0, true);
        assert.equal(emptyView.actives.emptyNotice, true);
        assert.equal(emptyView.progress.recordedYears, 0);
        assert.equal(emptyView.selectedYear, 1);

        // 2. 第 1 年每季快照 + 年末結算後，正式歸檔並更新獎勵徽章計數
        const q3 = updateSeasonHonorSnapshot(initSlice, {
            year: 1,
            playerRank: 2,
            playerScore: 1080,
            topThree: [],
            badgeUnlocked: null,
            speechSummaryKey: '',
        });
        const y1Done = archiveYearEndHonorRecord(q3, {
            year: 1,
            playerRank: 1,
            playerScore: 1450,
            topThree: [
                { rank: 1, familyName: '主公府', leaderGeneralId: 'zhao-yun', score: 1450, isPlayer: true },
                { rank: 2, familyName: '荀氏', leaderGeneralId: 'xun-yu', score: 1320, isPlayer: false },
                { rank: 3, familyName: '張氏', leaderGeneralId: 'zhang-zhao', score: 1180, isPlayer: false },
            ],
            badgeUnlocked: 'three_peat_famous_house',
            speechSummaryKey: 'ui.ceremony.speech.1',
        });

        ctrl.open(y1Done, 2, (id) => `徽章[${id}]`);
        ctrl.selectYear(1);
        const y1View = ctrl.getView(mockT);
        assert.equal(y1View.actives.emptyNotice, false);
        assert.equal(y1View.progress.recordedYears, 1);
        assert.equal(y1View.progress.unlockedBadges, 1);
        assert.equal(y1View.actives.badgeLabel, true);
        assert.equal(y1View.texts.badgeLabel.includes('徽章[three_peat_famous_house]'), true);

        console.log('HonorWallCollectionController.test.ts passed');
    });
    return suite;
}
