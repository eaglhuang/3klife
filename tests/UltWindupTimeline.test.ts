import { assert, TestSuite } from './TestRunner';
import { ULT_WINDUP_SWITCH, ULT_WINDUP_GHOST_ALPHA, ULT_WINDUP_FIRST_MS, ULT_WINDUP_REPEAT_MS, ultWindupAt, ultWindupDurationMs, ultWindupSweepDirection } from '../assets/scripts/battle/shared/UltWindupTimeline';

export function createUltWindupTimelineSuite(): TestSuite {
    const suite = new TestSuite('UltWindupTimeline（大招前搖三姿勢橫移，原型）');

    suite.test('開關預設關', () => {
        assert.equals(ULT_WINDUP_SWITCH.enabled, false);
    });

    suite.test('同場第一次 900ms、第二次起 600ms', () => {
        assert.equals(ultWindupDurationMs(1), ULT_WINDUP_FIRST_MS);
        assert.equals(ultWindupDurationMs(2), ULT_WINDUP_REPEAT_MS);
        assert.equals(ultWindupDurationMs(5), ULT_WINDUP_REPEAT_MS);
    });

    suite.test('0–150ms 壓暗定格，姿勢尚未出現', () => {
        const f = ultWindupAt(75, 1);
        assert.equals(f.phase, 'dim');
        assert.equals(f.poseIndex, -1);
        assert.equals(f.ghostAlpha[0], 0);
    });

    suite.test('150–450ms 三姿勢依序出現，殘影透明度 0.25／0.5／0.85', () => {
        assert.equals(ultWindupAt(200, 1).poseIndex, 0);
        assert.equals(ultWindupAt(200, 1).ghostAlpha[0], ULT_WINDUP_GHOST_ALPHA[0]);
        assert.equals(ultWindupAt(300, 1).poseIndex, 1);
        assert.equals(ultWindupAt(300, 1).ghostAlpha[1], ULT_WINDUP_GHOST_ALPHA[1]);
        const last = ultWindupAt(440, 1);
        assert.equals(last.poseIndex, 2);
        assert.equals(last.ghostAlpha[2], ULT_WINDUP_GHOST_ALPHA[2]);
    });

    suite.test('450–750ms 推近，倍率從 1.0 走到 1.15', () => {
        assert.equals(Math.round(ultWindupAt(450, 1).scale * 100) / 100, 1);
        assert.equals(Math.round(ultWindupAt(749, 1).scale * 100) / 100, 1.15);
    });

    suite.test('750ms 後閃白，900ms 結束', () => {
        assert.equals(ultWindupAt(800, 1).phase, 'flash');
        assert.isTrue(ultWindupAt(800, 1).flash > 0);
        assert.equals(ultWindupAt(900, 1).phase, 'done');
    });

    suite.test('第二次起整段縮到 600ms：450ms 處已不是 sweep', () => {
        // 第二次縮放比 600/900：600ms 時 t=900（結束）
        assert.equals(ultWindupAt(600, 2).phase, 'done');
        assert.equals(ultWindupAt(200, 2).phase, 'sweep');
    });

    suite.test('我方左到右、敵方反向', () => {
        assert.equals(ultWindupSweepDirection('player'), 1);
        assert.equals(ultWindupSweepDirection('enemy'), -1);
    });

    return suite;
}
