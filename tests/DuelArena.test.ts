// @spec-source → 戰場武將單挑對決與斬將功能規格書.md §6 R1（PROG-2-10578）
/**
 * DuelArena.test.ts — 鎖住單挑站位在棋盤格內（資料檔與預設一致、壞欄位退回、落點不出界、接線）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    DEFAULT_BATTLE_DUEL_ARENA,
    parseBattleDuelArenaConfig,
    resolveDuelArenaGridPoint,
} from '../assets/scripts/core/systems/BattleDuelArena';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8');

export function createDuelArenaSuite(): TestSuite {
    const suite = new TestSuite('DuelArena (單挑站位 PROG-2-10578)');

    suite.test('資料檔與程式預設一致', () => {
        const json = JSON.parse(read('assets/resources/data/battle-duel-arena.json'));
        assert.equals(JSON.stringify(DEFAULT_BATTLE_DUEL_ARENA), JSON.stringify(parseBattleDuelArenaConfig(json)));
    });

    suite.test('壞欄位逐欄退回預設、超界夾到 0~1', () => {
        assert.equals(JSON.stringify(DEFAULT_BATTLE_DUEL_ARENA), JSON.stringify(parseBattleDuelArenaConfig(null)));
        const c = parseBattleDuelArenaConfig({ laneRatio: 'x', depthRatio: 9 });
        assert.equals(DEFAULT_BATTLE_DUEL_ARENA.laneRatio, c.laneRatio);
        assert.equals(1, c.depthRatio);
        assert.equals(0, parseBattleDuelArenaConfig({ laneRatio: -3 }).laneRatio);
    });

    suite.test('5 路 x 8 深度：預設落在棋盤正中央（路 2、深度 3.5）', () => {
        const p = resolveDuelArenaGridPoint(5, 8);
        assert.equals(2, p.lane);
        assert.equals(3.5, p.depth);
    });

    suite.test('任何比例的落點都在格子範圍內；退化棋盤不出負值', () => {
        for (const lr of [0, 0.3, 1]) for (const dr of [0, 0.7, 1]) {
            const p = resolveDuelArenaGridPoint(5, 8, { laneRatio: lr, depthRatio: dr });
            assert.isTrue(p.lane >= 0 && p.lane <= 4 && p.depth >= 0 && p.depth <= 7);
        }
        const d = resolveDuelArenaGridPoint(0, 0);
        assert.equals(0, d.lane);
        assert.equals(0, d.depth);
    });

    suite.test('UnitRenderer 單挑站位改走棋盤格內（不再往場邊外延）', () => {
        const src = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(src.includes('resolveDuelArenaGridPoint'), '應使用 resolveDuelArenaGridPoint');
        assert.isTrue(!src.includes('DUEL_SIDELINE_LANES'), '不應再有場邊外延常數');
    });

    return suite;
}
