/**
 * GachaPity1210.test.ts — 天命值（大保底 200 抽）計數與兌換的模擬驗證（PROG-2-11522）
 *
 * 驗證目的（以現行程式與規格 doc_spec_0463／doc_spec_0042 為準）：
 *   1. 抽滿 200 抽會得到 1 次天命商店資格；資格用來兌換本池（限定池為焦點）SSR。
 *      注意：200 抽「不會」自動保證那一抽是 UP，也不會自動發放 UP；UP 要靠兌換拿到。
 *   2. 計數跨十連累計（每抽 +1，十連是十次單抽接續，不重置）。
 *   3. 存讀檔（JSON 來回）後計數與已兌換次數不歸零。
 *   4. 抽到 UP 或兌換之後計數「不歸零」：累計抽數照加，兌換不動累計抽數（規格暫定條文）。
 *   5. 介面顯示的天命值是 pullCount % 200（200 抽後顯示 0/200，但商店已有 1 次資格）。
 *
 * 全部是純邏輯，以固定 rng 重現，不開場景。
 * Unity 對照：EditMode Test，直接驅動抽卡計數器。
 */
import { assert, TestSuite } from './TestRunner';
import { destinyShopCredits, exchangeDestinyShop, DESTINY_SHOP_PULLS_PER_EXCHANGE } from '../assets/scripts/core/systems/DestinyShop';
import { drawGeneralOnce, normalizeGachaPity, normalizeGachaPityBook, type GachaPityBook, type GachaPityState, type GachaPool } from '../assets/scripts/core/systems/GachaDraw';
import { gachaPityOf } from '../assets/scripts/core/gacha/GachaApi';

/** 固定種子的線性同餘亂數，回傳 [0,1) */
function seeded(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

/** 測試用池：焦點 SSR 兩位（Up）、常設 SSR 一位、SR 與 R 各若干 */
function makePool(): GachaPool<string> {
    return {
        ssrUp: ['focusA', 'focusB'],
        ssrOther: ['ssrX'],
        srUp: ['srUp1'],
        srOther: ['srA', 'srB'],
        rOther: ['rA', 'rB', 'rC'],
    };
}

/** 連續抽 n 次，每次把上一抽的 nextPity 接到下一抽（模擬存檔後的單抽／十連接續） */
function drawChain(n: number, start: GachaPityState, rng: () => number): { state: GachaPityState; ssrUpHits: number; creditsSeen: number[] } {
    let state = start;
    let ssrUpHits = 0;
    const creditsSeen: number[] = [];
    const pool = makePool();
    for (let i = 0; i < n; i++) {
        const drawn = drawGeneralOnce(pool, state, rng);
        if (drawn.rarity === 'SSR' && pool.ssrUp.includes(drawn.item)) ssrUpHits++;
        state = drawn.nextPity;
        creditsSeen.push(destinyShopCredits(state));
    }
    return { state, ssrUpHits, creditsSeen };
}

export function createGachaPity1210Suite(): TestSuite {
    const suite = new TestSuite('GachaPity1210 (天命值 200 抽計數與兌換模擬 PROG-2-11522)');

    suite.test('抽滿 200 抽：恰好得到 1 次天命商店資格；199 抽時還沒有', () => {
        assert.equals(200, DESTINY_SHOP_PULLS_PER_EXCHANGE);
        const rng = seeded(1210);
        const run = drawChain(199, { pullCount: 0 }, rng);
        assert.equals(199, run.state.pullCount);
        assert.equals(0, destinyShopCredits(run.state));
        const last = drawChain(1, run.state, rng);
        assert.equals(200, last.state.pullCount);
        assert.equals(1, destinyShopCredits(last.state));
    });

    suite.test('200 抽資格可兌換本池焦點 SSR（UP）；兌換後已兌換 +1，資格歸零', () => {
        const rng = seeded(7);
        const run = drawChain(200, { pullCount: 0 }, rng);
        const pool = makePool();
        const ssrIds = [...pool.ssrUp, ...pool.ssrOther];
        const poolIds = ['focusA', 'focusB', 'ssrX', 'srUp1', 'srA', 'srB', 'rA', 'rB', 'rC'];
        const ok = exchangeDestinyShop(run.state, 'focusA', poolIds, ssrIds);
        assert.isTrue(ok.reason === null);
        assert.equals(1, ok.nextPity!.destinyExchanges!);
        assert.equals(0, destinyShopCredits(ok.nextPity));
        const again = exchangeDestinyShop(ok.nextPity!, 'focusB', poolIds, ssrIds);
        assert.equals('no-credit', again.reason!);
    });

    suite.test('200 抽本身不保證那一抽是 UP：第 200 抽擲到 R 時只會被小保底提到 SR，且不是 UP；資格仍會發', () => {
        // 前 199 抽推進計數；第 200 抽 rng 給高值 → 擲到 R，但 200 是 50 的倍數，小保底提為 SR（非 UP 桶）
        const pool = makePool();
        const pre = drawChain(199, { pullCount: 0 }, seeded(99)).state;
        const drawn = drawGeneralOnce(pool, pre, () => 0.99);
        assert.equals(200, drawn.nextPity.pullCount);
        assert.isTrue(drawn.pityApplied);
        assert.equals('SR', drawn.rarity);
        assert.isFalse(pool.srUp.includes(drawn.item));
        assert.isFalse(pool.ssrUp.includes(drawn.item));
        assert.equals(1, destinyShopCredits(drawn.nextPity));
    });

    suite.test('計數跨十連累計：十連 = 十次接續單抽，20 組十連後正好 200 抽、1 次資格', () => {
        const rng = seeded(4242);
        let state: GachaPityState = { pullCount: 0 };
        const creditsAfterEachTen: number[] = [];
        for (let ten = 0; ten < 20; ten++) {
            const run = drawChain(10, state, rng);
            state = run.state;
            creditsAfterEachTen.push(destinyShopCredits(state));
        }
        assert.equals(200, state.pullCount);
        assert.equals(1, destinyShopCredits(state));
        // 第 19 組十連結束時（190 抽）還沒有資格，第 20 組結束時才出現
        assert.equals(0, creditsAfterEachTen[18]);
        assert.equals(1, creditsAfterEachTen[19]);
    });

    suite.test('存讀檔（JSON 來回）後計數與已兌換次數不歸零，續抽從原本的抽數接續', () => {
        const run = drawChain(237, { pullCount: 0 }, seeded(555));
        const withExchange: GachaPityState = { ...run.state, destinyExchanges: 1 };
        const book: GachaPityBook = { GENERAL_LIMITED_01: withExchange };
        // 模擬寫入存檔再讀回
        const loaded = normalizeGachaPityBook(JSON.parse(JSON.stringify(book)));
        const restored = loaded.GENERAL_LIMITED_01;
        assert.equals(237, restored.pullCount);
        assert.equals(1, restored.destinyExchanges!);
        assert.equals(run.state.lastSsrPull ?? -1, restored.lastSsrPull ?? -1);
        assert.equals(0, destinyShopCredits(restored));
        // 續抽 63 抽 → 300 抽，資格 1 次（300/200 = 1，扣掉已兌換 1 次後為 0）
        const cont = drawChain(63, restored, seeded(8));
        assert.equals(300, cont.state.pullCount);
        assert.equals(1, cont.state.destinyExchanges!);
        assert.equals(0, destinyShopCredits(cont.state));
    });

    suite.test('舊存檔缺欄位或壞值：計數從 0 起算，不會因讀檔變成負數或 NaN', () => {
        assert.equals(0, normalizeGachaPity(undefined).pullCount);
        assert.equals(0, normalizeGachaPity({ pullCount: -5 }).pullCount);
        assert.equals(0, normalizeGachaPity({ pullCount: 1.5 }).pullCount);
        assert.equals(0, destinyShopCredits({ pullCount: 'abc' }));
    });

    suite.test('抽到 UP 之後計數不歸零：UP 那一抽照常 +1，之後再抽到 200 仍只得 1 次資格（規格暫定：兌換與 UP 都不動累計抽數）', () => {
        const pool = makePool();
        // 強制 SSR + UP：rates 全部 SSR，rng 固定 0 → 必定 Up 桶
        const upRates = { SSR: 1, SR: 0, R: 0 } as const;
        const pre = drawChain(120, { pullCount: 0 }, seeded(31)).state;
        const up = drawGeneralOnce(pool, pre, () => 0, upRates);
        assert.equals('SSR', up.rarity);
        assert.isTrue(pool.ssrUp.includes(up.item));
        assert.equals(121, up.nextPity.pullCount);
        assert.equals(121, up.nextPity.lastSsrPull!);
        // 接著抽到第 200 抽，應仍只有 1 次資格（沒有因為 UP 而重算或歸零）
        const tail = drawChain(79, up.nextPity, seeded(77));
        assert.equals(200, tail.state.pullCount);
        assert.equals(1, destinyShopCredits(tail.state));
    });

    suite.test('顯示：限定池天命值是 pullCount % 200（200 抽後顯示 0/200），與商店資格數並存', () => {
        const at199 = gachaPityOf('限定池', 199, 0, 50, DESTINY_SHOP_PULLS_PER_EXCHANGE);
        assert.equals(199, at199.destinyCurrent);
        assert.equals(200, at199.destinyMax);
        const at200 = gachaPityOf('限定池', 200, 0, 50, DESTINY_SHOP_PULLS_PER_EXCHANGE);
        assert.equals(0, at200.destinyCurrent);
        assert.equals(1, destinyShopCredits({ pullCount: 200 }));
    });

    return suite;
}
