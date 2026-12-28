/** 直屏大頭版演出純計算（BigHeadMotion）測試：時間邊界、加速、跳過、結束後歸零、受擊閃動。 */
import { TestSuite, assert } from './TestRunner';
import {
    BIGHEAD_PHASE_MS,
    bigHeadMotionAt,
    bigHeadPhaseAt,
    bigHeadSkipState,
    bigHeadTotalMs,
    resolveBigHeadSpeed,
    type BigHeadMotionPlan,
} from '../assets/scripts/battle/shared/BigHeadMotion';

// 起點 (0,0)、接觸點 (100,0)、格寬 50：pre=75、pulled=65、push=102（見各段端點）
const PLAN: BigHeadMotionPlan = { startX: 0, startY: 0, targetX: 100, targetY: 0, cellWidthPx: 50 };

export function createBigHeadMotionSuite(): TestSuite {
    const suite = new TestSuite('大頭演出純計算');

    suite.test('總時長 = 300+240+85+105+380 = 1110', () => {
        assert.equals(1110, bigHeadTotalMs());
        assert.equals(300, BIGHEAD_PHASE_MS.advance);
        assert.equals(240, BIGHEAD_PHASE_MS.windup);
        assert.equals(85, BIGHEAD_PHASE_MS.impact);
        assert.equals(105, BIGHEAD_PHASE_MS.hold);
        assert.equals(380, BIGHEAD_PHASE_MS.bounce);
    });

    suite.test('時間邊界：段界點屬於下一段', () => {
        assert.equals('advance', bigHeadPhaseAt(0).phase);
        assert.equals('advance', bigHeadPhaseAt(299.999).phase);
        assert.equals('windup', bigHeadPhaseAt(300).phase);
        assert.equals(0, bigHeadPhaseAt(300).t);
        assert.equals('impact', bigHeadPhaseAt(540).phase);
        assert.equals('hold', bigHeadPhaseAt(625).phase);
        assert.equals('bounce', bigHeadPhaseAt(730).phase);
        assert.equals('bounce', bigHeadPhaseAt(1109).phase);
        assert.equals('done', bigHeadPhaseAt(1110).phase);
    });

    suite.test('時間輸入異常：負數與 NaN 視為 0', () => {
        assert.equals('advance', bigHeadPhaseAt(-50).phase);
        assert.equals('advance', bigHeadPhaseAt(Number.NaN).phase);
        assert.equals(0, bigHeadMotionAt(PLAN, -10).offsetX);
    });

    suite.test('位置：各段端點正確（前進→蓄力→撞擊→停頓→退回）', () => {
        assert.equals(0, bigHeadMotionAt(PLAN, 0).offsetX);
        assert.equals(75, bigHeadMotionAt(PLAN, 300).offsetX);   // windup 起點 = pre
        assert.equals(65, bigHeadMotionAt(PLAN, 540).offsetX);   // impact 起點 = pulled
        assert.equals(100, bigHeadMotionAt(PLAN, 625).offsetX);  // hold 起點 = 接觸點
        assert.equals(102, bigHeadMotionAt(PLAN, 730).offsetX);  // bounce 起點 = push（+0.04 格寬）
        assert.equals(0, bigHeadMotionAt(PLAN, 1110).offsetX);   // 終點回起點
    });

    suite.test('位置：段內線性插值', () => {
        // advance 中點：0 → 75
        assert.equals(37.5, bigHeadMotionAt(PLAN, 150).offsetX);
        // bounce 中點：102 → 0
        assert.equals(51, bigHeadMotionAt(PLAN, 730 + 190).offsetX);
    });

    suite.test('斜向：偏移沿目標方向，y 同比例', () => {
        const p: BigHeadMotionPlan = { startX: 10, startY: 20, targetX: 10, targetY: 120, cellWidthPx: 50 };
        const s = bigHeadMotionAt(p, 625); // hold 起點 = 接觸點
        assert.equals(0, s.offsetX);
        assert.equals(100, s.offsetY);
    });

    suite.test('加速：只縮短時間，同一進度位置相同', () => {
        const normal = bigHeadMotionAt(PLAN, 300);
        const fast = bigHeadMotionAt({ ...PLAN, speed: 2 }, 150);
        assert.equals(normal.offsetX, fast.offsetX);
        assert.equals(normal.phase, fast.phase);
    });

    suite.test('加速：3 倍時總時長約 1110/3 ms 結束', () => {
        const p: BigHeadMotionPlan = { ...PLAN, speed: 3 };
        assert.isFalse(bigHeadMotionAt(p, 369).done);
        assert.isTrue(bigHeadMotionAt(p, 370).done);
    });

    suite.test('加速倍率夾值：<1、NaN、未給 → 1；>3 → 3', () => {
        assert.equals(1, resolveBigHeadSpeed(undefined));
        assert.equals(1, resolveBigHeadSpeed(0.5));
        assert.equals(1, resolveBigHeadSpeed(Number.NaN));
        assert.equals(2, resolveBigHeadSpeed(2));
        assert.equals(3, resolveBigHeadSpeed(10));
    });

    suite.test('跳過：直接回終點狀態', () => {
        const s = bigHeadSkipState();
        assert.isTrue(s.done);
        assert.equals('done', s.phase);
        assert.equals(0, s.offsetX);
        assert.equals(0, s.offsetY);
        assert.equals(0, s.flash);
    });

    suite.test('結束後歸零：超過總時長偏移為 0、閃動為 0、done', () => {
        const s = bigHeadMotionAt(PLAN, 5000);
        assert.isTrue(s.done);
        assert.equals(0, s.offsetX);
        assert.equals(0, s.offsetY);
        assert.equals(0, s.flash);
    });

    suite.test('受擊閃動：撞擊為 1，停頓線性衰減，其他段為 0', () => {
        assert.equals(0, bigHeadMotionAt(PLAN, 100).flash);
        assert.equals(1, bigHeadMotionAt(PLAN, 540).flash);
        assert.equals(1, bigHeadMotionAt(PLAN, 540 + 84).flash);
        assert.equals(0.5, bigHeadMotionAt(PLAN, 625 + 52.5).flash);
        assert.equals(0, bigHeadMotionAt(PLAN, 730).flash);
    });

    suite.test('閃避或未受擊：位置照走，閃動為 0', () => {
        const p: BigHeadMotionPlan = { ...PLAN, struck: false };
        assert.equals(65, bigHeadMotionAt(p, 540).offsetX);
        assert.equals(0, bigHeadMotionAt(p, 540).flash);
        assert.equals(0, bigHeadMotionAt(p, 650).flash);
    });

    suite.test('零距離或格寬為 0：偏移為 0，不產生 NaN', () => {
        const same: BigHeadMotionPlan = { startX: 5, startY: 5, targetX: 5, targetY: 5, cellWidthPx: 50 };
        const noCell: BigHeadMotionPlan = { ...PLAN, cellWidthPx: 0 };
        for (const t of [0, 200, 400, 600, 800, 1200]) {
            const a = bigHeadMotionAt(same, t);
            const b = bigHeadMotionAt(noCell, t);
            assert.isTrue(Number.isFinite(a.offsetX) && Number.isFinite(a.offsetY), '零距離 NaN');
            assert.isTrue(Number.isFinite(b.offsetX) && Number.isFinite(b.offsetY), '零格寬 NaN');
        }
        assert.equals(0, bigHeadMotionAt(same, 400).offsetX);
        assert.equals(100, bigHeadMotionAt(noCell, 625).offsetX);
    });

    return suite;
}
