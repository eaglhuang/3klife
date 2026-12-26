/**
 * OutingRetreatMorale.test.ts — 主動撤退不扣民心；被迫返回照原本扣。
 */
import { TestSuite, assert } from './TestRunner';
import { resultToDelta } from '../assets/scripts/core/outing/OutingWriteback';
import { retreatDelta, voluntaryRetreatDelta } from '../assets/scripts/core/outing/OutingRetreat';
import { forcedCloseSettle } from '../assets/scripts/core/outing/OutingInflight';

export function createOutingRetreatMoraleSuite(): TestSuite {
    const suite = new TestSuite('OutingRetreatMorale (撤退民心規則)');

    suite.test('主動撤退零勝場：原本 -1，主動撤退後不扣（0）', () => {
        const full = resultToDelta(0, 2, 1, false);
        assert.equals(-1, full.morale ?? 0);
        const v = voluntaryRetreatDelta(retreatDelta(full));
        assert.equals(0, v.morale ?? 0);
    });

    suite.test('主動撤退有勝場：正的民心照留（七成）', () => {
        const full = resultToDelta(2, 3, 1.5, false);
        const v = voluntaryRetreatDelta(retreatDelta(full));
        assert.equals(retreatDelta(full).morale, v.morale);
        assert.isTrue((v.morale ?? 0) > 0);
    });

    suite.test('被迫返回（沒有 voluntary）照原本扣：零勝場仍是 -1', () => {
        const forced = retreatDelta(resultToDelta(0, 2, 1, false));
        assert.equals(-1, forced.morale ?? 0);
    });

    suite.test('voluntaryRetreatDelta 不動其他欄位、不改原物件', () => {
        const src = { morale: -2, security: 3, grain: -1 };
        const v = voluntaryRetreatDelta(src);
        assert.equals(0, v.morale ?? 0);
        assert.equals(3, v.security ?? 0);
        assert.equals(-1, v.grain ?? 0);
        assert.equals(-2, src.morale);
    });

    suite.test('強制關閉的自動撤退走 voluntary：零勝場不扣民心，且仍是撤退（不給盲盒）', () => {
        const p = forcedCloseSettle({ wins: 0, stages: 2, rewardMult: 1 });
        assert.equals(true, p.retreated);
        assert.equals(true, p.voluntary);
        assert.equals(false, p.perfect);
        const v = voluntaryRetreatDelta(retreatDelta(resultToDelta(p.wins, p.stages, p.rewardMult, p.perfect)));
        assert.equals(0, v.morale ?? 0);
    });

    return suite;
}
