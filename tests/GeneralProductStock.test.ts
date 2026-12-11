/**
 * GeneralProductStock — 武將成品庫存與季末掛單扣貨測試（PROG-2-10901）
 *
 * 驗證：有庫存的武將會產生規劃用 products；掛單成立時從該武將庫存扣貨（扣後庫存減少）；
 * 庫存不足不掛（扣貨回 false 時該筆跳過、不影響其他筆）；同 id 不重複（已在掛單表或同批重複）。
 * 存檔讀回只保留正整數數量。由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { createListing } from '../assets/scripts/core/economy/MarketListingModel';
import {
    buildTradeGeneralsFromStock,
    commitListingsWithStock,
    normalizeGeneralProductStock,
    type GeneralProductStock,
} from '../assets/scripts/core/economy/GeneralProductStock';
import {
    buildLifeGoodsIndex,
    productItemIdOf,
    validateProductStockConfig,
} from '../assets/scripts/core/economy/LifeProductStock';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const CFG = validateProductStockConfig({
    itemIdPrefix: 'ITEM_GOOD_',
    yieldByOutcome: { success: 2, draw: 1, fail: 0 },
    foodModes: { to_grain: 'toGrain', list: 'list', keep: 'keep' },
    defaultFoodMode: 'keep',
    playerFoodModeChoices: ['to_grain', 'list', 'keep'],
});

const GOODS = buildLifeGoodsIndex({
    schema: 'market-goods.v1',
    goods: [
        { id: 'good_smithing', skillId: 'smithing', category: 'craft', basePrice: 45, grainValue: 0 },
        { id: 'good_cooking_brew', skillId: 'cooking_brew', category: 'food', basePrice: 22, grainValue: 18, defaultFoodMode: 'to_grain' },
    ],
});

const SMITH_ITEM = productItemIdOf('good_smithing', CFG);

function listingOf(id: string, sellerId: string, itemId: string, count: number): MarketListing {
    const made = createListing({ id, sellerId, itemId, count, unitPriceGold: 30, createdSeason: 3 });
    if (!made.ok) throw new Error('listing fixture failed');
    return made.listing;
}

/** 假扣貨：依武將庫存扣，不足回 false。 */
function stockDeductor(stock: GeneralProductStock): (l: MarketListing) => Promise<boolean> {
    return async (listing) => {
        const table = stock[listing.sellerId] ?? {};
        const have = table[listing.itemId] ?? 0;
        if (have < listing.count) return false;
        table[listing.itemId] = have - listing.count;
        return true;
    };
}

const LOOKUP = {
    personalityOf: (id: string) => (id === 'liu_bei' ? 'Loyal' as const : null),
    personalGoldOf: () => 50,
};

export function createGeneralProductStockSuite(): TestSuite {
    const suite = new TestSuite('GeneralProductStock (武將成品庫存季末掛單 PROG-2-10901)');

    suite.test('有庫存的武將帶出規劃用 products；無性格或無庫存者不進規劃', () => {
        const stock: GeneralProductStock = {
            liu_bei: { [SMITH_ITEM]: 3 },
            nobody: { [SMITH_ITEM]: 5 },
            cao_cao: { [SMITH_ITEM]: 4 },
        };
        const generals = buildTradeGeneralsFromStock(stock, GOODS, CFG, LOOKUP);
        assert.equals(1, generals.length);
        assert.equals('liu_bei', generals[0].generalId);
        assert.equals(50, generals[0].personalGold);
        assert.equals(1, generals[0].products.length);
        assert.equals(3, generals[0].products[0].count);
        assert.equals(SMITH_ITEM, generals[0].products[0].itemId);
        assert.equals('other', generals[0].products[0].kind);
    });

    suite.test('有庫存會掛：掛單成立且從該武將庫存扣貨，扣後庫存減少', async () => {
        const stock: GeneralProductStock = { liu_bei: { [SMITH_ITEM]: 3 } };
        const listing = listingOf('liu_bei:good_smithing:s3', 'liu_bei', SMITH_ITEM, 2);
        const result = await commitListingsWithStock([listing], new Set(), stockDeductor(stock));
        assert.equals(1, result.accepted.length);
        assert.equals(0, result.skipped.length);
        assert.equals(1, stock.liu_bei[SMITH_ITEM]);
    });

    suite.test('庫存不足不掛：扣貨失敗的那筆跳過，其他有貨的仍掛、庫存不被扣成負數', async () => {
        const stock: GeneralProductStock = { liu_bei: { [SMITH_ITEM]: 1 }, guan_yu: { [SMITH_ITEM]: 4 } };
        const short = listingOf('liu_bei:good_smithing:s3', 'liu_bei', SMITH_ITEM, 2);
        const ok = listingOf('guan_yu:good_smithing:s3', 'guan_yu', SMITH_ITEM, 2);
        const result = await commitListingsWithStock([short, ok], new Set(), stockDeductor(stock));
        assert.equals(JSON.stringify(['guan_yu:good_smithing:s3']), JSON.stringify(result.accepted.map((l) => l.id)));
        assert.equals(JSON.stringify([{ listingId: 'liu_bei:good_smithing:s3', reason: 'no-stock' }]), JSON.stringify(result.skipped));
        assert.equals(1, stock.liu_bei[SMITH_ITEM]);
        assert.equals(2, stock.guan_yu[SMITH_ITEM]);
    });

    suite.test('同 id 不重複：已在掛單表的略過且不扣貨；同批內重複 id 第二筆略過', async () => {
        const stock: GeneralProductStock = { liu_bei: { [SMITH_ITEM]: 10 } };
        const id = 'liu_bei:good_smithing:s3';
        const first = listingOf(id, 'liu_bei', SMITH_ITEM, 2);
        const dup = listingOf(id, 'liu_bei', SMITH_ITEM, 2);
        let deductCalls = 0;
        const counting = async (l: MarketListing) => { deductCalls++; return stockDeductor(stock)(l); };

        const existing = await commitListingsWithStock([first], new Set([id]), counting);
        assert.equals(0, existing.accepted.length);
        assert.equals(0, deductCalls);
        assert.equals('duplicate-id', existing.skipped[0].reason);
        assert.equals(10, stock.liu_bei[SMITH_ITEM]);

        const batch = await commitListingsWithStock([first, dup], new Set(), counting);
        assert.equals(1, batch.accepted.length);
        assert.equals(1, deductCalls);
        assert.equals('duplicate-id', batch.skipped[0].reason);
        assert.equals(8, stock.liu_bei[SMITH_ITEM]);
    });

    suite.test('存檔讀回只保留正整數數量，壞值與空表整筆丟棄', () => {
        const clean = normalizeGeneralProductStock({
            liu_bei: { [SMITH_ITEM]: 3, bad: 0, neg: -1, frac: 1.5, text: '2' },
            empty: {},
            broken: 'x',
        });
        assert.equals(JSON.stringify({ liu_bei: { [SMITH_ITEM]: 3 } }), JSON.stringify(clean));
        assert.equals(JSON.stringify({}), JSON.stringify(normalizeGeneralProductStock(undefined)));
    });

    return suite;
}
