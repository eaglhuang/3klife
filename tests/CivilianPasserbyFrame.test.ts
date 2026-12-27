/**
 * CivilianPasserbyFrame — 街坊、路人大頭的白底圓與淡灰藍框（純常數與取色，不建 cc 節點）
 */
import { assert, TestSuite } from './TestRunner';
import {
    PASSERBY_DISC_RGB,
    PASSERBY_FRAME_REL,
    PASSERBY_FRAME_RGB,
    passerbyFrameColor,
} from '../assets/scripts/ui/civilian/CivilianNpcView';

export function createCivilianPasserbyFrameSuite(): TestSuite {
    const suite = new TestSuite('CivilianPasserbyFrame（路人大頭白底圓框）');

    suite.test('底盤是白底（同武將大頭的白底圓）', () => {
        assert.equals('255,255,255', PASSERBY_DISC_RGB.join(','));
    });

    suite.test('框色是淡灰藍，不同於白底，且三色都在 0～255', () => {
        assert.equals(3, PASSERBY_FRAME_RGB.length);
        PASSERBY_FRAME_RGB.forEach((v) => assert.isTrue(v >= 0 && v <= 255, `色值 ${v}`));
        assert.isTrue(PASSERBY_FRAME_RGB.join(',') !== PASSERBY_DISC_RGB.join(','), '框色不可與底同色');
    });

    suite.test('passerbyFrameColor 回傳的 Color 與框色一致、不透明', () => {
        const c = passerbyFrameColor();
        assert.equals(PASSERBY_FRAME_RGB[0], c.r);
        assert.equals(PASSERBY_FRAME_RGB[1], c.g);
        assert.equals(PASSERBY_FRAME_RGB[2], c.b);
        assert.equals(255, c.a);
    });

    suite.test('框線粗細比例與武將圓框同為 6／100，且不小於 2px', () => {
        assert.equals(0.06, PASSERBY_FRAME_REL);
        const lineAt = (d: number): number => Math.max(2, d * PASSERBY_FRAME_REL);
        assert.equals(2, lineAt(20));
        assert.equals(6, lineAt(100));
    });

    return suite;
}
