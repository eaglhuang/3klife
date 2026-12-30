/**
 * 邊界傷害縮放脈衝取樣（PROG-2-11110）
 *
 * 驗證 Spine 單位每幀併入的脈衝：起點回原位、40% 處到峰值、結束回原位；
 * 減少動態（scaleAmp=0）只剩抬升；不合法數值不會把單位甩飛。
 * Unity 對照：EditMode Test，純數學，不開 Scene。
 */
import { assert, TestSuite } from './TestRunner';
import { sampleBoundaryPulse } from '../assets/scripts/battle/shared/BoundaryPulse';

export function createBoundaryPulseSuite(): TestSuite {
    const suite = new TestSuite('BoundaryPulse (邊界傷害縮放脈衝 PROG-2-11110)');

    suite.test('起點與結束後回到原位', () => {
        const start = sampleBoundaryPulse(0, 0.48, 10, 0.05);
        assert.equals(1, start.scaleX);
        assert.equals(1, start.scaleY);
        assert.equals(0, start.dyPx);
        const after = sampleBoundaryPulse(0.48, 0.48, 10, 0.05);
        assert.equals(1, after.scaleX);
        assert.equals(0, after.dyPx);
    });

    suite.test('40% 處到峰值：X 放大 scaleAmp、Y 放大 0.6 倍、抬升 liftPx', () => {
        const peak = sampleBoundaryPulse(0.4 * 0.48, 0.48, 10, 0.05);
        assert.inRange(peak.scaleX, 1.0499, 1.0501);
        assert.inRange(peak.scaleY, 1.0299, 1.0301);
        assert.inRange(peak.dyPx, 9.999, 10.001);
    });

    suite.test('上升與回落各自單調，且峰值是最高點', () => {
        const dur = 0.48;
        let prev = -1;
        for (let i = 0; i <= 40; i++) {
            const s = sampleBoundaryPulse((i / 40) * 0.4 * dur, dur, 10, 0.05);
            assert.inRange(s.dyPx, prev - 1e-9, 10.0001);
            prev = s.dyPx;
        }
        let last = 10.0001;
        for (let i = 0; i <= 60; i++) {
            const s = sampleBoundaryPulse(0.4 * dur + (i / 60) * 0.6 * dur * 0.999, dur, 10, 0.05);
            assert.inRange(s.dyPx, -1e-9, last + 1e-9);
            last = s.dyPx;
        }
    });

    suite.test('減少動態（scaleAmp=0）：縮放不動，抬升照做', () => {
        const peak = sampleBoundaryPulse(0.4 * 0.48, 0.48, 10, 0);
        assert.equals(1, peak.scaleX);
        assert.equals(1, peak.scaleY);
        assert.inRange(peak.dyPx, 9.999, 10.001);
    });

    suite.test('liftPx 為 0 時只有縮放', () => {
        const peak = sampleBoundaryPulse(0.4 * 0.48, 0.48, 0, 0.05);
        assert.equals(0, peak.dyPx);
        assert.inRange(peak.scaleX, 1.0499, 1.0501);
    });

    suite.test('超出時間範圍或數值不合法時回原位', () => {
        assert.equals(1, sampleBoundaryPulse(-0.1, 0.48, 10, 0.05).scaleX);
        assert.equals(1, sampleBoundaryPulse(0.5, 0.48, 10, 0.05).scaleX);
        assert.equals(1, sampleBoundaryPulse(0.1, 0, 10, 0.05).scaleX);
        assert.equals(1, sampleBoundaryPulse(Number.NaN, 0.48, 10, 0.05).scaleX);
        const nanLift = sampleBoundaryPulse(0.4 * 0.48, 0.48, Number.NaN, 0.05);
        assert.equals(0, nanLift.dyPx);
        const negAmp = sampleBoundaryPulse(0.4 * 0.48, 0.48, 10, -0.5);
        assert.equals(1, negAmp.scaleX);
    });

    return suite;
}
