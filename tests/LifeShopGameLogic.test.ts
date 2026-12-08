/**
 * LifeShopGameLogic.test.ts — 市井店面小玩法純邏輯測試（PROG-2-10795，#3116 移植）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    bestValue, bookDeal, bookTier, innDeal, innHas, innTier, isSorted, packBreakdown, packSum, packTier, pourAdd, pourAmount, pourTier,
    sequenceDeal, sequenceTier, ShopStreak, streakBonusFor, swapped, timingPos, timingTier,
} from '../assets/scripts/ui/life/LifeShopGameLogic';
import type { Room } from '../assets/scripts/ui/life/LifeShopGameLogic';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-shop-games.json');
const games = JSON.parse(fs.readFileSync(DATA, 'utf8')) as {
    shops: Record<string, { game: string; gain: Record<string, { silver: number; prof: number; msgKey: string }> }>;
};

/** 固定序列的 rnd，讓測試可重現 */
function seq(values: number[]): () => number {
    let i = 0;
    return () => values[i++ % values.length];
}

const POOL: Room[] = [
    { name: 'A', tags: ['window', 'quiet'] },
    { name: 'B', tags: ['hotwater', 'stairs'] },
    { name: 'C', tags: ['airy', 'spacious'] },
    { name: 'D', tags: ['quiet', 'hotwater'] },
    { name: 'E', tags: ['window', 'airy'] },
    { name: 'F', tags: ['stairs', 'spacious'] },
];

export function createLifeShopGameLogicSuite(): TestSuite {
    const suite = new TestSuite('LifeShopGameLogic (PROG-2-10795)');

    suite.test('資料：四家店都有對應玩法，三檔獎勵齊全', () => {
        for (const id of ['mkt_smithy', 'mkt_tailor', 'mkt_inn', 'mkt_bookshop']) {
            const s = games.shops[id];
            assert.isTrue(!!s, `缺 ${id}`);
            for (const tier of ['good', 'ok', 'bad']) assert.isTrue(!!s.gain[tier], `${id} 缺 ${tier}`);
        }
        assert.isTrue(games.shops['mkt_smithy'].game === 'timing');
        assert.isTrue(games.shops['mkt_tailor'].game === 'sequence');
        assert.isTrue(games.shops['mkt_inn'].game === 'match');
        assert.isTrue(games.shops['mkt_bookshop'].game === 'reorder');
    });

    suite.test('鍛造：指針來回一趟 1.6 秒，0 與 100 之間', () => {
        assert.isTrue(Math.abs(timingPos(0) - 0) < 1e-9);
        assert.isTrue(Math.abs(timingPos(800) - 100) < 1e-9);
        assert.isTrue(Math.abs(timingPos(1600) - 0) < 1e-9);
        for (let ms = 0; ms < 5000; ms += 37) {
            const p = timingPos(ms);
            assert.isTrue(p >= 0 && p <= 100, `越界 ${p}`);
        }
    });

    suite.test('鍛造：紅區為 good、黃區為 ok、其餘 bad', () => {
        const cfg = { good: [42, 58] as const, ok: [30, 70] as const };
        assert.isTrue(timingTier(50, cfg) === 'good');
        assert.isTrue(timingTier(42, cfg) === 'good');
        assert.isTrue(timingTier(35, cfg) === 'ok');
        assert.isTrue(timingTier(10, cfg) === 'bad');
    });

    suite.test('布莊：全對 good、差一根 ok、差兩根以上 bad', () => {
        assert.isTrue(sequenceTier(4, 4) === 'good');
        assert.isTrue(sequenceTier(3, 4) === 'ok');
        assert.isTrue(sequenceTier(2, 4) === 'bad');
        const s = sequenceDeal(4, 4, seq([0, 0.5, 0.99, 0.25]));
        assert.lengthEquals(4, s);
        assert.isTrue(s.every((v) => v >= 0 && v < 4));
    });

    suite.test('客棧：答案房都含該回要的特徵，且房數等於 boardSize', () => {
        const deal = innDeal(POOL, 3, 6, seq([0.1, 0.7, 0.3, 0.9, 0.5, 0.2, 0.8]));
        assert.lengthEquals(6, deal.board);
        assert.lengthEquals(3, deal.answers);
        deal.answers.forEach((room, i) => assert.isTrue(innHas(room, deal.needs[i]), `第 ${i} 回答案不符`));
        assert.isFalse(innHas(POOL[0], 'stairs'));
    });

    suite.test('客棧：全對且沒點錯為 good；少一回為 ok；錯多為 bad', () => {
        assert.isTrue(innTier(3, 3, 0) === 'good');
        assert.isTrue(innTier(2, 3, 1) === 'ok');
        assert.isTrue(innTier(1, 3, 2) === 'bad');
    });

    suite.test('書坊：交換與排序判定', () => {
        assert.isTrue(isSorted([0, 1, 2, 3]));
        assert.isFalse(isSorted([1, 0, 2, 3]));
        assert.isTrue(JSON.stringify(swapped([3, 1, 2, 0], 0, 3)) === JSON.stringify([0, 1, 2, 3]));
        const p = bookDeal(4, seq([0.1, 0.2, 0.3, 0.4, 0.5]));
        assert.isFalse(isSorted(p));
    });

    suite.test('書坊：對調少為 good、多為 ok、超過上限為 bad，未排好一律 bad', () => {
        const thr = { good: 3, max: 6 };
        assert.isTrue(bookTier(true, 2, thr) === 'good');
        assert.isTrue(bookTier(true, 5, thr) === 'ok');
        assert.isTrue(bookTier(true, 7, thr) === 'bad');
        assert.isTrue(bookTier(false, 1, thr) === 'bad');
    });

    suite.test('茶樓：水位落在好區間為 good、可接受為 ok、超過上限或太少為 bad', () => {
        const cfg = { cap: 100, good: [80, 94] as const, ok: [66, 100] as const };
        assert.equals('good', pourTier(85, cfg));
        assert.equals('ok', pourTier(70, cfg));
        assert.equals('bad', pourTier(101, cfg));
        assert.equals('bad', pourTier(40, cfg));
        assert.equals(15.5, pourAdd(10, 5.5));
        assert.equals(11, pourAmount([11, 21], () => 0));
    });

    suite.test('雜貨鋪：最佳值（背包 DP）與超重判定', () => {
        const items = [{ w: 2, v: 4 }, { w: 3, v: 5 }, { w: 4, v: 8 }, { w: 5, v: 9 }];
        assert.equals(12, bestValue(items, 6));
        assert.equals(true, packSum([0, 1, 2], items, 6).over);
        assert.equals(false, packSum([0, 2], items, 6).over);
        assert.equals('good', packTier(13, 13, { good: 0.95, ok: 0.8 }));
        assert.equals('ok', packTier(11, 13, { good: 0.95, ok: 0.8 }));
        assert.equals('bad', packTier(0, 13, { good: 0.95, ok: 0.8 }));
    });

    suite.test('雜貨鋪明細：逐項列出，總重總值等於各項加總，重複點同一件只算一次', () => {
        const items = [{ w: 2, v: 4 }, { w: 3, v: 5 }, { w: 4, v: 8 }, { w: 5, v: 9 }];
        const b = packBreakdown([2, 0, 2], items, 7);
        assert.equals(2, b.lines.length);
        assert.equals(0, b.lines[0].index);
        assert.equals(6, b.weight);
        assert.equals(12, b.value);
        assert.equals(b.lines.reduce((a, l) => a + l.v, 0), b.value);
        assert.equals(1, b.spare);
        assert.equals(false, b.over);
        assert.equals(bestValue(items, 7), b.best);
        const empty = packBreakdown([], items, 7);
        assert.equals(0, empty.value);
        assert.equals(7, empty.spare);
        assert.equals(true, packBreakdown([0, 1, 2], items, 6).over);
    });

    suite.test('連擊：小成以上累加、未成歸零；各店面分開算', () => {
        const st = new ShopStreak(() => 'd1');
        assert.equals(1, st.record('a', 'ok').streak);
        assert.equals(2, st.record('a', 'good').streak);
        assert.equals(1, st.record('b', 'good').streak);
        assert.equals(0, st.record('a', 'bad').streak);
        assert.equals(1, st.record('a', 'ok').streak);
    });

    suite.test('每日首次：同一天同一家店只有第一把算，換天再算一次', () => {
        let day = 'd1';
        const st = new ShopStreak(() => day);
        assert.equals(true, st.record('a', 'bad').dailyFirst);
        assert.equals(false, st.record('a', 'good').dailyFirst);
        assert.equals(true, st.record('b', 'good').dailyFirst);
        day = 'd2';
        const r = st.record('a', 'good');
        assert.equals(true, r.dailyFirst);
        assert.equals('d2', r.day);
    });

    suite.test('連擊加成檔：取最高達標的一檔，未達標為 null', () => {
        const steps = [{ from: 2, bundleId: 'S2' }, { from: 4, bundleId: 'S4' }];
        assert.equals(null, streakBonusFor(1, steps));
        assert.equals('S2', streakBonusFor(3, steps)!.bundleId);
        assert.equals('S4', streakBonusFor(9, steps)!.bundleId);
    });

    return suite;
}
