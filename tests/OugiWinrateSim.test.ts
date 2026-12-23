/**
 * OugiWinrateSim.test.ts — 配對勝率模擬腳本 smoke（兩局能跑完、同種子重跑結果相同）
 */
import { assert, TestSuite } from './TestRunner';
import { loadRoster, runPair, summarize } from '../tools_node/ougi-winrate-sim';

export function createOugiWinrateSimSuite(): TestSuite {
    const suite = new TestSuite('OugiWinrateSim (配對勝率模擬 smoke)');
    const roster = loadRoster();
    const opponent = roster[Math.floor(roster.length / 2)];

    suite.test('兩對能跑完並算出摘要', () => {
        const records = [1, 2].map((s) => runPair(s, opponent, roster));
        const s = summarize(records, opponent.id);
        assert.equals(2, s.pairs);
        assert.isTrue(Number.isFinite(s.diffPp) && Number.isFinite(s.sePp));
    });

    suite.test('同種子重跑結果逐欄位相同', () => {
        assert.equals(JSON.stringify(runPair(7, opponent, roster)), JSON.stringify(runPair(7, opponent, roster)));
    });

    return suite;
}
