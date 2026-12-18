import { assert, TestSuite } from './TestRunner';
import { ULT_FREEZE_SWITCH, frozenUnitIds, shouldFreezeOthers } from '../assets/scripts/battle/shared/UltFreezeGate';

export function createUltFreezeGateSuite(): TestSuite {
    const suite = new TestSuite('UltFreezeGate（奧義前搖凍結其他單位）');

    suite.test('開關預設關', () => {
        assert.equals(ULT_FREEZE_SWITCH.enabled, false);
    });

    suite.test('只有奧義且開關開啟才凍結', () => {
        assert.isTrue(shouldFreezeOthers('ultimate', true));
        assert.isFalse(shouldFreezeOthers('normal', true));
        assert.isFalse(shouldFreezeOthers('ultimate', false));
    });

    suite.test('普通大招不凍結，名單為空', () => {
        assert.equals(frozenUnitIds(['a', 'b', 'c'], 'a', 'normal', true).length, 0);
    });

    suite.test('奧義凍結施放者以外的單位，保持順序', () => {
        const ids = frozenUnitIds(['a', 'b', 'c', 'd'], 'b', 'ultimate', true);
        assert.equals(ids.join(','), 'a,c,d');
    });

    suite.test('開關關閉時名單為空', () => {
        assert.equals(frozenUnitIds(['a', 'b'], 'a', 'ultimate', false).length, 0);
    });

    suite.test('重複 ID 只出現一次', () => {
        assert.equals(frozenUnitIds(['a', 'b', 'b', 'c'], 'a', 'ultimate', true).join(','), 'b,c');
    });

    return suite;
}
