/**
 * LoadTimeout.test.ts — 讀檔逾時純函式 withTimeout（PROG-2-12295）
 */
import { assert, TestSuite } from './TestRunner';
import { isLoadTimeoutError, LoadTimeoutError, SESSION_LOAD_TIMEOUT_MS, withTimeout } from '../assets/scripts/core/utils/LoadTimeout';

const delay = <T>(ms: number, value: T): Promise<T> => new Promise(resolve => setTimeout(() => resolve(value), ms));

export function createLoadTimeoutSuite(): TestSuite {
    const suite = new TestSuite('讀檔逾時 withTimeout（PROG-2-12295）');

    suite.test('時限內完成時回傳結果', async () => {
        const value = await withTimeout(delay(5, true), 200, 'session.load');
        assert.isTrue(value);
    });

    suite.test('逾時時 reject LoadTimeoutError，不是永遠等待', async () => {
        let caught: unknown = null;
        try {
            await withTimeout(delay(300, true), 20, 'session.load');
        } catch (error) {
            caught = error;
        }
        assert.isTrue(isLoadTimeoutError(caught), '逾時應為 LoadTimeoutError');
        assert.equals('session.load', (caught as LoadTimeoutError).label);
        assert.equals(20, (caught as LoadTimeoutError).ms);
    });

    suite.test('逾時後舊結果被忽略：再回來的值不會改變已 reject 的結果', async () => {
        let outcome = 'pending';
        const late = delay(40, 'late-value');
        await withTimeout(late, 10, 'session.load').then(
            () => { outcome = 'resolved'; },
            () => { outcome = 'timeout'; },
        );
        await late;
        await delay(5, null);
        assert.equals('timeout', outcome);
    });

    suite.test('task 在時限內丟錯時原樣 reject，不包成逾時', async () => {
        let caught: unknown = null;
        try {
            await withTimeout(Promise.reject(new Error('boom')), 200, 'session.load');
        } catch (error) {
            caught = error;
        }
        assert.isFalse(isLoadTimeoutError(caught));
        assert.equals('boom', (caught as Error).message);
    });

    suite.test('逾時後才丟錯的 task 不會造成未處理例外', async () => {
        const late = delay(30, 0).then(() => { throw new Error('late-boom'); });
        await withTimeout(late, 5, 'session.load').catch(() => undefined);
        await delay(50, null);
        assert.isTrue(true);
    });

    suite.test('大廳讀檔預設逾時為 15 秒', () => {
        assert.equals(15000, SESSION_LOAD_TIMEOUT_MS);
    });

    return suite;
}
