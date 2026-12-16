/**
 * FoodToGrain — 食物換府庫軍糧測試（前綴 FOODGRAIN）
 *
 * 驗證：設定讀取（缺欄、負上限、非正整數比例即拒絕）、每季上限截斷（餘量留背包）、
 * 未知品項與非法數量拒絕、結算時先扣後入、grain.grant 失敗時退回背包、季序邊界。
 */
import { assert, TestSuite } from './TestRunner';
import {
    DEFAULT_FOOD_TO_GRAIN_CONFIG,
    GRAIN_GRANT_CMD,
    parseFoodToGrainConfig,
    planFoodToGrainCapped,
    settleFoodToGrainCapped,
    type FoodToGrainConfig,
    type GrainGrantPort,
} from '../assets/scripts/core/economy/LifeProductStock';
import type { IInventoryPort } from '../assets/scripts/core/shared-base/SharedBasePorts';

const CFG: FoodToGrainConfig = {
    perSeasonCapGrain: 50,
    ratios: { ITEM_A: 10, ITEM_B: 7 },
};

/** 假背包：記錄扣貨與退貨。 */
function fakeInventory(stock: Record<string, number>): IInventoryPort & { stock: Record<string, number> } {
    const s = { ...stock };
    return {
        stock: s,
        countOf: (id: string) => s[id] ?? 0,
        consume: (id: string, n: number) => {
            if ((s[id] ?? 0) < n) return { code: 'refused' as never, reason: 'short' };
            s[id] -= n;
            return { code: 'ok' as never };
        },
        grant: (id: string, n: number) => {
            s[id] = (s[id] ?? 0) + n;
            return { code: 'ok' as never };
        },
    };
}

/** 假共用 API：記錄 grain.grant 呼叫。 */
function fakeGrant(ok: boolean): GrainGrantPort & { calls: Array<{ name: string; args: unknown }> } {
    const calls: Array<{ name: string; args: unknown }> = [];
    return {
        calls,
        cmd: async (name: string, args: unknown) => {
            calls.push({ name, args });
            return ok ? { ok: true } : { ok: false, errorCode: 'refused' };
        },
    };
}

export function createFoodToGrainSuite(): TestSuite {
    const suite = new TestSuite('FoodToGrain (食物換府庫軍糧 FOODGRAIN)');

    suite.test('設定讀取：上限與比例合法才接受，缺欄、負上限、小數比例、零比例皆拒絕', () => {
        assert.equals(50, parseFoodToGrainConfig({ perSeasonCapGrain: 50, ratios: { ITEM_A: 10 } })?.perSeasonCapGrain ?? -1);
        assert.equals(null, parseFoodToGrainConfig({ ratios: { ITEM_A: 10 } }));
        assert.equals(null, parseFoodToGrainConfig({ perSeasonCapGrain: -1, ratios: {} }));
        assert.equals(null, parseFoodToGrainConfig({ perSeasonCapGrain: 50, ratios: { ITEM_A: 2.5 } }));
        assert.equals(null, parseFoodToGrainConfig({ perSeasonCapGrain: 50, ratios: { ITEM_A: 0 } }));
        assert.equals(null, parseFoodToGrainConfig(null));
    });

    suite.test('資料檔：預設設定可讀取，且每個食物比例為正整數', () => {
        assert.equals(true, Object.keys(DEFAULT_FOOD_TO_GRAIN_CONFIG.ratios).length > 0);
        assert.equals(18, DEFAULT_FOOD_TO_GRAIN_CONFIG.ratios['ITEM_GOOD_COOKING_BREW']);
        assert.equals(true, DEFAULT_FOOD_TO_GRAIN_CONFIG.perSeasonCapGrain > 0);
    });

    suite.test('計畫：在上限內全數換入，糧 = 數量 × 比例', () => {
        const r = planFoodToGrainCapped({ lines: [{ itemId: 'ITEM_A', count: 3 }], usedGrainThisSeason: 0, config: CFG });
        assert.equals(true, r.ok);
        if (r.ok) {
            assert.equals(30, r.plan.grainGranted);
            assert.equals(3, r.plan.consume[0].count);
            assert.equals(0, r.plan.leftover.length);
            assert.equals(30, r.plan.usedGrainAfter);
        }
    });

    suite.test('每季上限：超出部分留在背包（leftover），不視為錯誤', () => {
        // 上限 50，已換 20，剩 30：ITEM_A 比例 10 最多 3 個（30 糧），之後剩 0，ITEM_B 全部留背包。
        const r = planFoodToGrainCapped({
            lines: [{ itemId: 'ITEM_A', count: 5 }, { itemId: 'ITEM_B', count: 5 }],
            usedGrainThisSeason: 20,
            config: CFG,
        });
        assert.equals(true, r.ok);
        if (r.ok) {
            assert.equals(30, r.plan.grainGranted);
            assert.equals(50, r.plan.usedGrainAfter);
            assert.equals(1, r.plan.consume.length);
            assert.equals(3, r.plan.consume[0].count);
            assert.equals(2, r.plan.leftover[0].count);
            assert.equals(5, r.plan.leftover[1].count);
        }
    });

    suite.test('每季上限已滿：全部留背包，糧為 0', () => {
        const r = planFoodToGrainCapped({ lines: [{ itemId: 'ITEM_A', count: 2 }], usedGrainThisSeason: 50, config: CFG });
        assert.equals(true, r.ok);
        if (r.ok) {
            assert.equals(0, r.plan.grainGranted);
            assert.equals(0, r.plan.consume.length);
            assert.equals(2, r.plan.leftover[0].count);
        }
    });

    suite.test('拒絕：未知食物、非正整數數量、負的已換量', () => {
        assert.equals(false, planFoodToGrainCapped({ lines: [{ itemId: 'ITEM_X', count: 1 }], usedGrainThisSeason: 0, config: CFG }).ok);
        assert.equals(false, planFoodToGrainCapped({ lines: [{ itemId: 'ITEM_A', count: 0 }], usedGrainThisSeason: 0, config: CFG }).ok);
        assert.equals(false, planFoodToGrainCapped({ lines: [{ itemId: 'ITEM_A', count: 1.5 }], usedGrainThisSeason: 0, config: CFG }).ok);
        assert.equals(false, planFoodToGrainCapped({ lines: [], usedGrainThisSeason: -1, config: CFG }).ok);
    });

    suite.test('結算：先扣背包、再呼叫 grain.grant 入府庫，參數含數量與來源', async () => {
        const inv = fakeInventory({ ITEM_A: 4 });
        const grant = fakeGrant(true);
        const r = await settleFoodToGrainCapped({
            eventId: 'EV-1', season: 3, lines: [{ itemId: 'ITEM_A', count: 2 }],
            usedGrainThisSeason: 0, inventory: inv, grant, config: CFG,
        });
        assert.equals(true, r.ok);
        assert.equals(2, inv.stock['ITEM_A']);
        assert.equals(1, grant.calls.length);
        assert.equals(GRAIN_GRANT_CMD, grant.calls[0].name);
        const args = grant.calls[0].args as { amount: number; source: string; sourceRef: string };
        assert.equals(20, args.amount);
        assert.equals('FOOD_CONVERT', args.source);
        assert.equals('food-to-grain:3:EV-1', args.sourceRef);
    });

    suite.test('結算：grain.grant 失敗時已扣成品全數退回背包', async () => {
        const inv = fakeInventory({ ITEM_A: 4 });
        const r = await settleFoodToGrainCapped({
            eventId: 'EV-2', season: 1, lines: [{ itemId: 'ITEM_A', count: 2 }],
            usedGrainThisSeason: 0, inventory: inv, grant: fakeGrant(false), config: CFG,
        });
        assert.equals(false, r.ok);
        if (!r.ok) assert.equals('grant-refused', r.reason);
        assert.equals(4, inv.stock['ITEM_A']);
    });

    suite.test('結算：背包不足時不扣、不呼叫 API', async () => {
        const inv = fakeInventory({ ITEM_A: 1 });
        const grant = fakeGrant(true);
        const r = await settleFoodToGrainCapped({
            eventId: 'EV-3', season: 2, lines: [{ itemId: 'ITEM_A', count: 2 }],
            usedGrainThisSeason: 0, inventory: inv, grant, config: CFG,
        });
        assert.equals(false, r.ok);
        if (!r.ok) assert.equals('insufficient-item', r.reason);
        assert.equals(1, inv.stock['ITEM_A']);
        assert.equals(0, grant.calls.length);
    });

    suite.test('結算：季序必須為 1～4；上限已滿時不呼叫 API', async () => {
        const bad = await settleFoodToGrainCapped({
            eventId: 'EV-4', season: 5, lines: [{ itemId: 'ITEM_A', count: 1 }],
            usedGrainThisSeason: 0, inventory: fakeInventory({ ITEM_A: 1 }), grant: fakeGrant(true), config: CFG,
        });
        assert.equals(false, bad.ok);
        const grant = fakeGrant(true);
        const full = await settleFoodToGrainCapped({
            eventId: 'EV-5', season: 4, lines: [{ itemId: 'ITEM_A', count: 1 }],
            usedGrainThisSeason: 50, inventory: fakeInventory({ ITEM_A: 1 }), grant, config: CFG,
        });
        assert.equals(true, full.ok);
        assert.equals(0, grant.calls.length);
    });

    return suite;
}
