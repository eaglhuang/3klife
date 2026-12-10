/**
 * CancellableDelay.test.ts — 戰場視覺延時可取消（PROG-2-11317）
 *
 * 鎖住：
 * - 到期前 wait 不 resolve，到期後 resolve；
 * - cancelAll 會清掉所有未到期計時器，且被取消的 promise 不會再 resolve（舊場景不續跑）；
 * - 取消後新的 wait 仍可正常運作。
 */
import { assert, TestSuite } from './TestRunner';
import { CancellableDelayGroup } from '../assets/scripts/battle/shared/CancellableDelay';

interface FakeTimer { id: number; fn: () => void; ms: number }

function createFakeTimers() {
    let seq = 1;
    const live = new Map<number, FakeTimer>();
    const cleared: number[] = [];
    return {
        live,
        cleared,
        timers: {
            setTimeout: (fn: () => void, ms: number) => {
                const id = seq++;
                live.set(id, { id, fn, ms });
                return id;
            },
            clearTimeout: (handle: unknown) => {
                const id = handle as number;
                cleared.push(id);
                live.delete(id);
            },
        },
        fireAll() {
            for (const t of [...live.values()]) {
                live.delete(t.id);
                t.fn();
            }
        },
    };
}

export function createCancellableDelaySuite(): TestSuite {
    const suite = new TestSuite('CancellableDelay (戰場視覺延時可取消 PROG-2-11317)');

    suite.test('到期前不 resolve，到期後 resolve', async () => {
        const fake = createFakeTimers();
        const group = new CancellableDelayGroup(fake.timers);
        let done = false;
        const p = group.wait(300).then(() => { done = true; });
        assert.equals(1, fake.live.size);
        assert.equals(300, [...fake.live.values()][0].ms);
        assert.equals(1, group.size);
        assert.isTrue(!done, '未到期前不應 resolve');
        fake.fireAll();
        await p;
        assert.isTrue(done, '到期後應 resolve');
        assert.equals(0, group.size);
    });

    suite.test('cancelAll 清掉所有未到期計時器，被取消的 wait 永不 resolve', async () => {
        const fake = createFakeTimers();
        const group = new CancellableDelayGroup(fake.timers);
        let resumed = 0;
        group.wait(100).then(() => { resumed++; });
        group.wait(200).then(() => { resumed++; });
        assert.equals(2, group.size);
        group.cancelAll();
        assert.equals(0, group.size);
        assert.equals(0, fake.live.size);
        assert.equals(2, fake.cleared.length);
        // 即使引擎仍執行了舊回呼，也不會續跑（計時器已被清除）
        fake.fireAll();
        await Promise.resolve();
        await Promise.resolve();
        assert.equals(0, resumed);
    });

    suite.test('取消後新的 wait 仍正常，且不受舊延時影響', async () => {
        const fake = createFakeTimers();
        const group = new CancellableDelayGroup(fake.timers);
        group.wait(50);
        group.cancelAll();
        let done = false;
        const p = group.wait(10).then(() => { done = true; });
        assert.equals(1, group.size);
        fake.fireAll();
        await p;
        assert.isTrue(done);
    });

    return suite;
}
