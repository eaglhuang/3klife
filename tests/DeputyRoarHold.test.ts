// 副將怒吼時機（敵兵進到本陣前兩排才放）
import { TestSuite, assert } from './TestRunner';
import { DEPUTY_ROAR_HOLD, holdDeputyUltimate } from '../assets/scripts/battle/shared/DeputyAutoCast';

export function createDeputyRoarHoldSuite(): TestSuite {
    const suite = new TestSuite('DeputyRoarHold');

    suite.test('預設開；關掉就照舊不扣', () => {
        assert.isTrue(DEPUTY_ROAR_HOLD.enabled);
        DEPUTY_ROAR_HOLD.enabled = false;
        try { assert.isFalse(holdDeputyUltimate('zhang-fei-roar', [7])); }
        finally { DEPUTY_ROAR_HOLD.enabled = true; }
    });

    suite.test('開著：敵兵進到前兩排才放，別的招不受影響', () => {
        assert.isTrue(holdDeputyUltimate('zhang-fei-roar', [7, 2]));
        assert.isTrue(holdDeputyUltimate('zhang-fei-roar', []));
        assert.isFalse(holdDeputyUltimate('zhang-fei-roar', [7, 1]));
        assert.isFalse(holdDeputyUltimate('other-skill', [7]));
    });

    return suite;
}
