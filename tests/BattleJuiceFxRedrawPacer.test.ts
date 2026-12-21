/**
 * BattleJuiceFxRedrawPacer.test.ts — 戰場打擊感特效重畫節流（PROG-2-10736）
 *
 * 1. 未達 30Hz 間隔：不推進、不重畫，dt 持續累積。
 * 2. 達到間隔：一次回傳整段累積的 step，pending 歸零。
 * 3. 60 幀 × 1/60 秒：重畫約 30 次，累積 dt 總和完整保留（動畫速度不變）。
 * 4. 負數或零 dt 不影響累積。
 */
import { TestSuite, assert } from './TestRunner';
import { JUICE_REDRAW_SEC, juiceRedrawPacer } from '../assets/scripts/battle/views/BattleJuiceFx';

const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps;

export function createBattleJuiceFxRedrawPacerSuite(): TestSuite {
    const suite = new TestSuite('BattleJuiceFxRedrawPacer (戰場打擊感重畫節流 PROG-2-10736)');

    suite.test('間隔不超過 30Hz：未達門檻不重畫、dt 累積保留', () => {
        assert.isTrue(JUICE_REDRAW_SEC < 1 / 30);
        const a = juiceRedrawPacer(0, 0.01);
        assert.isTrue(!a.due);
        assert.isTrue(near(a.pending, 0.01));
        assert.equals(0, a.step);
        const b = juiceRedrawPacer(a.pending, 0.01);
        assert.isTrue(!b.due);
        assert.isTrue(near(b.pending, 0.02));
    });

    suite.test('達到間隔：一次回傳整段累積 step，pending 歸零', () => {
        const r = juiceRedrawPacer(0.02, 0.02);
        assert.isTrue(r.due);
        assert.isTrue(near(r.step, 0.04));
        assert.equals(0, r.pending);
    });

    suite.test('60 幀 × 1/60 秒：重畫約 30 次，累積 dt 總和完整（動畫速度不變）', () => {
        let pending = 0;
        let draws = 0;
        let total = 0;
        for (let i = 0; i < 60; i++) {
            const r = juiceRedrawPacer(pending, 1 / 60);
            pending = r.pending;
            if (r.due) { draws++; total += r.step; }
        }
        assert.isTrue(draws >= 28 && draws <= 31);
        assert.isTrue(near(total + pending, 1, 1e-6));
    });

    suite.test('負數或零 dt 不影響累積', () => {
        const r = juiceRedrawPacer(0.01, -5);
        assert.isTrue(!r.due);
        assert.isTrue(near(r.pending, 0.01));
        const z = juiceRedrawPacer(0.01, 0);
        assert.isTrue(near(z.pending, 0.01));
    });

    return suite;
}
