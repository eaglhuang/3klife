/**
 * LimitedPoolSchedule.test.ts — 限定池上下架時間窗與本期限定角色（GCH-12，PROG-2-1072）
 *
 * 鎖住：時間窗為半開區間、無效時間窗不上架、未開放時拿不到本期角色（且回傳新陣列）、
 * 銅錢符不可用於限定池。
 *
 * Unity 對照：EditMode Test 驗證 ScheduledEvent 的 Active 區間邊界。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    featuredGeneralsOf,
    isLimitedPoolOpen,
    limitedPoolAcceptsCurrency,
    openLimitedPools,
    parseLimitedPoolRates,
    type LimitedPoolWindow,
} from '../assets/scripts/core/systems/LimitedPoolSchedule';

const WINDOW: LimitedPoolWindow = {
    poolId: 'limited-zhaoyun',
    startMs: 1000,
    endMs: 2000,
    featuredGeneralIds: ['zhao_yun'],
};

export function createLimitedPoolScheduleSuite(): TestSuite {
    const suite = new TestSuite('LimitedPoolSchedule (限定池排程 GCH-12)');

    suite.test('時間窗為半開區間：開始時刻上架，結束時刻下架', () => {
        assert.isFalse(isLimitedPoolOpen(WINDOW, 999));
        assert.isTrue(isLimitedPoolOpen(WINDOW, 1000));
        assert.isTrue(isLimitedPoolOpen(WINDOW, 1999));
        assert.isFalse(isLimitedPoolOpen(WINDOW, 2000));
    });

    suite.test('結束不晚於開始、或時間非有限數的時間窗不會上架', () => {
        assert.isFalse(isLimitedPoolOpen({ ...WINDOW, endMs: 1000 }, 1000));
        assert.isFalse(isLimitedPoolOpen({ ...WINDOW, startMs: Number.NaN }, 1500));
        assert.isFalse(isLimitedPoolOpen(WINDOW, Number.POSITIVE_INFINITY));
    });

    suite.test('openLimitedPools 只回傳此刻開放的池子，保留輸入順序', () => {
        const other: LimitedPoolWindow = { poolId: 'limited-other', startMs: 1500, endMs: 3000, featuredGeneralIds: [] };
        const late: LimitedPoolWindow = { poolId: 'limited-late', startMs: 5000, endMs: 6000, featuredGeneralIds: [] };
        const open = openLimitedPools([WINDOW, late, other], 1600);
        assert.equals(2, open.length);
        assert.equals('limited-zhaoyun', open[0].poolId);
        assert.equals('limited-other', open[1].poolId);
    });

    suite.test('本期限定角色只在池子開放時回傳，且回傳新陣列不共用排程資料', () => {
        const during = featuredGeneralsOf([WINDOW], 'limited-zhaoyun', 1500);
        assert.equals(1, during.length);
        assert.equals('zhao_yun', during[0]);
        during.push('mutated');
        assert.equals(1, WINDOW.featuredGeneralIds.length);
        assert.equals(0, featuredGeneralsOf([WINDOW], 'limited-zhaoyun', 2500).length);
        assert.equals(0, featuredGeneralsOf([WINDOW], 'no-such-pool', 1500).length);
    });

    suite.test('限定池接受靈玉、不接受銅錢符', () => {
        assert.isTrue(limitedPoolAcceptsCurrency('SPIRIT_JADE'));
        assert.isFalse(limitedPoolAcceptsCurrency('BRONZE_CHARM'));
    });

    suite.test('排程檔 rates 可解析，三階機率合計為 1（不再寫死在程式）', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/limited-pool-schedule.json'), 'utf8')) as unknown;
        const rates = parseLimitedPoolRates(raw);
        assert.isTrue(rates !== null, '排程檔的 rates 應可解析');
        assert.isTrue(Math.abs(rates!.SSR + rates!.SR + rates!.R - 1) < 1e-9, '限定池機率合計應為 1');
        assert.isTrue(rates!.SSR >= 0 && rates!.SR >= 0 && rates!.R >= 0);
    });

    suite.test('rates 缺欄位、負數、或合計不為 1 時回傳 null（退回共用機率）', () => {
        assert.isTrue(parseLimitedPoolRates({}) === null);
        assert.isTrue(parseLimitedPoolRates({ rates: { SSR: 0.03, SR: 0.1 } }) === null);
        assert.isTrue(parseLimitedPoolRates({ rates: { SSR: -0.1, SR: 0.1, R: 1 } }) === null);
        assert.isTrue(parseLimitedPoolRates({ rates: { SSR: 0.05, SR: 0.1, R: 0.87 } }) === null);
        const ok = parseLimitedPoolRates({ rates: { SSR: 0.02, SR: 0.18, R: 0.8 } });
        assert.equals(0.02, ok!.SSR);
    });

    return suite;
}
