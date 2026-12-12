/**
 * FrameCache — 每幀熱路徑快取純邏輯測試（PROG-2-12133）
 */
import { assert, TestSuite } from './TestRunner';
import { createIdentityMemo, createTtlCache } from '../assets/scripts/battle/shared/FrameCache';

export function createFrameCacheSuite(): TestSuite {
    const suite = new TestSuite('FrameCache (每幀快取 PROG-2-12133)');

    suite.test('TTL 快取：期限內只讀一次，過期才重讀', () => {
        let reads = 0;
        let t = 0;
        const get = createTtlCache(() => ++reads, 500, () => t);
        assert.equals(1, get());
        t = 100; assert.equals(1, get());
        t = 499; assert.equals(1, get());
        assert.equals(1, reads);
        t = 500; assert.equals(2, get());
        assert.equals(2, reads);
    });

    suite.test('TTL 快取：時間倒退視為過期重讀', () => {
        let reads = 0;
        let t = 1000;
        const get = createTtlCache(() => ++reads, 500, () => t);
        get();
        t = 10;
        get();
        assert.equals(2, reads);
    });

    suite.test('身分快取：同一來源只算一次，換來源重算，null 清空', () => {
        let calls = 0;
        const memo = createIdentityMemo((o: { n: number }) => { calls++; return o.n * 2; });
        const a = { n: 1 };
        const b = { n: 5 };
        assert.equals(2, memo(a));
        assert.equals(2, memo(a));
        assert.equals(1, calls);
        assert.equals(10, memo(b));
        assert.equals(2, calls);
        assert.equals(null, memo(null));
        assert.equals(2, memo(a));
        assert.equals(3, calls);
    });

    return suite;
}
