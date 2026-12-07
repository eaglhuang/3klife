/**
 * GrainDepletionDelist — 赤字安全閥純函式測試（PROG-2-10980）
 *
 * 驗證：糧草見底才觸發、門檻邊界、未成交食物下架轉糧草、已成交／非食物保留、
 * 兌換率（品目值優先、退回全域）、多筆守恆、參數驗證、輸入不被修改、兌換率不合法整批拒絕。
 * 不經 run-cli.ts 註冊（依卡片不改 run-cli）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    applyGrainDepletionDelist,
    GRAIN_DEPLETION_DELIST_SCHEMA,
    GrainDepletionParams,
    parseGrainDepletionParams,
    seasonEndGrainDelistLines,
    settleSeasonEndGrainDelist,
    shouldDelistForGrain,
    nextGrainDelistState,
    createGrainDelistState,
    normalizeGrainDelistState,
} from '../assets/scripts/core/economy/GrainDepletionDelist';
import { createEmptyWalletState } from '../assets/scripts/core/economy/EconomyWalletModel';
import { EconomySaveSlice, MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const PARAMS: GrainDepletionParams = { schema: GRAIN_DEPLETION_DELIST_SCHEMA, provisional: true, triggerGrainAtOrBelow: 0 };
const FOOD_GRAIN_VALUE: Record<string, number> = { rice_cake: 12 };

function listing(id: string, itemId: string, count: number, overrides: Partial<MarketListing> = {}): MarketListing {
    return { id, sellerId: 'seller', itemId, count, unitPriceGold: 5, buyerId: null, createdSeason: 3, settledAt: null, ...overrides };
}

function economy(grain: number, gold = 0): EconomySaveSlice {
    return { ...createEmptyWalletState(), treasury: { gold, grain } };
}

function runWith(overrides: Partial<Parameters<typeof applyGrainDepletionDelist>[0]>) {
    return applyGrainDepletionDelist({
        eventId: 'D-1',
        timestamp: 100,
        economy: economy(0, 50),
        listings: [listing('L-food', 'rice_cake', 3)],
        params: PARAMS,
        isFood: (itemId) => itemId === 'rice_cake' || itemId === 'rice_cake_2',
        itemGrainValue: (itemId) => FOOD_GRAIN_VALUE[itemId],
        fallbackRate: 10,
        ...overrides,
    });
}

export function createGrainDepletionDelistSuite(): TestSuite {
    const suite = new TestSuite('GrainDepletionDelist (赤字安全閥 PROG-2-10980)');

    suite.test('糧草未見底：不觸發，掛單與府庫原樣保留', () => {
        const result = runWith({ economy: economy(5, 50) });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(false, result.triggered);
        assert.equals(1, result.listings.length);
        assert.equals(0, result.delisted.length);
        assert.equals(5, result.economy.treasury.grain);
        assert.equals(0, result.ledger.length);
    });

    suite.test('門檻邊界：糧草等於門檻即觸發，高於門檻不觸發', () => {
        const atThreshold = runWith({ economy: economy(5), params: { ...PARAMS, triggerGrainAtOrBelow: 5 } });
        assert.equals(true, atThreshold.ok);
        if (atThreshold.ok) assert.equals(true, atThreshold.triggered);
        const above = runWith({ economy: economy(6), params: { ...PARAMS, triggerGrainAtOrBelow: 5 } });
        assert.equals(true, above.ok);
        if (above.ok) assert.equals(false, above.triggered);
    });

    suite.test('糧草見底：未成交食物下架，數量 × 品目兌換值轉為府庫糧草', () => {
        const result = runWith({});
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(true, result.triggered);
        assert.equals(0, result.listings.length);
        assert.equals(1, result.delisted.length);
        assert.equals(36, result.grainGained);
        assert.equals(36, result.economy.treasury.grain);
        assert.equals(50, result.economy.treasury.gold);
    });

    suite.test('守恆：分錄糧草合計等於府庫增量，黃金不動，分錄皆為注入', () => {
        const result = runWith({
            listings: [listing('L-a', 'rice_cake', 3), listing('L-b', 'rice_cake_2', 2)],
            itemGrainValue: () => undefined,
        });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        const ledgerGrain = result.ledger.reduce((sum, entry) => sum + (entry.currency === 'grain' ? entry.delta : 0), 0);
        assert.equals(50, result.grainGained);
        assert.equals(50, ledgerGrain);
        assert.equals(50, result.economy.treasury.grain);
        assert.equals(50, result.economy.treasury.gold);
        assert.equals(true, result.ledger.every((entry) => entry.inKind !== undefined));
    });

    suite.test('兌換率：品目無 grainValue 時退回全域 fallbackRate', () => {
        const result = runWith({ itemGrainValue: () => undefined });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(30, result.grainGained);
    });

    suite.test('保留：非食物與已成交（或已有買家）的掛單不下架', () => {
        const result = runWith({
            listings: [
                listing('L-silk', 'silk', 4),
                listing('L-settled', 'rice_cake', 2, { settledAt: 2, buyerId: 'buyer' }),
                listing('L-food', 'rice_cake', 1),
            ],
        });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(2, result.listings.length);
        assert.equals('L-silk', result.listings[0].id);
        assert.equals('L-settled', result.listings[1].id);
        assert.equals(1, result.delisted.length);
        assert.equals(12, result.grainGained);
    });

    suite.test('無食物掛單：觸發但不產生分錄，府庫不變', () => {
        const result = runWith({ listings: [listing('L-silk', 'silk', 4)] });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(true, result.triggered);
        assert.equals(1, result.listings.length);
        assert.equals(0, result.ledger.length);
        assert.equals(0, result.economy.treasury.grain);
    });

    suite.test('輸入掛單表與經濟狀態不被修改', () => {
        const input = [listing('L-food', 'rice_cake', 3)];
        const eco = economy(0, 50);
        const result = runWith({ listings: input, economy: eco });
        assert.equals(true, result.ok);
        assert.equals(1, input.length);
        assert.equals(null, input[0].settledAt);
        assert.equals(0, eco.treasury.grain);
    });

    suite.test('兌換率不合法（fallback 為 0 且品目無值）整批拒絕', () => {
        const result = runWith({ itemGrainValue: () => undefined, fallbackRate: 0 });
        assert.equals(false, result.ok);
    });

    suite.test('參數驗證：格式不符回傳 null', () => {
        assert.equals(null, parseGrainDepletionParams(null));
        assert.equals(null, parseGrainDepletionParams({ schema: 'other.v1', provisional: true, triggerGrainAtOrBelow: 0 }));
        assert.equals(null, parseGrainDepletionParams({ schema: GRAIN_DEPLETION_DELIST_SCHEMA, triggerGrainAtOrBelow: 0 }));
        assert.equals(null, parseGrainDepletionParams({ schema: GRAIN_DEPLETION_DELIST_SCHEMA, provisional: true, triggerGrainAtOrBelow: -1 }));
        assert.equals(null, parseGrainDepletionParams({ schema: GRAIN_DEPLETION_DELIST_SCHEMA, provisional: true, triggerGrainAtOrBelow: 1.5 }));
        const ok = parseGrainDepletionParams({ schema: GRAIN_DEPLETION_DELIST_SCHEMA, provisional: true, triggerGrainAtOrBelow: 0 });
        assert.equals(true, ok !== null);
    });

    suite.test('空掛單表：觸發且府庫不變', () => {
        const result = runWith({ listings: [] });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(true, result.triggered);
        assert.equals(0, result.listings.length);
        assert.equals(0, result.grainGained);
    });

    return suite;
}

/** 季末接線（PROG-2-10985）：軍糧當府庫糧草、季末前後金／糧／物品守恆，並驗季報行。 */
export function createSeasonEndGrainDelistSuite(): TestSuite {
    const suite = new TestSuite('SeasonEndGrainDelist (季末赤字安全閥接線 PROG-2-10985)');
    const seasonFood = (food: number, listings: MarketListing[], gold = 50) => settleSeasonEndGrainDelist({
        eventId: 'S-1',
        timestamp: 200,
        food,
        economy: { ...economy(0, gold), personalGold: { g1: 7 } },
        listings,
        params: PARAMS,
        isFood: (itemId) => itemId === 'rice_cake' || itemId === 'rice_cake_2',
        itemGrainValue: (itemId) => FOOD_GRAIN_VALUE[itemId],
        fallbackRate: 10,
    });
    const mixed = (): MarketListing[] => [
        listing('L-a', 'rice_cake', 3),
        listing('L-b', 'rice_cake_2', 2),
        listing('L-sword', 'sword', 1),
        listing('L-sold', 'rice_cake', 1, { buyerId: 'npc', settledAt: 2 }),
    ];
    const unitsOf = (ls: readonly MarketListing[]) => ls.reduce((sum, l) => sum + l.count, 0);

    suite.test('見底：未成交食物全數下架，軍糧＝原糧＋Σ數量×兌換率，金與個人錢包不變', () => {
        const result = seasonFood(0, mixed());
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(2, result.delisted.length);
        assert.equals(36 + 20, result.food);
        assert.equals(50, result.economy.treasury.gold);
        assert.equals(0, result.economy.treasury.grain);
        assert.equals(7, result.economy.personalGold.g1);
        assert.equals(result.food, result.grainGained);
    });

    suite.test('守恆：下架前後金不變、糧增量＝下架數量×兌換率、掛單總件數減少＝下架件數', () => {
        const before = mixed();
        const result = seasonFood(0, before, 50);
        assert.equals(true, result.ok);
        if (!result.ok) return;
        const removedUnits = result.delisted.reduce((sum, d) => sum + d.count, 0);
        const expectedGrain = result.delisted.reduce((sum, d) => sum + d.count * (d.itemId === 'rice_cake' ? 12 : 10), 0);
        assert.equals(50, result.economy.treasury.gold);
        assert.equals(expectedGrain, result.food);
        assert.equals(expectedGrain, result.grainGained);
        assert.equals(unitsOf(before) - removedUnits, unitsOf(result.listings));
        assert.equals(5, removedUnits);
        assert.equals(true, result.listings.some((l) => l.id === 'L-sword'));
        assert.equals(true, result.listings.some((l) => l.id === 'L-sold'));
    });

    suite.test('觸發判定：第一年不觸發；過年後需已武裝、糧草低於預估消耗、且較上季下降', () => {
        const armed = { armed: true, lastFood: 5 };
        const base = { seasonsPerYear: 4, food: 2, estimatedConsumption: 3, state: armed };
        assert.equals(false, shouldDelistForGrain({ ...base, seasonsElapsed: 4 }));
        assert.equals(true, shouldDelistForGrain({ ...base, seasonsElapsed: 5 }));
        assert.equals(false, shouldDelistForGrain({ ...base, seasonsElapsed: 5, food: 3 }));
        assert.equals(false, shouldDelistForGrain({ ...base, seasonsElapsed: 5, state: { armed: true, lastFood: 2 } }));
        assert.equals(false, shouldDelistForGrain({ ...base, seasonsElapsed: 5, state: { armed: false, lastFood: 5 } }));
        assert.equals(false, shouldDelistForGrain({ ...base, seasonsElapsed: 5, state: { armed: true, lastFood: null } }));
    });

    suite.test('武裝狀態：觸發後解除；糧草回升 > 0 才重新武裝；新局為武裝且無紀錄', () => {
        assert.equals(false, nextGrainDelistState({ armed: true, lastFood: 5 }, 0, true).armed);
        assert.equals(false, nextGrainDelistState({ armed: false, lastFood: 0 }, 0, false).armed);
        assert.equals(true, nextGrainDelistState({ armed: false, lastFood: 0 }, 4, false).armed);
        assert.equals(0, nextGrainDelistState({ armed: true, lastFood: null }, 0, false).lastFood as number);
        assert.equals(true, createGrainDelistState().armed);
        assert.equals(null, createGrainDelistState().lastFood);
        assert.equals(true, normalizeGrainDelistState(undefined).armed);
        assert.equals(null, normalizeGrainDelistState({ armed: false }).lastFood);
        assert.equals(false, normalizeGrainDelistState({ armed: false, lastFood: 3 }).armed);
    });

    suite.test('季報行：無下架不顯示；有下架顯示一行並帶筆數', () => {
        const t = (key: string, ...args: string[]) => key + '|' + args.join(',');
        assert.equals(0, seasonEndGrainDelistLines(0, t).length);
        const lines = seasonEndGrainDelistLines(2, t);
        assert.equals(1, lines.length);
        assert.equals('ui.listing.grainDelist|2', lines[0]);
    });

    return suite;
}
