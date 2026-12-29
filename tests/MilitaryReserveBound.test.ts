/** 傷兵數量防呆：讀檔時只擋非有限數與超過安全整數範圍的值；小數照舊取整，負數行為不變。 */
import { assert, TestSuite } from './TestRunner';
import { normalizeMilitaryReserve } from '../assets/scripts/core/systems/MilitaryReserve';

export function createMilitaryReserveBoundSuite(): TestSuite {
    const suite = new TestSuite('MilitaryReserveBound');
    const base = { cityTroops: 2500, cityTroopsCap: 3000, recruitRegen: 750, food: 100, foodCap: 10000, woundedCamp: 0 };
    const wounded = (v: unknown) => normalizeMilitaryReserve({ ...base, woundedCamp: v }, 5).woundedCamp;

    suite.test('a. woundedCamp = 1e300 → 0（超過安全整數範圍）', () => {
        assert.equals(0, wounded(1e300));
    });

    suite.test('b. woundedCamp = 2^53 → 0（超出安全範圍）', () => {
        assert.equals(0, wounded(9007199254740992));
    });

    suite.test('c. woundedCamp = 12.5 → 12（取整，不變 0）', () => {
        assert.equals(12, wounded(12.5));
    });

    suite.test('d. woundedCamp = MAX_SAFE_INTEGER → 保留原值', () => {
        assert.equals(9007199254740991, wounded(9007199254740991));
    });

    suite.test('e. woundedCamp = -3 → fallback 0（負數行為不變）', () => {
        assert.equals(0, wounded(-3));
    });

    suite.test('f. woundedCamp = NaN / Infinity → 0', () => {
        assert.equals(0, wounded(NaN));
        assert.equals(0, wounded(Infinity));
    });

    suite.test('g. cityTroops 與 food 的小數 12.5 → 12（現況行為）', () => {
        const r = normalizeMilitaryReserve({ ...base, cityTroops: 12.5, food: 12.5 }, 5);
        assert.equals(12, r.cityTroops);
        assert.equals(12, r.food);
    });

    return suite;
}
