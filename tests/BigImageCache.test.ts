import { TestSuite, assert } from './TestRunner';
import { BigImageCache, BigImageLoader } from '../assets/scripts/core/bigimage/BigImageCache';
import { bigImageProbeEnabled } from '../assets/scripts/core/bigimage/BigImageDevFlag';

interface Img { path: string; bytes: number; refs: number; disposed: boolean }

/** 手動放行的假載入器：pending 存放尚未完成的載入。 */
function makeLoader(sizes: Record<string, number> = {}) {
    const pending: Array<{ path: string; done: (e: unknown | null, a?: Img) => void }> = [];
    const live = new Set<Img>();
    const loader: BigImageLoader<Img> = {
        load: (path, done) => { pending.push({ path, done }); },
        sizeOf: (a) => a.bytes,
        retain: (a) => { a.refs++; },
        dispose: (a) => { a.refs--; if (a.refs <= 0) { a.disposed = true; live.delete(a); } },
    };
    const flush = (path?: string, err?: unknown): void => {
        for (let i = 0; i < pending.length;) {
            if (path && pending[i].path !== path) { i++; continue; }
            const p = pending.splice(i, 1)[0];
            if (err) { p.done(err); continue; }
            const img: Img = { path: p.path, bytes: sizes[p.path] ?? 10, refs: 0, disposed: false };
            live.add(img);
            p.done(null, img);
        }
    };
    return { loader, flush, pending, live };
}

export function createBigImageCacheSuite(): TestSuite {
    const suite = new TestSuite('BigImageCache 場景大圖載入器 (PROG-2-12215)');

    suite.test('purge：指定前綴沒人引用的立即放掉，引用中與其他圖保留', () => {
        const m = makeLoader();
        const cache = new BigImageCache<Img>(m.loader, { maxEntries: 5, budgetBytes: 1000 });
        const a = cache.acquire('life/festival-stage/bg');
        const b = cache.acquire('life/other');
        const c = cache.acquire('life/festival-stage/moon');
        m.flush();
        a.release();
        b.release();
        cache.purge('life/festival-stage/');
        assert.equals(false, cache.has('life/festival-stage/bg'));
        assert.equals(true, cache.has('life/other'));
        assert.equals(true, cache.has('life/festival-stage/moon'));
        c.release();
        cache.purge('life/festival-stage/');
        assert.equals(false, cache.has('life/festival-stage/moon'));
    });

    suite.test('引用計數：同路徑兩次 acquire 只載一次，兩邊放手前不淘汰', () => {
        const m = makeLoader();
        const c = new BigImageCache<Img>(m.loader, { maxEntries: 1, budgetBytes: 1000 });
        const a = c.acquire('A'); const b = c.acquire('A');
        assert.equals(1, m.pending.length);
        m.flush();
        assert.equals(2, c.refCount('A'));
        a.release();
        assert.equals(1, c.refCount('A'));
        c.acquire('B'); m.flush();
        assert.isTrue(c.has('A'), 'A 仍被引用，不得淘汰');
        b.release();
        assert.isFalse(c.has('A'), 'A 放手後超額，應被淘汰');
        assert.equals(1, c.stats().hits);
    });

    suite.test('LRU：超過張數淘汰最久未用者並 dispose', () => {
        const m = makeLoader();
        const c = new BigImageCache<Img>(m.loader, { maxEntries: 2, budgetBytes: 1000 });
        for (const p of ['A', 'B', 'C']) { const h = c.acquire(p); m.flush(); h.release(); }
        assert.isFalse(c.has('A'));
        assert.isTrue(c.has('B') && c.has('C'));
        assert.equals(1, c.stats().evictions);
        assert.equals(2, m.live.size, '被淘汰的資產已 decRef 釋放');
    });

    suite.test('LRU：重新取用會更新最近使用順序', () => {
        const m = makeLoader();
        const c = new BigImageCache<Img>(m.loader, { maxEntries: 2, budgetBytes: 1000 });
        let h = c.acquire('A'); m.flush(); h.release();
        h = c.acquire('B'); m.flush(); h.release();
        h = c.acquire('A'); h.release(); // 命中，A 變最新
        h = c.acquire('C'); m.flush(); h.release();
        assert.isTrue(c.has('A'));
        assert.isFalse(c.has('B'));
    });

    suite.test('預算：位元組超過上限即使張數沒超也淘汰', () => {
        const m = makeLoader({ A: 40, B: 40, C: 40 });
        const c = new BigImageCache<Img>(m.loader, { maxEntries: 5, budgetBytes: 100 });
        for (const p of ['A', 'B', 'C']) { const h = c.acquire(p); m.flush(); h.release(); }
        assert.isFalse(c.has('A'));
        assert.equals(80, c.stats().bytes);
    });

    suite.test('被引用中的大圖超過預算也不淘汰，放手後補淘汰', () => {
        const m = makeLoader({ A: 90, B: 90 });
        const c = new BigImageCache<Img>(m.loader, { maxEntries: 5, budgetBytes: 100 });
        const a = c.acquire('A'); const b = c.acquire('B'); m.flush();
        assert.equals(180, c.stats().bytes);
        a.release();
        assert.isFalse(c.has('A'));
        assert.isTrue(c.has('B'));
        b.release();
        assert.isTrue(c.has('B'), '90 <= 100 預算內可保留');
    });

    suite.test('取消載入：載入中就 release，不回呼、不洩漏（落入快取可被淘汰）', () => {
        const m = makeLoader();
        const c = new BigImageCache<Img>(m.loader, { maxEntries: 1, budgetBytes: 1000 });
        let called = 0;
        const h = c.acquire('A', { onFull: () => { called++; } });
        h.release();
        m.flush();
        assert.equals(0, called);
        assert.equals(0, c.refCount('A'));
        const h2 = c.acquire('B'); m.flush(); h2.release();
        assert.isFalse(c.has('A'));
        assert.equals(1, m.live.size, '只剩 B，A 沒洩漏');
    });

    suite.test('縮圖先到先顯示、大圖到後切換並放手縮圖', () => {
        const m = makeLoader();
        const c = new BigImageCache<Img>(m.loader, { maxEntries: 1, budgetBytes: 1000 });
        const log: string[] = [];
        const h = c.acquire('big', { thumbPath: 'thumb', onThumb: (a) => log.push('t:' + a.path), onFull: (a) => log.push('f:' + a.path) });
        m.flush('thumb');
        assert.equals('t:thumb', log.join(','));
        assert.equals('thumb', h.displayAsset?.path);
        assert.equals(1, c.refCount('thumb'));
        m.flush('big');
        assert.equals('t:thumb,f:big', log.join(','));
        assert.equals('big', h.displayAsset?.path);
        assert.equals(0, c.refCount('thumb'));
        h.release();
        assert.equals(1, c.stats().entries);
    });

    suite.test('大圖先於縮圖到：縮圖不回呼', () => {
        const m = makeLoader();
        const c = new BigImageCache<Img>(m.loader);
        const log: string[] = [];
        c.acquire('big', { thumbPath: 'thumb', onThumb: () => log.push('t'), onFull: () => log.push('f') });
        m.flush('big'); m.flush('thumb');
        assert.equals('f', log.join(','));
    });

    suite.test('大圖已在快取：直接回呼且不載縮圖', () => {
        const m = makeLoader();
        const c = new BigImageCache<Img>(m.loader);
        let h = c.acquire('big'); m.flush(); h.release();
        let got = 0;
        h = c.acquire('big', { thumbPath: 'thumb', onFull: () => { got++; } });
        assert.equals(1, got);
        assert.equals(0, m.pending.length);
    });

    suite.test('預載：不持有、受 LRU 管理；被後續 acquire 命中', () => {
        const m = makeLoader();
        const c = new BigImageCache<Img>(m.loader, { maxEntries: 2, budgetBytes: 1000 });
        c.preload('N1'); c.preload('N2'); c.preload('N3'); m.flush();
        assert.equals(2, c.stats().entries, '預載也受張數上限');
        assert.isFalse(c.has('N1'));
        const h = c.acquire('N3');
        assert.equals(1, c.stats().hits);
        c.preload('N4'); m.flush();
        assert.isTrue(c.has('N3'), '被引用中的不淘汰');
        h.release();
    });

    suite.test('載入失敗：不進快取、通知 onError、下次可重試', () => {
        const m = makeLoader();
        const c = new BigImageCache<Img>(m.loader);
        let err = 0;
        c.acquire('X', { onError: () => { err++; } });
        m.flush('X', new Error('nope'));
        assert.equals(1, err);
        assert.equals(0, c.stats().entries);
        c.acquire('X');
        assert.equals(1, m.pending.length);
    });

    suite.test('重複 release 無副作用；purgeUnreferenced 清掉無引用項', () => {
        const m = makeLoader();
        const c = new BigImageCache<Img>(m.loader, { maxEntries: 5 });
        const a = c.acquire('A'); const b = c.acquire('B'); m.flush();
        a.release(); a.release();
        assert.equals(0, c.refCount('A'));
        c.purgeUnreferenced();
        assert.isFalse(c.has('A'));
        assert.isTrue(c.has('B'));
        b.release();
    });

    suite.test('記憶體實測旗標：只有預覽且帶 lifeProto 才啟用', () => {
        assert.isFalse(bigImageProbeEnabled(false, '?lifeProto=street'));
        assert.isFalse(bigImageProbeEnabled(true, '?x=1'));
        assert.isTrue(bigImageProbeEnabled(true, '?lifeProto=street&open=bigimage'));
    });

    return suite;
}
