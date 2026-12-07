/**
 * LifeProductStock 純邏輯測試（PROG-2-10851）
 *
 * 驗證：產出表與成品表校驗（fail-fast）、練習成品入庫（每技能一種、outcome 產出、非法拒絕）、
 * 食物成品處置偏好解析（預設／玩家偏好／非食物拒絕）、食物換糧草守恆與先驗足量（失敗不動狀態）。
 * 測試不經 run-cli.ts 直接註冊，由 run-cli 自動掃描 tests/*.test.ts 的 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { InMemoryInventoryPort } from '../assets/scripts/core/shared-base/SharedBaseLocalAdapters';
import { createEmptyWalletState } from '../assets/scripts/core/economy/EconomyWalletModel';
import {
    DEFAULT_LIFE_GOODS,
    DEFAULT_PRODUCT_STOCK_CONFIG,
    applyPracticeProductGrant,
    buildLifeGoodsIndex,
    goodOfSkill,
    planPracticeProductGrant,
    productItemIdOf,
    resolveFoodDispositions,
    settleFoodToGrain,
    validateProductStockConfig,
} from '../assets/scripts/core/economy/LifeProductStock';
import type { FoodDisposition } from '../assets/scripts/core/economy/LifeProductStock';
import type { GoldGrainRateQuote } from '../assets/scripts/core/economy/GoldGrainRate';

const COOKING_ITEM = 'ITEM_GOOD_COOKING_BREW';

function validConfigRaw(): Record<string, unknown> {
    return {
        itemIdPrefix: 'ITEM_',
        yieldByOutcome: { success: 1, draw: 1, fail: 0 },
        foodModes: { to_grain: 'toGrain', list: 'list', keep: 'keep' },
        defaultFoodMode: 'keep',
        playerFoodModeChoices: ['to_grain', 'list', 'keep'],
    };
}

export function createLifeProductStockSuite(): TestSuite {
    const suite = new TestSuite('LifeProductStock (練習成品入庫＋食物換糧草 PROG-2-10851)');

    suite.test('產出表與成品表校驗：合法資料通過，缺項或負數丟錯', () => {
        assert.equals(1, DEFAULT_PRODUCT_STOCK_CONFIG.yieldByOutcome.success);
        assert.equals(0, DEFAULT_PRODUCT_STOCK_CONFIG.yieldByOutcome.fail);
        const bad = validConfigRaw();
        (bad.yieldByOutcome as Record<string, number>).fail = -1;
        assert.throws(() => validateProductStockConfig(bad));
        const noPrefix = validConfigRaw();
        noPrefix.itemIdPrefix = '';
        assert.throws(() => validateProductStockConfig(noPrefix));
        assert.throws(() => buildLifeGoodsIndex({ schema: 'wrong', goods: [] }));
        assert.throws(() => buildLifeGoodsIndex({
            schema: 'market-goods.v1',
            goods: [
                { id: 'g1', skillId: 'a', category: 'x', basePrice: 1, grainValue: 0 },
                { id: 'g2', skillId: 'a', category: 'x', basePrice: 1, grainValue: 0 },
            ],
        }), '同一技能不可有兩種成品');
    });

    suite.test('成品表：每技能一種，成品 id 與 itemId 規則', () => {
        assert.equals(52, DEFAULT_LIFE_GOODS.size);
        const smithing = goodOfSkill('smithing');
        assert.equals('good_smithing', smithing?.id ?? '');
        assert.equals('ITEM_GOOD_COOKING_BREW', productItemIdOf('good_cooking_brew'));
        assert.equals(undefined, goodOfSkill('no_such_skill'));
    });

    suite.test('練習成品入庫：success／draw 產出 1 件，fail 不入庫，未知技能與非法結果拒絕', () => {
        const ok = planPracticeProductGrant('cooking_brew', 'success');
        assert.isTrue(ok.ok);
        if (ok.ok) {
            assert.equals(COOKING_ITEM, ok.itemId);
            assert.equals(1, ok.count);
        }
        const draw = planPracticeProductGrant('cooking_brew', 'draw');
        assert.isTrue(draw.ok);
        const fail = planPracticeProductGrant('cooking_brew', 'fail');
        assert.equals(false, fail.ok);
        if (!fail.ok) assert.equals('no-yield', fail.reason);
        const unknown = planPracticeProductGrant('no_such_skill', 'success');
        if (!unknown.ok) assert.equals('unknown-skill', unknown.reason);
        const bad = planPracticeProductGrant('cooking_brew', 'perfect');
        if (!bad.ok) assert.equals('bad-outcome', bad.reason);
    });

    suite.test('練習成品入庫：applyPracticeProductGrant 寫進背包；計畫不合法時不碰背包', () => {
        const inv = new InMemoryInventoryPort();
        const plan = planPracticeProductGrant('cooking_brew', 'success');
        const r = applyPracticeProductGrant(inv, plan);
        assert.isTrue(r.ok);
        assert.equals(1, inv.countOf(COOKING_ITEM));
        const failPlan = planPracticeProductGrant('cooking_brew', 'fail');
        const r2 = applyPracticeProductGrant(inv, failPlan);
        assert.equals(false, r2.ok);
        assert.equals(1, inv.countOf(COOKING_ITEM));
    });

    suite.test('食物處置解析：預設取成品 defaultFoodMode，玩家偏好覆寫，非食物與壞數量拒絕', () => {
        const d = resolveFoodDispositions([{ goodId: 'good_cooking_brew', count: 2 }]);
        assert.isTrue(d.ok);
        if (d.ok) {
            assert.equals('toGrain', d.entries[0].policy);
            assert.equals(18, d.entries[0].grainRate);
        }
        const pref = resolveFoodDispositions(
            [{ goodId: 'good_cooking_brew', count: 2 }],
            { good_cooking_brew: 'list' },
        );
        if (pref.ok) assert.equals('list', pref.entries[0].policy);
        const notFood = resolveFoodDispositions([{ goodId: 'good_smithing', count: 1 }]);
        if (!notFood.ok) assert.equals('not-food', notFood.reason);
        const zero = resolveFoodDispositions([{ goodId: 'good_cooking_brew', count: 0 }]);
        if (!zero.ok) assert.equals('bad-amount', zero.reason);
        const unknown = resolveFoodDispositions([{ goodId: 'good_nope', count: 1 }]);
        if (!unknown.ok) assert.equals('unknown-good', unknown.reason);
        const badMode = resolveFoodDispositions(
            [{ goodId: 'good_cooking_brew', count: 1 }],
            { good_cooking_brew: 'sell' as unknown as 'list' },
        );
        if (!badMode.ok) assert.equals('bad-mode', badMode.reason);
    });

    suite.test('食物換糧草：守恆（糧草增量＝數量×grainValue）、扣背包、先驗足量失敗不動狀態', () => {
        const inv = new InMemoryInventoryPort();
        inv.grant(COOKING_ITEM, 3);
        const state = createEmptyWalletState();
        const entries = resolveFoodDispositions([{ goodId: 'good_cooking_brew', count: 2 }]);
        if (!entries.ok) throw new Error('setup');
        const r = settleFoodToGrain({ eventId: 'T-1', timestamp: 1, state, inventory: inv, entries: entries.entries });
        assert.isTrue(r.ok);
        if (r.ok) {
            assert.equals(36, r.grainGained);
            assert.equals(36, r.state.treasury.grain);
            assert.equals(0, state.treasury.grain);
            assert.equals(1, inv.countOf(COOKING_ITEM));
            assert.equals(2, r.consumed[0].count);
        }

        const tooMany: FoodDisposition[] = [{ ...entries.entries[0], count: 5 }];
        const r2 = settleFoodToGrain({ eventId: 'T-2', timestamp: 1, state, inventory: inv, entries: tooMany });
        assert.equals(false, r2.ok);
        if (!r2.ok) assert.equals('insufficient-item', r2.reason);
        assert.equals(1, inv.countOf(COOKING_ITEM));
        assert.equals(0, state.treasury.grain);
    });

    suite.test('食物換糧（本季報價）：逐項匯率改由 GoldGrainRate 換算，戰時少糧；糧草增量＝數量×匯率；先驗足量失敗不動狀態', () => {
        const inv = new InMemoryInventoryPort();
        inv.grant(COOKING_ITEM, 2);
        const state = createEmptyWalletState();
        // 戰爭中本季換糧價 0.18（基準 0.1）：grainValue 18 → 18 × 0.1 ÷ 0.18 = 10 糧／件
        const quote: GoldGrainRateQuote = { goldPerGrain: 0.18, rawGoldPerGrain: 0.18, factors: { event: 1.8, fluctuation: 1 }, clamped: false };
        const entries = resolveFoodDispositions([{ goodId: 'good_cooking_brew', count: 2 }], {}, undefined, undefined, { quote, baseGoldPerGrain: 0.1 });
        assert.isTrue(entries.ok);
        if (!entries.ok) return;
        assert.equals(10, entries.entries[0].grainRate);
        const r = settleFoodToGrain({ eventId: 'T-P1', timestamp: 1, state, inventory: inv, entries: entries.entries });
        assert.isTrue(r.ok);
        if (r.ok) {
            assert.equals(20, r.grainGained);
            assert.equals(20, r.state.treasury.grain);
        }
        const tooMany: FoodDisposition[] = [{ ...entries.entries[0], count: 5 }];
        const r2 = settleFoodToGrain({ eventId: 'T-P2', timestamp: 1, state, inventory: inv, entries: tooMany });
        assert.equals(false, r2.ok);
        assert.equals(0, inv.countOf(COOKING_ITEM));
        assert.equals(0, state.treasury.grain);
        const noPricing = resolveFoodDispositions([{ goodId: 'good_cooking_brew', count: 1 }]);
        if (noPricing.ok) assert.equals(18, noPricing.entries[0].grainRate);
    });

    suite.test('食物處置 list／keep 不動府庫與背包', () => {
        const inv = new InMemoryInventoryPort();
        inv.grant(COOKING_ITEM, 4);
        const state = createEmptyWalletState();
        const entries = resolveFoodDispositions(
            [{ goodId: 'good_cooking_brew', count: 2 }],
            { good_cooking_brew: 'keep' },
        );
        if (!entries.ok) throw new Error('setup');
        const r = settleFoodToGrain({ eventId: 'T-3', timestamp: 1, state, inventory: inv, entries: entries.entries });
        assert.isTrue(r.ok);
        if (r.ok) {
            assert.equals(0, r.grainGained);
            assert.lengthEquals(0, r.consumed);
        }
        assert.equals(4, inv.countOf(COOKING_ITEM));
        assert.equals(0, state.treasury.grain);
    });

    suite.test('大廳預設：goods 的 defaultFoodMode 皆為 to_grain 食物成品，且食物 id 存在於成品表', () => {
        const foods = [...DEFAULT_LIFE_GOODS.values()].filter((g) => g.defaultFoodMode !== undefined);
        assert.isTrue(foods.length > 0);
        for (const g of foods) assert.equals('to_grain', g.defaultFoodMode ?? '');
    });

    return suite;
}
