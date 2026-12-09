/**
 * GeneralAutoListing 測試（生活經濟落差表第 5 項，PROG-2-10854）
 *
 * 驗證：門檻以下不掛、門檻本身會掛、食物仍走換糧不上架、掛單欄位正確、同季重複 id 略過、
 * 被剔除的掛單不再被採買、同種子同結果、輸入不被修改。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/GeneralAutoListing.test.ts
 * 不註冊進 tests/run-cli.ts（由 X-02 統一處理）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    autoListingId,
    parseAutoListingParams,
    planSeasonEndAutoListing,
    seasonEndListingLines,
    AutoListingParams,
} from '../assets/scripts/core/economy/GeneralAutoListing';
import {
    TradeContext,
    TradeDecisionParams,
    TradeGeneral,
    TradeGoodRef,
    TradeProduct,
    createSeededRng,
    parseTradeDecisionParams,
} from '../assets/scripts/core/economy/GeneralTradeDecision';
import rawTradeParams from '../assets/resources/data/general-trade-decision.provisional.json';
import rawAutoParams from '../assets/resources/data/general-auto-listing.provisional.json';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const tradeParams: TradeDecisionParams = parseTradeDecisionParams(rawTradeParams);
const autoParams: AutoListingParams = parseAutoListingParams(rawAutoParams);

const GOODS: TradeGoodRef[] = [
    { itemId: 'good_smithing', category: 'arms', basePrice: 100 },
    { itemId: 'good_farming', category: 'food', basePrice: 50 },
];
const CITY_A = { cityId: 'city_a', specialties: ['good_smithing'], priceOffset: { arms: 0.9 } };

function craft(productId: string, count: number): TradeProduct {
    return { productId, itemId: 'good_craft', kind: 'other', category: 'craft', count, unitPriceGold: 80 };
}
function food(productId: string, itemId: string, count = 5): TradeProduct {
    return { productId, itemId, kind: 'food', category: 'food', count, unitPriceGold: 30 };
}
function ctx(partial: Partial<TradeContext> = {}): TradeContext {
    return { season: 4, treasuryGrain: 10000, overrides: {}, listings: [], city: CITY_A, goods: GOODS, ...partial };
}
function general(id: string, personality: TradeGeneral['personality'], personalGold: number, products: TradeProduct[]): TradeGeneral {
    return { generalId: id, personality, personalGold, products };
}
/** 永遠回傳 0：所有機率判定皆通過。 */
const alwaysRoll = () => 0;

function makeListing(id: string, season: number): MarketListing {
    return { id, sellerId: 'x', itemId: 'good_craft', count: 1, unitPriceGold: 10, buyerId: null, createdSeason: season, settledAt: null };
}

export function createGeneralAutoListingSuite(): TestSuite {
    const suite = new TestSuite('GeneralAutoListing (生活經濟 第5項 武將季末自動掛單 PROG-2-10854)');

    suite.test('參數：暫定檔可解析；schema 或 minCount 錯誤會丟錯', () => {
        assert.equals(2, autoParams.minCount);
        assert.isTrue(autoParams.provisional);
        assert.throws(() => parseAutoListingParams({ ...rawAutoParams, schema: 'x' }));
        assert.throws(() => parseAutoListingParams({ ...rawAutoParams, minCount: 0 }));
        assert.throws(() => parseAutoListingParams({ ...rawAutoParams, minCount: 1.5 }));
    });

    suite.test('門檻：庫存低於 minCount 不掛，等於門檻會掛', () => {
        const g = [general('g1', 'Brave', 0, [craft('c1', 1), craft('c2', 2)])];
        const result = planSeasonEndAutoListing(g, ctx(), tradeParams, autoParams, alwaysRoll);
        assert.equals(1, result.listings.length);
        assert.equals('c2', result.listings[0].id.split(':')[1]);
        assert.isTrue(result.skipped.some((s) => s.productId === 'c1' && s.reason === 'below-min-count'));
    });

    suite.test('掛單欄位：id 含季數、賣方為武將、未成交欄位為 null、價量照規劃', () => {
        const g = [general('g1', 'Brave', 0, [craft('c1', 3)])];
        const [listing] = planSeasonEndAutoListing(g, ctx({ season: 7 }), tradeParams, autoParams, alwaysRoll).listings;
        assert.equals(autoListingId('g1', 'c1', 7), listing.id);
        assert.equals('g1', listing.sellerId);
        assert.equals('good_craft', listing.itemId);
        assert.equals(3, listing.count);
        assert.equals(80, listing.unitPriceGold);
        assert.equals(7, listing.createdSeason);
        assert.isTrue(listing.buyerId === null);
        assert.isTrue(listing.settledAt === null);
    });

    suite.test('食物：預設換糧者不掛單，仍保留在規劃意圖中', () => {
        const g = [general('g1', 'Brave', 0, [food('f1', 'cooking_brew', 5), food('f2', 'other_food', 5)])];
        const result = planSeasonEndAutoListing(g, ctx(), tradeParams, autoParams, alwaysRoll);
        assert.equals(1, result.listings.length);
        assert.equals('f2', result.listings[0].id.split(':')[1]);
        assert.isTrue(result.plan.intents.some((i) => i.kind === 'grain' && i.productId === 'f1'));
    });

    suite.test('同季重複：與既有掛單 id 相同者略過並記錄 duplicate-id', () => {
        const g = [general('g1', 'Brave', 0, [craft('c1', 3)])];
        const existing = [makeListing(autoListingId('g1', 'c1', 4), 4)];
        const result = planSeasonEndAutoListing(g, ctx({ listings: existing }), tradeParams, autoParams, alwaysRoll);
        assert.equals(0, result.listings.length);
        assert.isTrue(result.skipped.some((s) => s.reason === 'duplicate-id'));
    });

    suite.test('剔除的掛單不會被採買，且不遞補（買家本輪不買）', () => {
        const g = [
            general('g1', 'Brave', 0, [craft('c1', 1)]),
            general('g2', 'Brave', 5000, []),
        ];
        const result = planSeasonEndAutoListing(g, ctx(), tradeParams, autoParams, alwaysRoll);
        // planTrades 會先挑中 g1:c1（排序最前），該掛單被門檻剔除後，採買意圖一併略過。
        assert.equals(0, result.plan.intents.filter((i) => i.kind === 'buy').length);
        assert.equals(0, result.listings.length);
    });

    suite.test('數量：多品項時掛單筆數等於通過門檻的 list 意圖數', () => {
        const g = [general('g1', 'Brave', 0, [craft('c1', 1), craft('c2', 2), craft('c3', 3)])];
        const result = planSeasonEndAutoListing(g, ctx(), tradeParams, autoParams, alwaysRoll);
        const listIntents = result.plan.intents.filter((i) => i.kind === 'list').length;
        assert.equals(2, result.listings.length);
        assert.equals(listIntents, result.listings.length);
    });

    suite.test('同種子同結果，且不修改輸入', () => {
        const g = [
            general('g1', 'Playful', 300, [craft('c1', 4), food('f1', 'other_food', 6)]),
            general('g2', 'Wise', 900, [craft('c2', 2)]),
        ];
        const c = ctx({ listings: [makeListing('old:1', 2)] });
        const before = JSON.stringify({ g, c });
        const run = (seed: string) =>
            JSON.stringify(planSeasonEndAutoListing(g, c, tradeParams, autoParams, createSeededRng(seed)).listings);
        assert.equals(run('season4|auto'), run('season4|auto'));
        assert.equals(before, JSON.stringify({ g, c }));
    });

    suite.test('季報一行：0 筆不產生，有筆數時只產生一行並帶入筆數', () => {
        const keys: string[] = [];
        const t = (key: string, ...args: string[]) => { keys.push(`${key}|${args.join(',')}`); return key; };
        assert.equals(0, seasonEndListingLines(0, t).length);
        const lines = seasonEndListingLines(3, t);
        assert.equals(1, lines.length);
        assert.equals('ui.listing.season.added|3', keys[0]);
    });

    return suite;
}

if (require.main === module) {
    createGeneralAutoListingSuite()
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
