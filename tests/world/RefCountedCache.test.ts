/**
 * 引用計數快取（天下大地圖底圖卸載）：歸 0 卸載、重開重載、載入中歸還、同時取用只載一次、載入失敗。
 */
import { assert, TestSuite } from '../TestRunner';
import { RefCountedCache } from '../../assets/scripts/core/world/RefCountedCache';

function makeCache(failKeys: string[] = []) {
    const log = { loads: 0, disposed: [] as string[] };
    const gates: Array<() => void> = [];
    let hold = false;
    const cache = new RefCountedCache<{ id: number }>({
        load: (key) => {
            log.loads++;
            const id = log.loads;
            const done = (): { id: number } | null => (failKeys.includes(key) ? null : { id });
            if (!hold) return Promise.resolve(done());
            return new Promise((resolve) => gates.push(() => resolve(done())));
        },
        dispose: (key, v) => { log.disposed.push(`${key}#${v.id}`); },
    });
    return { cache, log, gates, setHold: (v: boolean) => { hold = v; } };
}

export function createRefCountedCacheSuite(): TestSuite {
    const suite = new TestSuite('RefCountedCache');

    suite.test('取用一次、歸還一次：立刻卸載；重開重新載入（開關 5 次都一樣）', async () => {
        const { cache, log } = makeCache();
        for (let i = 0; i < 5; i++) {
            const v = await cache.acquire('terrain');
            assert.isTrue(v !== null, '取得貼圖');
            assert.isTrue(cache.isLoaded('terrain'), '開著時在記憶體');
            cache.release('terrain');
            assert.isFalse(cache.isLoaded('terrain'), '關掉後不在記憶體');
        }
        assert.equals(5, log.loads);
        assert.equals(5, log.disposed.length);
    });

    suite.test('兩處同時取用：都歸還才卸載，只載一次', async () => {
        const { cache, log } = makeCache();
        const a = await cache.acquire('k');
        const b = await cache.acquire('k');
        assert.isTrue(a === b, '同一份');
        cache.release('k');
        assert.equals(0, log.disposed.length);
        cache.release('k');
        assert.equals(1, log.disposed.length);
        assert.equals(1, log.loads);
    });

    suite.test('載入途中歸還：載完直接卸載，不留殭屍', async () => {
        const { cache, log, gates, setHold } = makeCache();
        setHold(true);
        const p = cache.acquire('k');
        cache.release('k');
        gates[0]();
        const v = await p;
        assert.isTrue(v === null, '沒人要了回 null');
        assert.isFalse(cache.isLoaded('k'));
        assert.equals(1, log.disposed.length);
    });

    suite.test('載入途中又有人取用：共用同一次載入', async () => {
        const { cache, log, gates, setHold } = makeCache();
        setHold(true);
        const p1 = cache.acquire('k');
        const p2 = cache.acquire('k');
        gates[0]();
        const [a, b] = await Promise.all([p1, p2]);
        assert.isTrue(a === b && a !== null, '同一份');
        assert.equals(1, log.loads);
        assert.equals(2, cache.refCount('k'));
    });

    suite.test('載入失敗：回 null、計數不殘留，之後可重試', async () => {
        const { cache } = makeCache(['bad']);
        const v = await cache.acquire('bad');
        assert.isTrue(v === null);
        assert.equals(0, cache.refCount('bad'));
        cache.release('bad');
        assert.equals(0, cache.refCount('bad'));
    });

    suite.test('對沒取用過的 key 歸還是安全的', () => {
        const { cache, log } = makeCache();
        cache.release('never');
        assert.equals(0, log.disposed.length);
    });

    return suite;
}
