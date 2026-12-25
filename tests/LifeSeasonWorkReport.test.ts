/**
 * LifeSeasonWorkReport — 季報「武將們這季的工作」：人數、總額、可重現挑 3 位、在外不算
 */
import { assert, TestSuite } from './TestRunner';
import { seasonWorkReportLines } from '../assets/scripts/core/life/work/SeasonWorkReport';
import type { SeasonWorkLine } from '../assets/scripts/core/life/work/GeneralShift';

const tr = (_key: string, zh: string, ...args: string[]): string => zh.replace(/\{(\d+)\}/g, (_m, i) => args[Number(i)] ?? '');
const line = (generalId: string, gold = 16, note: SeasonWorkLine['note'] = 'full'): SeasonWorkLine =>
    ({ generalId, jobId: 'guard', gold, exp: {}, note });
const lines = [line('a'), line('b'), line('c'), line('d'), line('e', 12, 'quarrel'), line('f', 0, 'away')];
const run = (season: number, input = lines): string[] => seasonWorkReportLines(input, season, (id) => `名${id}`, tr);

export function createLifeSeasonWorkReportSuite(): TestSuite {
    const suite = new TestSuite('LifeSeasonWorkReport (季報打工段)');

    suite.test('標題、上班人數與總額；在外不算；挑 3 位寫工作與小事', () => {
        const out = run(3);
        assert.equals('【武將們這季的工作】', out[0]);
        assert.equals('5 人上班，一共賺了 76 金（工錢歸本人）', out[1]);
        assert.equals(5, out.length);
        for (const text of out.slice(2)) {
            assert.isTrue(/^名[a-e]（守城巡牆中）：.+/.test(text), text);
        }
    });

    suite.test('同一季同名單結果相同（與順序無關），沒人上班不出段落', () => {
        assert.equals(run(3).join('|'), run(3, [...lines].reverse()).join('|'));
        assert.equals(0, run(3, [line('f', 0, 'away')]).length);
        assert.equals(0, seasonWorkReportLines(undefined, 3, (id) => id, tr).length);
    });

    return suite;
}
