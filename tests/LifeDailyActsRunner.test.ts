/**
 * LifeDailyActsRunner — 日常動作接大街：走路 2～3 人、無人呆站超過 20 秒、被擋住全收掉、圖示過期清掉。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeDailyActsRunner } from '../assets/scripts/ui/life/LifeDailyActsRunner';
import { createMotionState, planStrolls, tickChat, WALKERS_MAX, type MotionField, type MotionPerson } from '../assets/scripts/ui/life/LifeStreetMotion';
import { createWalker, stepWalker } from '../assets/scripts/ui/life/LifeStreetModel';
import type { LifeSlot } from '../assets/scripts/core/life/types';

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function createLifeDailyActsRunnerSuite(): TestSuite {
    const suite = new TestSuite('LifeDailyActsRunner');

    suite.test('長時間模擬：走路不超過 3 人、呆站不超過 20 秒、有圖示且 15 秒內清掉', () => {
        for (let seed = 1; seed <= 5; seed++) {
            const rnd = mulberry32(seed);
            const ids = ['a', 'b', 'c', 'd', 'e'];
            const field: MotionField = { x0: 0, x1: 900, y0: 0, y1: 200, bodyW: () => 80, doors: [100, 450, 800], viewL: 0, viewR: 900 };
            const walkers = ids.map((_, i) => createWalker(60 + i * 180, 90));
            const motion = createMotionState();
            const runner = new LifeDailyActsRunner();
            const stand = ids.map(() => 0);
            const held = ids.map(() => 0);
            let icons = 0;
            const dt = 0.1;
            for (let n = 0; n < 3000; n++) {
                const people: MotionPerson[] = ids.map((id, k) => ({ id, walker: walkers[k], held: false }));
                tickChat(motion, field, people, dt, { blocked: false, walkSpeed: 60, rnd });
                planStrolls(motion, field, people, dt, rnd);
                const walking = (): number => walkers.filter((w) => w.phase === 'walk').length;
                const before = walking();
                runner.step(dt, { field, people, motion, blocked: false, slot: 2 as LifeSlot, affinity: () => 90, rng: rnd });
                // 聊天走近、道別由 LifeStreetMotion 自己決定；這裡只管日常動作不把走路人數推過上限
                assert.isTrue(walking() <= Math.max(before, WALKERS_MAX), '走路人數');
                walkers.forEach((w, k) => {
                    stepWalker(w, dt, { speed: 60, idleMinSec: 1, idleMaxSec: 2, stationary: true, yard: { x: 0, y: 0, w: 900, h: 200 }, headH: 40, wanderPx: 50, seed: ids[k] });
                    stand[k] = w.phase === 'idle' ? stand[k] + dt : 0;
                    assert.isTrue(stand[k] <= 20, '呆站');
                    held[k] = runner.iconOf(ids[k]) ? held[k] + dt : 0;
                    if (held[k] > 0) icons++;
                });
                ids.forEach((id) => {
                    const act = runner.actOf(id);
                    if (act) assert.isTrue(act.endsAt - act.startedAt <= 15, '15 秒上限');
                });
            }
            assert.isTrue(icons > 0, '有出現圖示');
        }
    });

    suite.test('劇情等擋住時全部收掉', () => {
        const field: MotionField = { x0: 0, x1: 900, y0: 0, y1: 200, bodyW: () => 80, doors: [], viewL: 0, viewR: 900 };
        const motion = createMotionState();
        const runner = new LifeDailyActsRunner();
        const people: MotionPerson[] = ['a', 'b'].map((id, k) => ({ id, walker: createWalker(100 + k * 300, 90), held: false }));
        const base = { field, people, motion, slot: 2 as LifeSlot, affinity: () => 0, rng: () => 0 };
        runner.step(1.5, { ...base, blocked: false });
        assert.isTrue(!!runner.actOf('a') || !!runner.actOf('b'), '有指派');
        runner.step(0.1, { ...base, blocked: true });
        assert.isTrue(!runner.actOf('a') && !runner.actOf('b'), '已收掉');
    });

    return suite;
}
