// 副將怒吼時機（開關預設關）
import { TestSuite, assert } from './TestRunner';
import { DEPUTY_ROAR_HOLD, holdDeputyUltimate } from '../assets/scripts/battle/shared/DeputyAutoCast';

export function createDeputyRoarHoldSuite(): TestSuite {
    const suite = new TestSuite('DeputyRoarHold');

    suite.test('預設關：照舊不扣', () => {
        assert.isFalse(DEPUTY_ROAR_HOLD.enabled);
        assert.isFalse(holdDeputyUltimate('zhang-fei-roar', [7]));
    });

    suite.test('打開：敵兵進到前兩排才放，別的招不受影響', () => {
        DEPUTY_ROAR_HOLD.enabled = true;
        try {
            assert.isTrue(holdDeputyUltimate('zhang-fei-roar', [7, 2]));
            assert.isTrue(holdDeputyUltimate('zhang-fei-roar', []));
            assert.isFalse(holdDeputyUltimate('zhang-fei-roar', [7, 1]));
            assert.isFalse(holdDeputyUltimate('other-skill', [7]));
        } finally { DEPUTY_ROAR_HOLD.enabled = false; }
    });

    return suite;
}
