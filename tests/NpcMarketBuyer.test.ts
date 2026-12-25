import rawCollector from '../assets/resources/data/npc-market-buyer.provisional.json';
import { COLLECTOR_BUYER_ID, planCollectorPurchase } from '../assets/scripts/core/economy/NpcMarketBuyer';
/**
 * NpcMarketBuyer 測試（生活經濟循環，PROG-2-10914）
 *
 * 驗證：買得到、庫存為零不買、單價低者先買、同價先掛先賣、件數上限、金額上限、
 * 筆數上限、自買與已成交略過、物價係數超過行情上限不買、季報行、參數檢查、輸入不被修改。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/NpcMarketBuyer.test.ts
 * 不註冊進 tests/run-cli.ts（由 X-02 統一處理）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    parseNpcMarketBuyParams,
    planNpcMarketPurchases,
    seasonEndNpcBuyLines,
    NpcMarketBuyParams,
} from '../assets/scripts/core/economy/NpcMarketBuyer';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import rawParams from '../assets/resources/data/npc-market-buyer.provisional.json';

const BUYER = 'npc:market-buyer';

function base(overrides: Partial<NpcMarketBuyParams> = {}): NpcMarketBuyParams {
    return { ...parseNpcMarketBuyParams(rawParams), ...overrides };
}
function listing(id: string, count: number, unitPriceGold: number, extra: Partial<MarketListing> = {}): MarketListing {
    return {
        id,
        sellerId: 'general_a',
        itemId: 'ITEM_X',
        count,
        unitPriceGold,
        buyerId: null,
        createdSeason: 1,
        settledAt: null,
        ...extra,
    };
}
const ample = { citizenCount: 100, priceFactor: 1 };

export function createNpcMarketBuyerSuite(): TestSuite {
    const suite = new TestSuite('NpcMarketBuyer (生活經濟循環 NPC 買家採購 PROG-2-10914)');

    suite.test('參數：暫定檔可解析；schema、buyerId 或欄位型別錯誤會丟錯', () => {
        const parsed = parseNpcMarketBuyParams(rawParams);
        assert.isTrue(parsed.provisional);
        assert.equals(BUYER, parsed.buyerId);
        assert.throws(() => parseNpcMarketBuyParams({ ...rawParams, schema: 'x' }));
        assert.throws(() => parseNpcMarketBuyParams({ ...rawParams, buyerId: '' }));
        assert.throws(() => parseNpcMarketBuyParams({ ...rawParams, maxUnitsPerSeason: 1.5 }));
        assert.throws(() => parseNpcMarketBuyParams({ ...rawParams, priceFactor: 0 }));
    });

    suite.test('買得到：有掛單且在行情內，NPC 會買，成交額等於件數乘單價', () => {
        const plan = planNpcMarketPurchases([listing('a', 2, 20)], base(), ample);
        assert.equals(1, plan.purchases.length);
        assert.equals('a', plan.purchases[0].listingId);
        assert.equals(40, plan.spentGold);
        assert.equals(2, plan.units);
    });

    suite.test('NPC 商人掛單（賣家 npc: 開頭）不被 NPC 買家買走，武將掛單照買', () => {
        const plan = planNpcMarketPurchases([listing('m', 2, 10, { sellerId: 'npc:mkt_smithy' }), listing('g', 1, 20)], base(), ample);
        assert.equals(1, plan.purchases.length);
        assert.equals('g', plan.purchases[0].listingId);
    });

    suite.test('庫存為零不買：數量 0 或已成交的掛單都不列入採購', () => {
        const plan = planNpcMarketPurchases(
            [listing('zero', 0, 5), listing('done', 2, 5, { settledAt: 3, buyerId: 'p' })],
            base(),
            ample,
        );
        assert.equals(0, plan.purchases.length);
        assert.equals(0, plan.spentGold);
    });

    suite.test('價格排序：單價低者先買；同價依上架季早者先、再依 id', () => {
        const plan = planNpcMarketPurchases(
            [
                listing('expensive', 1, 30),
                listing('cheap', 1, 10),
                listing('same-late', 1, 20, { createdSeason: 5 }),
                listing('same-early', 1, 20, { createdSeason: 2 }),
            ],
            base({ maxPurchasesPerSeason: 10, budgetPerSeasonGold: 9999, maxUnitsPerSeason: 99 }),
            ample,
        );
        assert.equals(['cheap', 'same-early', 'same-late', 'expensive'].join(','), plan.purchases.map((p) => p.listingId).join(','));
    });

    suite.test('件數上限：整筆超過件數上限就跳過，不拆件', () => {
        const plan = planNpcMarketPurchases(
            [listing('big', 5, 10), listing('small', 2, 11)],
            base({ maxUnitsPerSeason: 3, baseUnitsPerSeason: 3, unitsPerCitizen: 0 }),
            ample,
        );
        assert.equals(3, plan.unitCap);
        assert.equals(1, plan.purchases.length);
        assert.equals('small', plan.purchases[0].listingId);
        assert.equals(2, plan.units);
    });

    suite.test('件數上限隨市民數增加，但不超過 maxUnitsPerSeason', () => {
        const p = base({ baseUnitsPerSeason: 2, unitsPerCitizen: 1, maxUnitsPerSeason: 6 });
        assert.equals(4, planNpcMarketPurchases([], p, { citizenCount: 2, priceFactor: 1 }).unitCap);
        assert.equals(6, planNpcMarketPurchases([], p, { citizenCount: 50, priceFactor: 1 }).unitCap);
    });

    suite.test('金額上限：預算不夠的掛單略過，後面較便宜的仍可買', () => {
        const plan = planNpcMarketPurchases(
            [listing('pricey', 1, 25), listing('fits', 1, 30), listing('cheap', 1, 10)],
            base({ budgetPerSeasonGold: 40, maxUnitPriceGold: 100, maxPurchasesPerSeason: 10, maxUnitsPerSeason: 99 }),
            ample,
        );
        assert.equals('cheap,pricey', plan.purchases.map((p) => p.listingId).join(','));
        assert.equals(35, plan.spentGold);
    });

    suite.test('筆數上限：最多買 maxPurchasesPerSeason 筆', () => {
        const many = [listing('a', 1, 1), listing('b', 1, 2), listing('c', 1, 3)];
        const plan = planNpcMarketPurchases(many, base({ maxPurchasesPerSeason: 2, maxUnitsPerSeason: 99, budgetPerSeasonGold: 999 }), ample);
        assert.equals(2, plan.purchases.length);
    });

    suite.test('自買與物價係數：賣方為 NPC 買方本身不買；單價乘係數超過行情上限不買', () => {
        const plan = planNpcMarketPurchases(
            [listing('self', 1, 5, { sellerId: BUYER }), listing('dear', 1, 30), listing('ok', 1, 30)],
            base({ maxUnitPriceGold: 40 }),
            { citizenCount: 100, priceFactor: 1.5 },
        );
        assert.equals(0, plan.purchases.length);
        const relaxed = planNpcMarketPurchases([listing('ok', 1, 30)], base({ maxUnitPriceGold: 40 }), { citizenCount: 100, priceFactor: 1 });
        assert.equals(1, relaxed.purchases.length);
    });

    suite.test('季報行：0 筆不產生；有成交時帶入筆數與金額', () => {
        const t = (key: string, ...args: string[]) => `${key}|${args.join(',')}`;
        assert.equals(0, seasonEndNpcBuyLines(0, 0, t).length);
        assert.equals('ui.listing.npcBuy|3,120', seasonEndNpcBuyLines(3, 120, t)[0]);
    });

    suite.test('輸入不被修改：掛單表與參數維持原樣', () => {
        const input = [listing('b', 1, 20), listing('a', 1, 10)];
        const snapshot = JSON.stringify(input);
        planNpcMarketPurchases(input, base(), ample);
        assert.equals(snapshot, JSON.stringify(input));
    });

    suite.test('收藏家：高價成品每季只買 1 件、不超過基準價、整批拆出 1 件，掛單表記買家後不重買', () => {
        const params = parseNpcMarketBuyParams(rawCollector);
        const base = (id: string) => ({ ITEM_A: 150, ITEM_B: 40 } as Record<string, number>)[id];
        const lot = (id: string, itemId: string, unitPriceGold: number, count = 1) => ({
            id, sellerId: 'player', itemId, count, unitPriceGold, buyerId: null, createdSeason: 1, settledAt: null,
        });
        const plan = (l: any[], left = 9) => planCollectorPurchase(l, params, { season: 2, playerUnitsLeft: left, basePriceOf: base });
        assert.equals(null, plan([lot('p:1', 'ITEM_A', 151), lot('p:2', 'ITEM_B', 40), lot('p:3', 'ITEM_A', 40)]));
        assert.equals(null, plan([lot('p:1', 'ITEM_A', 150)], 0));
        const got = plan([lot('p:1', 'ITEM_A', 150, 3)])!;
        assert.equals(1, got.purchase.count);
        assert.equals(150, got.purchase.priceGold);
        assert.equals(3, got.listings.reduce((n, l) => n + l.count, 0));
        const after = got.listings.map((l) => (l.id === got.purchase.listingId ? { ...l, buyerId: COLLECTOR_BUYER_ID, settledAt: 2 } : l));
        assert.equals(null, plan(JSON.parse(JSON.stringify(after))));
        const npc = planNpcMarketPurchases([lot('g:1', 'ITEM_B', 10, 9)], params, { citizenCount: 6, priceFactor: 1, reservedUnits: 1 });
        assert.equals(0, npc.units);
    });

    return suite;
}

if (require.main === module) {
    createNpcMarketBuyerSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                const mark = r.passed ? 'PASS' : 'FAIL';
                console.log(`[${mark}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
