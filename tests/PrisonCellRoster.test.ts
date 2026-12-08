/**
 * PrisonCellRoster.test.ts — 監獄列表與探望（純邏輯）
 *
 * 鎖住：被關季數計算（不為負）、列表保持關押順序、產出數值帶入、探望台詞決定性、
 * 空監獄不報錯、選不存在的人會被拒絕。
 */
import { assert, TestSuite } from './TestRunner';
import { buildPrisonCellRows, pickVisitLine, PRISON_VISIT_LINES, seasonsHeldOf } from '../assets/scripts/core/systems/PrisonCell';
import type { PrisonEntry } from '../assets/scripts/core/systems/PrisonerOfWar';
import { PrisonCellController } from '../assets/scripts/ui/core/PrisonCellController';
import { createPrisonState } from '../assets/scripts/core/systems/PrisonerOfWar';

function entry(uid: string, name: string, season: number): PrisonEntry {
    return { targetUid: uid, targetName: name, imprisonedSeason: season, yieldPerSeason: { intel: 3, resource: 40 } };
}

export function createPrisonCellRosterSuite(): TestSuite {
    const suite = new TestSuite('PrisonCellRoster (監獄列表與探望)');

    suite.test('被關季數：現在減入獄季，不為負；缺值回 null', () => {
        assert.equals(5, seasonsHeldOf(10, 15));
        assert.equals(0, seasonsHeldOf(15, 15));
        assert.equals(0, seasonsHeldOf(20, 15));
        assert.equals(null, seasonsHeldOf(Number.NaN, 15));
        assert.equals(null, seasonsHeldOf(undefined as unknown as number, 15));
    });

    suite.test('列表保持關押順序，帶入季數與每季產出', () => {
        const rows = buildPrisonCellRows([entry('A', '甲', 2), entry('B', '乙', 7)], 9);
        assert.equals('A', rows[0].targetUid);
        assert.equals('乙', rows[1].targetName);
        assert.equals(7, rows[0].seasonsHeld);
        assert.equals(2, rows[1].seasonsHeld);
        assert.equals(3, rows[0].intelPerSeason);
        assert.equals(40, rows[0].resourcePerSeason);
    });

    suite.test('探望台詞：同一人同一季決定性，且一定來自台詞表', () => {
        const a = pickVisitLine('E_LvBu_01', 12);
        assert.equals(a, pickVisitLine('E_LvBu_01', 12));
        assert.isTrue(PRISON_VISIT_LINES.includes(a));
        assert.isTrue(PRISON_VISIT_LINES.includes(pickVisitLine('X', 1)));
    });

    suite.test('空監獄：列表為空、探望回 null、選人失敗', () => {
        const session = { prison: createPrisonState(), totalSeasonsElapsed: 4 };
        const c = new PrisonCellController({ session });
        assert.lengthEquals(0, c.rows());
        assert.equals(null, c.selectedUid);
        assert.equals(null, c.visit());
        assert.isFalse(c.select('nobody'));
    });

    suite.test('控制器：預設選第一位，選定後探望有台詞', () => {
        const prison = createPrisonState();
        prison.prisoners = [entry('A', '甲', 1), entry('B', '乙', 2)];
        const session = { prison, totalSeasonsElapsed: 5 };
        const c = new PrisonCellController({ session });
        assert.equals('A', c.selectedUid);
        assert.isTrue(c.select('B'));
        assert.equals('B', c.selectedUid);
        const line = c.visit();
        assert.isTrue(line !== null && PRISON_VISIT_LINES.includes(line));
    });

    return suite;
}
