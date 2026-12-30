/**
 * LifeCookingShopGame — 食物店簡化 Overcooked（切／煮／上菜）純邏輯測試
 */
import { TestSuite, assert } from './TestRunner';
import {
    createCookingShopGame, localCookingShopSink, CUT_SEC, COOK_SEC, BURN_AFTER_SEC,
    ORDER_LIFE_SEC, SERVE_BASE, WRONG_SERVE_PENALTY, COOK_DUR_MIN_SEC, COOK_DUR_MAX_SEC,
} from '../assets/scripts/core/life/cooking/CookingShopGame';

function seeded(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}

export function createLifeCookingShopGameSuite(): TestSuite {
    const suite = new TestSuite('LifeCookingShopGame 食物店烹飪（切／煮／上菜）');

    suite.test('時長夾在 30～45 秒', () => {
        const lo = createCookingShopGame({ rng: seeded(1), durationSec: 5 }).view().timeLeftSec;
        const hi = createCookingShopGame({ rng: seeded(1), durationSec: 999 }).view().timeLeftSec;
        assert.equals(lo, COOK_DUR_MIN_SEC);
        assert.equals(hi, COOK_DUR_MAX_SEC);
    });

    suite.test('一開局會有單進來（排隊）', () => {
        const g = createCookingShopGame({ rng: seeded(2), durationSec: 40 });
        g.tick(10);
        assert.isTrue(g.view().queue.length >= 1, '10 秒內至少進一張單');
    });

    suite.test('切→煮→上菜：完整走完一張單得分並計上菜', () => {
        const g = createCookingShopGame({ rng: seeded(3), durationSec: 40 });
        g.tick(7); // 確保有單
        g.pressStation('cut');
        assert.isTrue(g.view().board !== null, '切菜板有單');
        g.tick(CUT_SEC);
        assert.isTrue(g.view().board!.ready, '切完');
        g.pressStation('cook');
        assert.isTrue(g.view().pot !== null && g.view().pot!.state === 'cooking', '下鍋煮');
        g.tick(COOK_SEC);
        assert.equals(g.view().pot!.state, 'ready');
        g.pressStation('serve');
        const v = g.view();
        assert.equals(v.served, 1);
        assert.isTrue(v.score >= SERVE_BASE, '上菜給基礎分');
        assert.isTrue(v.pot === null, '上菜後鍋空');
    });

    suite.test('煮好沒上菜會燒焦，算漏單', () => {
        const g = createCookingShopGame({ rng: seeded(4), durationSec: 40 });
        g.tick(7);
        g.pressStation('cut');
        g.tick(CUT_SEC);
        g.pressStation('cook');
        g.tick(COOK_SEC);
        g.tick(BURN_AFTER_SEC + 0.01);
        const v = g.view();
        assert.isTrue(v.pot === null, '燒焦後鍋清空');
        assert.equals(v.missed, 1);
        assert.equals(v.served, 0);
    });

    suite.test('錯誤上菜扣分（鍋空就按上菜）', () => {
        const g = createCookingShopGame({ rng: seeded(5), durationSec: 40 });
        g.tick(7);
        g.pressStation('cut');
        g.tick(CUT_SEC);
        g.pressStation('cook');
        g.pressStation('serve'); // 還在煮
        // 先前沒分數，應被夾在 0
        assert.equals(g.view().score, 0);
        g.tick(COOK_SEC);
        g.pressStation('serve');
        assert.isTrue(g.view().score > 0, '煮好後上菜加分');
    });

    suite.test('排隊的單超過壽命就漏掉', () => {
        const g = createCookingShopGame({ rng: seeded(6), durationSec: 45 });
        for (let i = 0; i < (ORDER_LIFE_SEC + 8) / 0.5; i++) g.tick(0.5); // 全程不操作，分小步推進
        assert.isTrue(g.view().missed >= 1, '放著不管的單會漏');
    });

    suite.test('結束時結算：星數與獎勵等級', () => {
        const g = createCookingShopGame({ rng: seeded(7), durationSec: 30 });
        assert.isTrue(!g.finished(), '開局未結束');
        assert.equals(g.result(), null);
        g.tick(30);
        assert.isTrue(g.finished(), '時間到就結束');
        const r = g.result();
        assert.isTrue(r !== null, '結束後有結果');
        assert.equals(r!.stars, 0, '什麼都不做 0 星');
        assert.equals(r!.rewardTier, 'bad');
        assert.equals(r!.durationSec, 30);
    });

    suite.test('同種子結果可重現', () => {
        const run = (): string => {
            const g = createCookingShopGame({ rng: seeded(99), durationSec: 35 });
            for (let i = 0; i < 200; i++) {
                g.tick(0.2);
                if (i % 7 === 0) g.pressStation('cut');
                if (i % 11 === 0) g.pressStation('cook');
                if (i % 5 === 0) g.pressStation('serve');
            }
            return JSON.stringify(g.result());
        };
        assert.equals(run(), run());
    });

    suite.test('本機獎勵 adapter 回報成功（伺服器接口預留）', async () => {
        const ok = await localCookingShopSink().grant({ score: 0, served: 0, missed: 0, stars: 0, rewardTier: 'bad', durationSec: 30 }, 'shop_test');
        assert.isTrue(ok, '本機 adapter 回傳 true');
    });

    return suite;
}
