import assert from 'node:assert/strict';
import {
    archiveYearEndHonorRecord,
    buildYearEndHonorRecord,
    createInitialYearPreview,
    getHonorWallDisplayList,
    migrateHonorWallSaveSlice,
    updateSeasonHonorSnapshot,
} from '../assets/scripts/core/systems/HonorWallModel';
import { TestSuite } from './TestRunner';

export function createHonorWallModelSuite(): TestSuite {
    const suite = new TestSuite('HonorWallModel');
    suite.test('HonorWallModel：規格斷言（原頂層 assert 全數保留）', () => {
        // 1. 舊存檔遷移相容
        const migrated = migrateHonorWallSaveSlice(undefined);
        assert.deepEqual(migrated.honorWallRecords, []);
        assert.equal(migrated.currentYearSnapshot, null);

        // 2. 開局首年即可見進行中預覽卡片
        const initialList = getHonorWallDisplayList(migrated, 1);
        assert.equal(initialList.length, 1);
        assert.equal(initialList[0].year, 1);
        assert.equal(initialList[0].isPreview, true);

        // 3. 每季快照更新
        const q2 = updateSeasonHonorSnapshot(migrated, {
            year: 1,
            playerRank: 3,
            playerScore: 980,
            topThree: [],
            badgeUnlocked: null,
            speechSummaryKey: '',
        });
        assert.equal(q2.currentYearSnapshot?.playerRank, 3);
        assert.equal(q2.currentYearSnapshot?.playerScore, 980);

        // 4. 年末正式歸檔並清空當季快照
        const archived = archiveYearEndHonorRecord(q2, {
            year: 1,
            playerRank: 2,
            playerScore: 1240,
            topThree: [
                { rank: 1, familyName: '荀氏', leaderGeneralId: 'xun-yu', score: 1380, isPlayer: false },
                { rank: 2, familyName: '主公府', leaderGeneralId: 'zhao-yun', score: 1240, isPlayer: true },
                { rank: 3, familyName: '張氏', leaderGeneralId: 'zhang-zhao', score: 1120, isPlayer: false },
            ],
            badgeUnlocked: null,
            speechSummaryKey: 'ui.ceremony.speech.1',
        });
        assert.equal(archived.currentYearSnapshot, null);
        assert.equal(archived.honorWallRecords.length, 1);
        assert.equal(archived.honorWallRecords[0].playerRank, 2);

        // 5. 超過 maxStoredYears 裁除次要欄位
        let many = archived;
        for (let y = 2; y <= 52; y++) {
            many = archiveYearEndHonorRecord(many, {
                year: y,
                playerRank: 1,
                playerScore: 1500 + y,
                topThree: [],
                badgeUnlocked: 'three_peat_famous_house',
                speechSummaryKey: `ui.ceremony.speech.${y}`,
            }, 50);
        }
        assert.equal(many.honorWallRecords.length, 52);
        assert.equal(many.honorWallRecords[51].speechSummaryKey, '');
        assert.equal(many.honorWallRecords[51].badgeUnlocked, null);
        assert.equal(createInitialYearPreview(1).isPreview, true);

        console.log('HonorWallModel.test.ts passed');
    });
    suite.test('HonorWallModel：典禮榜單歸檔後存讀往返仍在，同年不重複', () => {
        const standings = [
            { id: 'xun-yu', name: '荀氏', rank: 1, score: 1380, isPlayer: false },
            { id: 'player', name: '主公府', rank: 2, score: 1240, isPlayer: true },
            { id: 'zhang-zhao', name: '張氏', rank: 3, score: 1120, isPlayer: false },
            { id: 'npc-4', name: '陳氏', rank: 4, score: 900, isPlayer: false },
        ];
        const record = buildYearEndHonorRecord(1, standings);
        assert.equal(record.playerRank, 2);
        assert.equal(record.playerScore, 1240);
        assert.equal(record.topThree.length, 3);
        assert.equal(record.topThree[1].isPlayer, true);

        const archived = archiveYearEndHonorRecord(migrateHonorWallSaveSlice(null), record);
        assert.equal(archived.honorWallRecords.length, 1);

        // 存檔 JSON 往返後仍在
        const roundTrip = migrateHonorWallSaveSlice(JSON.parse(JSON.stringify(archived)));
        assert.equal(roundTrip.honorWallRecords.length, 1);
        assert.equal(roundTrip.honorWallRecords[0].year, 1);
        assert.equal(roundTrip.honorWallRecords[0].playerRank, 2);
        assert.equal(roundTrip.honorWallRecords[0].topThree[0].familyName, '荀氏');

        // 同一年再歸檔一次：仍只有一筆（歸檔函式本身以年份去重）
        const again = archiveYearEndHonorRecord(roundTrip, record);
        assert.equal(again.honorWallRecords.length, 1);
    });

    return suite;
}
