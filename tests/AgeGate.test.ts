// AgeGate 抽出（R16）：邊界值與抽出前實跑結果逐一相同。
import { TestSuite, assert } from './TestRunner';
import { ADULT_ONLY_AGE, isAdultAge, isAtLeast } from '../assets/scripts/shared/rules/AgeGate';
import * as gate from '../assets/scripts/core/systems/AdultGate';
import { becomeConfidants, marryConfidants } from '../assets/scripts/core/life/LifeBonds';
import { evaluateBondStage } from '../assets/scripts/core/life/LifeBondStages';
import { pickMilestoneCompanion, type MilestonePickSources } from '../assets/scripts/core/life/MilestonePick';

// [年齡, 主閘, 婚戀線]；婚戀線沿用原本的 (age ?? 0) >= 18，所以 Infinity、數字字串會過
const CASES: ReadonlyArray<readonly [unknown, boolean, boolean]> = [
    [-1, false, false], [0, false, false], [17, false, false], [17.999, false, false], [18, true, true], [19, true, true],
    [undefined, false, false], [null, false, false], [NaN, false, false], [-Infinity, false, false], [Infinity, false, true],
    ['17', false, false], ['18', false, true],
];

export function createAgeGateSuite(): TestSuite {
    const suite = new TestSuite('AgeGate');

    suite.test('主閘邊界；AdultGate 轉出同一個函式', () => {
        assert.equals(18, ADULT_ONLY_AGE);
        assert.isTrue(gate.isAdultAge === isAdultAge && gate.ADULT_ONLY_AGE === ADULT_ONLY_AGE);
        for (const [age, adult] of CASES) {
            assert.equals(adult, isAdultAge(age), String(age));
            gate.setActualAgeSource(() => age as number);
            assert.equals(adult, gate.isAdultId('g'), String(age));
        }
        gate.setActualAgeSource(null);
    });

    suite.test('結親、姻緣階段、大事紀配偶的邊界', () => {
        const groom = { id: 'g_a', age: 25, female: false };
        const made = becomeConfidants([], groom, { id: 'g_b', age: 25, female: true }, 100, 1);
        if (!made.ok) throw new Error(made.reason);
        for (const [raw, , ok] of CASES) {
            const age = raw as number;
            const bride = { id: 'g_b', age, female: true };
            assert.equals(ok, isAtLeast(age, 18), String(raw));
            assert.equals(ok, marryConfidants(made.bonds, groom, bride, 100, 2).ok, String(raw));
            const stage = evaluateBondStage({ line: 'romance', a: groom, b: bride, currentStage: 0, otherLineStage: 0, friendship: 100, deeds: {} });
            assert.equals(ok ? null : 'underage', stage.blocked, String(raw));
            const src: MilestonePickSources = {
                people: [bride], isOwnSide: () => true, affinity: () => 0, relationsOf: () => [], lordId: null, spouseIds: () => [],
                swornBrothers: () => [], nemeses: () => [], historicalType: () => null, lifeSpouseOf: () => bride.id, ancestorDistance: () => null,
            };
            assert.equals(ok ? bride.id : null, pickMilestoneCompanion('SPOUSE', groom, src).personId, String(raw));
        }
    });

    return suite;
}
