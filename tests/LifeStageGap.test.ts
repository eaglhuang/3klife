/** LifeStageGap.test.ts — 小劇場兩人中心距至少一身寬 */
import { assert, TestSuite } from './TestRunner';
import { BODY_W_FRAC, STAGE_GAP_BODY } from '../assets/scripts/ui/life/LifeStreetFigure';

export function createLifeStageGapSuite(): TestSuite {
    const suite = new TestSuite('LifeStageGap（演出兩人站開）');
    suite.test('中心距至少一身寬', () => {
        assert.isTrue(STAGE_GAP_BODY >= BODY_W_FRAC);
    });
    return suite;
}
