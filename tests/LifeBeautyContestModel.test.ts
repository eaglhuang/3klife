/**
 * LifeBeautyContestModel.test.ts — 生活圈美女大會名次表（純邏輯）
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildPlayerEntries, placeholderContestStats, runContestBoard, CONTEST_BOARD_VISIBLE, CONTEST_PLAYER_MAX,
} from '../assets/scripts/ui/life/LifeBeautyContestModel';

const players = [
    { id: 'g1', name: '甲', gender: '女' },
    { id: 'g2', name: '乙', gender: '男' },
    { id: 'g3', name: '丙', gender: '女' },
    { id: 'g1', name: '甲重複', gender: '女' },
    { id: 'g4', name: '丁', gender: '女' },
    { id: 'g5', name: '戊', gender: '女' },
];

export function createLifeBeautyContestModelSuite(): TestSuite {
    const suite = new TestSuite('LifeBeautyContestModel');

    suite.test('BC-LIFE-01 報名只收女將、去重、上限 3 人', () => {
        const entries = buildPlayerEntries(players, (g) => g.gender === '女');
        assert.equals(CONTEST_PLAYER_MAX, 3);
        assert.equals(entries.map((e) => e.id).join(','), 'g1,g3,g4');
    });

    suite.test('BC-LIFE-02 占位能力值同 id 必同值、落在 45～85', () => {
        const a = placeholderContestStats('g1');
        const b = placeholderContestStats('g1');
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        for (const k of ['talent', 'poetry', 'poise', 'popularity'] as const) {
            assert.inRange(a[k], 45, 85);
        }
    });

    suite.test('BC-LIFE-03 名次表 64 人、名次 1 起不重複、前 8 名有名望', () => {
        const board = runContestBoard({ season: 3, citySeed: 'life', players: buildPlayerEntries(players, (g) => g.gender === '女'), npcs: [] });
        assert.equals(board.totalEntrants, 64);
        assert.equals(board.rows.length, 64);
        const ids = new Set(board.rows.map((r) => r.id));
        assert.equals(ids.size, 64);
        board.rows.forEach((r, i) => assert.equals(r.rank, i + 1));
        assert.equals(board.rows.slice(0, 8).every((r) => r.stage === 'stage.final'), true);
        assert.greaterOrEqual(0, board.rows.slice(8).filter((r) => r.fame > 0).length);
        assert.greaterOrEqual(1, board.rows.slice(0, 8).filter((r) => r.fame > 0).length);
    });

    suite.test('BC-LIFE-04 畫面只列前 32 名，其餘計入 hiddenCount', () => {
        const board = runContestBoard({ season: 3, citySeed: 'life', players: [], npcs: [] });
        assert.equals(board.visibleRows.length, CONTEST_BOARD_VISIBLE);
        assert.equals(board.hiddenCount, 64 - CONTEST_BOARD_VISIBLE);
        assert.equals(board.podium.length, 3);
    });

    suite.test('BC-LIFE-05 同輸入同名次表（可重現）', () => {
        const input = { season: 5, citySeed: 'life', players: buildPlayerEntries(players, (g) => g.gender === '女'), npcs: [] };
        assert.equals(JSON.stringify(runContestBoard(input)), JSON.stringify(runContestBoard(input)));
    });

    return suite;
}
