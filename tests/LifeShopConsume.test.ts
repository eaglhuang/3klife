/**
 * LifeShopConsume.test.ts — 生活圈店面消費（PM 12/18：食物店＝花 25 銀、心情 +1、每季 3 次）
 */
import { assert, TestSuite } from './TestRunner';
import { consumeAtShop, clampMood, type ShopConsumeWallet } from '../assets/scripts/core/life/ShopConsume';

function wallet(gold: number): ShopConsumeWallet & { gold: number } {
    const w = {
        gold,
        balance(c: string) { return c === 'silver' ? w.gold : 0; },
        spend(c: string, amt: number) { if (c !== 'silver' || w.gold < amt) return false; w.gold -= amt; return true; },
    };
    return w;
}

const FOOD = { silverCost: 25, moodDelta: 1, perSeasonLimit: 3 };

export function createLifeShopConsumeSuite(): TestSuite {
    const suite = new TestSuite('LifeShopConsume（店面消費）');

    suite.test('成功：扣 25 銀、心情 +1、次數 +1', () => {
        const w = wallet(100);
        const r = consumeAtShop({ rule: FOOD, wallet: w, countSoFar: 0, mood: 0 });
        assert.isTrue(r.ok);
        if (!r.ok) return;
        assert.equals(r.silverSpent, 25);
        assert.equals(r.newMood, 1);
        assert.equals(r.count, 1);
        assert.equals(w.gold, 75);
    });

    suite.test('每季第 4 次被擋（limit），不扣銀', () => {
        const w = wallet(100);
        const r = consumeAtShop({ rule: FOOD, wallet: w, countSoFar: 3, mood: 0 });
        assert.equals(r.ok, false);
        assert.equals(!r.ok && r.reason, 'limit');
        assert.equals(w.gold, 100);
    });

    suite.test('銀兩不足回 poor，不扣銀、不加心情', () => {
        const w = wallet(24);
        const r = consumeAtShop({ rule: FOOD, wallet: w, countSoFar: 0, mood: 0 });
        assert.equals(!r.ok && r.reason, 'poor');
        assert.equals(w.gold, 24);
    });

    suite.test('沒有消費規則的店回 no-rule', () => {
        const w = wallet(100);
        const r = consumeAtShop({ rule: undefined, wallet: w, countSoFar: 0, mood: 0 });
        assert.equals(!r.ok && r.reason, 'no-rule');
        assert.equals(w.gold, 100);
    });

    suite.test('心情夾在 −50～+50', () => {
        assert.equals(clampMood(60), 50);
        assert.equals(clampMood(-70), -50);
        const r = consumeAtShop({ rule: FOOD, wallet: wallet(100), countSoFar: 0, mood: 50 });
        assert.isTrue(r.ok);
        if (r.ok) assert.equals(r.newMood, 50);
    });

    suite.test('扣款失敗（spend 回 false）回 spend-failed，不算次數', () => {
        const w = { balance: () => 100, spend: () => false };
        const r = consumeAtShop({ rule: FOOD, wallet: w, countSoFar: 0, mood: 0 });
        assert.equals(!r.ok && r.reason, 'spend-failed');
    });

    return suite;
}
