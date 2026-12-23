/** SortieBondHint.test.ts — 編組畫面羈絆士氣提示（純邏輯）：開關預設關、field 才顯示 +N、非 field 灰字、名單同戰場規則 */
import { BOND_MORALE_HINT_ENABLED, sortieBondHintOf } from '../assets/scripts/ui/core/SortieBondHint';
import { TestSuite, assert } from './TestRunner';

const pv = (v: number) => (a: string, b: string): number => ((a === 'A' && b === 'B') || (a === 'B' && b === 'A') ? v : 0);

export function createSortieBondHintSuite(): TestSuite {
    const suite = new TestSuite('SortieBondHint (羈絆提示 1223)');

    suite.test('開關預設關閉；關閉時隱藏', () => {
        assert.equals(false, BOND_MORALE_HINT_ENABLED);
        assert.equals(false, sortieBondHintOf(false, 'field', 'A', 'B', 'C', pv(90)).visible);
    });
    suite.test('field 好感 40 → +1；80 → +2', () => {
        const h1 = sortieBondHintOf(true, 'field', 'A', 'B', 'C', pv(40));
        assert.equals(true, h1.visible);
        assert.equals(false, h1.grayed);
        assert.equals(1, h1.bonus);
        assert.equals(2, sortieBondHintOf(true, 'field', 'A', 'B', 'C', pv(80)).bonus);
    });
    suite.test('配對名單取自主將＋副將＋軍師', () => {
        const h = sortieBondHintOf(true, 'field', 'A', 'C', 'B', pv(80));
        assert.equals('A|B', (h.pair ?? []).join('|'));
        assert.equals(false, sortieBondHintOf(true, 'field', 'A', 'C', null, pv(90)).visible);
    });
    suite.test('非 field：灰字＋「此戰場不生效」key，不顯示 +N', () => {
        for (const k of ['siege', 'defense', 'duel', null, undefined]) {
            const h = sortieBondHintOf(true, k as string | null | undefined, 'A', 'B', null, pv(90));
            assert.equals(true, h.visible);
            assert.equals(true, h.grayed);
            assert.equals(0, h.bonus);
            assert.equals('sortie.bondMorale.ineffective', h.ineffectiveKey);
        }
    });
    suite.test('好感不足 → 隱藏', () => {
        assert.equals(false, sortieBondHintOf(true, 'field', 'A', 'B', 'C', pv(39)).visible);
        assert.equals(false, sortieBondHintOf(true, 'siege', 'A', 'B', 'C', pv(39)).visible);
    });
    return suite;
}
