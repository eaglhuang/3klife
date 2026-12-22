/**
 * AttackTargetCity.test.ts — AI 來犯選守方城（PROG-2-12560）
 */
import { assert, TestSuite } from './TestRunner';
import { pickAttackTargetCity } from '../assets/scripts/core/world/AttackTargetCity';

export function createAttackTargetCitySuite(): TestSuite {
    const suite = new TestSuite('AttackTargetCity');
    // 相鄰表：A1-B1、A1-B2、A2-B3（A 為攻方，B 為守方）
    const pairs = new Set(['A1|B1', 'B1|A1', 'A1|B2', 'B2|A1', 'A2|B3', 'B3|A2']);
    const adjacent = (a: string, b: string) => pairs.has(`${a}|${b}`);

    suite.test('多座相鄰時取守軍最少的一座', () => {
        const id = pickAttackTargetCity({
            attackerCityIds: ['A1'],
            defenderCities: [{ cityId: 'B1', garrison: 900 }, { cityId: 'B2', garrison: 300 }, { cityId: 'B3', garrison: 10 }],
            adjacent,
            defenderCapitalId: 'B3',
        });
        assert.equals('B2', id as string);
    });

    suite.test('守軍相同時依城 id 排序，結果可重現', () => {
        const id = pickAttackTargetCity({
            attackerCityIds: ['A1'],
            defenderCities: [{ cityId: 'B2', garrison: 100 }, { cityId: 'B1', garrison: 100 }],
            adjacent,
            defenderCapitalId: 'B3',
        });
        assert.equals('B1', id as string);
    });

    suite.test('沒有相鄰城時落到守方首府', () => {
        const id = pickAttackTargetCity({
            attackerCityIds: ['A9'],
            defenderCities: [{ cityId: 'B1', garrison: 1 }, { cityId: 'B2', garrison: 2 }],
            adjacent,
            defenderCapitalId: 'B2',
        });
        assert.equals('B2', id as string);
    });

    suite.test('守方沒有城也沒有首府時回傳 null', () => {
        const id = pickAttackTargetCity({ attackerCityIds: ['A1'], defenderCities: [], adjacent, defenderCapitalId: null });
        assert.isTrue(id === null);
    });

    return suite;
}
