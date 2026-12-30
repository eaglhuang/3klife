/**
 * GeneralTradeDecision 測試（包23 M2，PROG-2-10628）
 *
 * 驗證：食物處置優先序（覆寫 > 缺糧 > 預設）、非食物依個性機率、NPC 補位隨人數遞減至 0、
 * 商人供應不看技能且依城市注入、採買不買自己的掛單與不超過個人錢包、同種子同結果。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/GeneralTradeDecision.test.ts
 * 不註冊進 tests/run-cli.ts（由 X-02 統一處理）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    TradeContext,
    TradeDecisionParams,
    TradeGeneral,
    TradeGoodRef,
    TradeProduct,
    buildNpcListings,
    createSeededRng,
    decideFixedAction,
    isGrainShortage,
    merchantUnitPrice,
    npcSupplementCount,
    parseTradeDecisionParams,
    planTrades,
} from '../assets/scripts/core/economy/GeneralTradeDecision';
import rawParams from '../assets/resources/data/general-trade-decision.provisional.json';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const params: TradeDecisionParams = parseTradeDecisionParams(rawParams);

const GOODS: TradeGoodRef[] = [
    { itemId: 'good_smithing', category: 'arms', basePrice: 100 },
    { itemId: 'good_farming', category: 'food', basePrice: 50 },
];
const CITY_A = { cityId: 'city_a', specialties: ['good_smithing'], priceOffset: { arms: 0.9, food: 1.05 } };
const CITY_B = { cityId: 'city_b', specialties: ['good_farming'], priceOffset: { arms: 1.2, food: 0.9 } };

function food(productId: string, itemId: string, count = 5): TradeProduct {
    return { productId, itemId, kind: 'food', category: 'food', count, unitPriceGold: 30 };
}
function craft(productId: string, count = 2): TradeProduct {
    return { productId, itemId: 'good_craft', kind: 'other', category: 'craft', count, unitPriceGold: 80 };
}
function ctx(partial: Partial<TradeContext> = {}): TradeContext {
    return { season: 4, treasuryGrain: 10000, overrides: {}, listings: [], city: CITY_A, goods: GOODS, ...partial };
}
function general(id: string, personality: TradeGeneral['personality'], personalGold: number, products: TradeProduct[]): TradeGeneral {
    return { generalId: id, personality, personalGold, products };
}
/** 永遠回傳 0 的亂數：所有機率判定皆通過（listChance／buyChance 都 > 0）。 */
const alwaysRoll = () => 0;

export function createGeneralTradeDecisionSuite(): TestSuite {
    const suite = new TestSuite('GeneralTradeDecision (包23 武將市場買賣決策 PROG-2-10628)');

    suite.test('參數：暫定檔可解析且標 provisional；schema 或數值錯誤會丟錯', () => {
        assert.isTrue(params.provisional);
        assert.equals('general-trade-decision.v1', params.schema);
        assert.throws(() => parseTradeDecisionParams({ ...rawParams, schema: 'x' }));
        assert.throws(() => parseTradeDecisionParams({ ...rawParams, grainShortageThreshold: 'many' }));
        assert.throws(() => parseTradeDecisionParams({ ...rawParams, foodDefaultFallback: 'sell' }));
    });

    suite.test('食物處置優先序：玩家覆寫優先於缺糧與預設', () => {
        const preset = food('p1', 'cooking_brew');
        const other = food('p2', 'unknown_food');
        // 預設（cooking_brew 預設換糧；unknown 走 fallback=list）
        assert.equals('grain', decideFixedAction(preset, undefined, false, params) as string);
        assert.equals('list', decideFixedAction(other, undefined, false, params) as string);
        // 缺糧強制換糧（即使 fallback 為上架）
        assert.equals('grain', decideFixedAction(other, undefined, true, params) as string);
        // 覆寫優先：keep 壓過缺糧，sell 壓過預設換糧
        assert.equals('keep', decideFixedAction(other, 'keep', true, params) as string);
        assert.equals('list', decideFixedAction(preset, 'sell', false, params) as string);
    });

    suite.test('非食物：未覆寫時交由個性機率（回 null）；覆寫則直接決定', () => {
        assert.equals(null, decideFixedAction(craft('c1'), undefined, true, params));
        assert.equals('keep', decideFixedAction(craft('c1'), 'keep', false, params) as string);
        assert.equals('list', decideFixedAction(craft('c1'), 'sell', false, params) as string);
    });

    suite.test('缺糧判定：低於門檻即缺糧', () => {
        assert.isTrue(isGrainShortage(params.grainShortageThreshold - 1, params));
        assert.isFalse(isGrainShortage(params.grainShortageThreshold, params));
    });

    suite.test('規劃：缺糧時食物換糧；玩家覆寫保留的食物不進掛單', () => {
        const generals = [general('g1', 'Wise', 0, [food('f1', 'unknown_food'), food('f2', 'unknown_food')])];
        const plan = planTrades(generals, ctx({ treasuryGrain: 0, overrides: { f2: 'keep' } }), params, alwaysRoll);
        assert.isTrue(plan.grainShortage);
        const grains = plan.intents.filter((i) => i.kind === 'grain');
        const lists = plan.intents.filter((i) => i.kind === 'list');
        assert.equals(1, grains.length);
        assert.equals('f1', grains[0].kind === 'grain' ? grains[0].productId : '');
        assert.equals(0, lists.length);
    });

    suite.test('個性：非食物上架由 listChance 決定（rng 高於機率則保留）', () => {
        const g = [general('g1', 'Playful', 0, [craft('c1')])];
        const never = planTrades(g, ctx(), params, () => 0.999);
        const always = planTrades(g, ctx(), params, () => 0);
        assert.equals(0, never.intents.filter((i) => i.kind === 'list').length);
        assert.equals(1, always.intents.filter((i) => i.kind === 'list').length);
    });

    suite.test('NPC 補位：人數越多補位越少，達上限為 0，且單調不增', () => {
        assert.equals(params.npcSupplement.baseCount, npcSupplementCount(0, params));
        assert.equals(0, npcSupplementCount(params.npcSupplement.generalCap, params));
        let prev = Infinity;
        for (let n = 0; n <= params.npcSupplement.generalCap + 3; n++) {
            const c = npcSupplementCount(n, params);
            assert.isTrue(c <= prev, `人數 ${n} 的補位不應多於前一人數`);
            prev = c;
        }
    });

    suite.test('商人供應：不看武將技能，依城市 profile 注入的特產與價格係數', () => {
        const a = buildNpcListings(20, ctx({ city: CITY_A }), params);
        const b = buildNpcListings(20, ctx({ city: CITY_B }), params);
        assert.equals('good_smithing', a.listings[0].itemId);
        assert.equals('good_farming', b.listings[0].itemId);
        assert.equals(merchantUnitPrice(GOODS[0], CITY_A), a.listings[0].unitPriceGold);
        assert.equals(90, merchantUnitPrice(GOODS[0], CITY_A));
        assert.equals(120, merchantUnitPrice(GOODS[0], CITY_B));
        assert.equals(0, a.supplementCount);
    });

    suite.test('採買：武將不買自己上架的掛單，且不超過個人錢包', () => {
        const own: MarketListing = { id: 'mine', sellerId: 'g1', itemId: 'x', count: 1, unitPriceGold: 1, buyerId: null, createdSeason: 1, settledAt: null };
        const g = [general('g1', 'Brave', 500, [])];
        const plan = planTrades(g, ctx({ listings: [own] }), params, alwaysRoll);
        for (const i of plan.intents) {
            if (i.kind === 'buy') {
                assert.isTrue(i.listingId !== 'mine');
                assert.isTrue(i.price <= 500);
            }
        }
    });

    suite.test('採買：窮的武將買不起任何掛單（沒有 buy 意圖）', () => {
        const g = [general('poor', 'Brave', 0, [])];
        const plan = planTrades(g, ctx(), params, alwaysRoll);
        assert.equals(0, plan.intents.filter((i) => i.kind === 'buy').length);
    });

    suite.test('同種子同結果：createSeededRng 與規劃輸出可重現', () => {
        const g = [
            general('g1', 'Brave', 900, [craft('c1'), food('f1', 'unknown_food')]),
            general('g2', 'Playful', 700, [craft('c2')]),
            general('g3', 'Loyal', 400, [craft('c3', 4)]),
        ];
        const run = (seed: string) => JSON.stringify(planTrades(g, ctx(), params, createSeededRng(seed)));
        assert.equals(run('city_a|4|plan'), run('city_a|4|plan'));
        assert.isTrue(createSeededRng('s1')() !== createSeededRng('s2')());
    });

    return suite;
}

if (require.main === module) {
    createGeneralTradeDecisionSuite()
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
