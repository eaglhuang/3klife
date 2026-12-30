/**
 * EconomySaveGuard — 讀檔時生活經濟巢狀欄位修復測試（PROG-2-10949）
 *
 * 驗證：掛單數量負數／非數字、缺欄位、未知品項、重複掛單 id；庫存負數與未知品項；
 * 府庫與個人錢包負數歸零；生活技能負數經驗丟棄且不動作品帳本鍵；舊版存檔（沒有新欄位）讀回不爆；
 * 正常存檔讀回與原值相同（不改存檔格式）。另驗季末掛單扣貨拋例外時，其他筆仍會回傳寫入。
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import {
    guardEconomySlice,
    guardGeneralProductStock,
    guardLifeSkillsSave,
    guardMarketListings,
    knownProductItemIds,
} from '../assets/scripts/core/economy/EconomySaveGuard';
import { commitListingsWithStock } from '../assets/scripts/core/economy/GeneralProductStock';
import { buildLifeGoodsIndex, productItemIdOf, validateProductStockConfig } from '../assets/scripts/core/economy/LifeProductStock';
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
const SMITH = productItemIdOf('good_smithing', CFG);
const BREW = productItemIdOf('good_cooking_brew', CFG);
const KNOWN = knownProductItemIds(GOODS, CFG);

function listing(id: string, sellerId: string, itemId: string, count: number): MarketListing {
    return { id, sellerId, itemId, count, unitPriceGold: 30, buyerId: null, createdSeason: 3, settledAt: null };
}

/** 收集警告文字，測試不吵 console。 */
function collector(): { warn: (m: string) => void; lines: string[] } {
    const lines: string[] = [];
    return { warn: (m: string) => { lines.push(m); }, lines };
}

export function createEconomySaveGuardSuite(): TestSuite {
    const suite = new TestSuite('EconomySaveGuard (讀檔巢狀欄位修復 PROG-2-10949)');

    suite.test('正常掛單讀回與原值相同（存檔格式不變）', () => {
        const normal = [{ ...listing('liu_bei:good_smithing:s3', 'liu_bei', SMITH, 2), buyerId: 'npc_buyer', settledAt: 4 }];
        const out = guardMarketListings(normal, { knownItemIds: KNOWN });
        assert.equals(JSON.stringify(normal), JSON.stringify(out));
    });

    suite.test('掛單數量負數或 0 整筆丟棄；小數無條件捨去', () => {
        const c = collector();
        const out = guardMarketListings([
            listing('a', 'liu_bei', SMITH, -4),
            listing('b', 'liu_bei', SMITH, 0),
            listing('c', 'liu_bei', SMITH, 2.7),
        ], { knownItemIds: KNOWN, warn: c.warn });
        assert.equals(JSON.stringify(['c']), JSON.stringify(out.map((l) => l.id)));
        assert.equals(2, c.lines.length);
        assert.equals(2, out[0].count);
    });

    suite.test('掛單缺欄位補預設；非數字金額與季數歸零／預設', () => {
        const out = guardMarketListings([
            { id: 'x', sellerId: 'liu_bei', itemId: SMITH, count: 1 },
            { id: 'y', sellerId: 'guan_yu', itemId: SMITH, count: 2, unitPriceGold: 'abc', createdSeason: NaN, settledAt: undefined },
        ], { knownItemIds: KNOWN, warn: collector().warn });
        assert.equals(2, out.length);
        assert.equals(0, out[0].unitPriceGold);
        assert.equals(null, out[0].buyerId);
        assert.equals(0, out[0].createdSeason);
        assert.equals(null, out[0].settledAt);
        assert.equals(0, out[1].unitPriceGold);
    });

    suite.test('掛單 id 重複只保留第一筆並警告', () => {
        const c = collector();
        const out = guardMarketListings([
            listing('dup', 'liu_bei', SMITH, 2),
            listing('dup', 'guan_yu', SMITH, 9),
        ], { knownItemIds: KNOWN, warn: c.warn });
        assert.equals(1, out.length);
        assert.equals('liu_bei', out[0].sellerId);
        assert.equals(1, c.lines.length);
    });

    suite.test('掛單未知品項丟棄並警告；非物件與缺 id 的項目丟棄', () => {
        const c = collector();
        const out = guardMarketListings([
            listing('ghost', 'liu_bei', 'ITEM_GOOD_NOT_EXIST', 2),
            null,
            { sellerId: 'liu_bei', itemId: SMITH, count: 1 },
            listing('ok', 'liu_bei', BREW, 1),
        ], { knownItemIds: KNOWN, warn: c.warn });
        assert.equals(JSON.stringify(['ok']), JSON.stringify(out.map((l) => l.id)));
        assert.isTrue(c.lines.length >= 3);
    });

    suite.test('舊版存檔沒有掛單欄位時回傳空表；非陣列也回空表', () => {
        assert.equals(0, guardMarketListings(undefined).length);
        assert.equals(0, guardMarketListings({ not: 'array' }).length);
    });

    suite.test('成品庫存：負數、0、非數字丟棄；未知品項丟棄；正常值保留', () => {
        const c = collector();
        const out = guardGeneralProductStock({
            liu_bei: { [SMITH]: 3, [BREW]: -2 },
            guan_yu: { [SMITH]: 'many' },
            zhang_fei: { ITEM_GOOD_FAKE: 5 },
            cao_cao: 'bad',
        }, { knownItemIds: KNOWN, warn: c.warn });
        assert.equals(JSON.stringify({ liu_bei: { [SMITH]: 3 } }), JSON.stringify(out));
        assert.isTrue(c.lines.length >= 3);
    });

    suite.test('舊版存檔沒有庫存欄位時回傳空物件', () => {
        assert.equals(JSON.stringify({}), JSON.stringify(guardGeneralProductStock(undefined)));
    });

    suite.test('府庫與個人錢包：缺欄補預設；負數歸零；非數字的錢包項目丟棄', () => {
        const c = collector();
        const out = guardEconomySlice({
            treasury: { gold: -50, grain: 120 },
            personalGold: { liu_bei: 30, guan_yu: -8, zhang_fei: 'x' },
        }, { warn: c.warn });
        assert.equals(0, out.treasury.gold);
        assert.equals(120, out.treasury.grain);
        assert.equals(JSON.stringify({ liu_bei: 30, guan_yu: 0 }), JSON.stringify(out.personalGold));
        assert.isTrue(c.lines.length >= 2);
    });

    suite.test('舊版存檔沒有 economy 欄位時回傳起始預設（府庫 0、無錢包）', () => {
        const out = guardEconomySlice(undefined);
        assert.equals(0, out.treasury.gold);
        assert.equals(0, out.treasury.grain);
        assert.equals(0, Object.keys(out.personalGold).length);
    });

    suite.test('生活技能：負數或非數字經驗丟棄；作品帳本與練習次數鍵原樣保留', () => {
        const c = collector();
        const works = { recipes: ['r1'] };
        const quota = { cooking: 2 };
        const out = guardLifeSkillsSave({
            liu_bei: { smithing: 12, cooking: -3, brewing: 'x' },
            lifeWorks: works,
            __practiceQuota: quota,
        }, { warn: c.warn }) as Record<string, unknown>;
        assert.equals(JSON.stringify({ smithing: 12 }), JSON.stringify(out.liu_bei));
        assert.equals(JSON.stringify(works), JSON.stringify(out.lifeWorks));
        assert.equals(JSON.stringify(quota), JSON.stringify(out.__practiceQuota));
        assert.isTrue(c.lines.length >= 2);
    });

    suite.test('舊版存檔沒有生活技能欄位時回傳 undefined，不爆', () => {
        assert.equals(undefined, guardLifeSkillsSave(undefined));
    });

    suite.test('髒資料組合（整包亂值）全部走完不拋例外', () => {
        const c = collector();
        const junk = { id: 1, count: 'x' };
        assert.doesNotThrow(() => {
            guardMarketListings([junk, junk, 7, null], { warn: c.warn });
            guardGeneralProductStock([null, 3, { a: null }], { warn: c.warn });
            guardEconomySlice({ treasury: null, personalGold: [] }, { warn: c.warn });
            guardLifeSkillsSave({ x: null, y: [1] }, { warn: c.warn });
        });
    });

    suite.test('季末掛單扣貨拋例外：前後筆照常成立，不因單筆例外整批遺失', async () => {
        const stock: Record<string, Record<string, number>> = { liu_bei: { [SMITH]: 9 }, guan_yu: { [SMITH]: 9 }, zhang_fei: { [SMITH]: 9 } };
        const deduct = async (l: MarketListing): Promise<boolean> => {
            if (l.sellerId === 'guan_yu') throw new Error('network down');
            stock[l.sellerId][l.itemId] -= l.count;
            return true;
        };
        const plan = [
            listing('liu_bei:good_smithing:s3', 'liu_bei', SMITH, 2),
            listing('guan_yu:good_smithing:s3', 'guan_yu', SMITH, 2),
            listing('zhang_fei:good_smithing:s3', 'zhang_fei', SMITH, 2),
        ];
        const result = await commitListingsWithStock(plan, new Set(), deduct);
        assert.equals(JSON.stringify(['liu_bei:good_smithing:s3', 'zhang_fei:good_smithing:s3']), JSON.stringify(result.accepted.map((l) => l.id)));
        assert.equals(JSON.stringify([{ listingId: 'guan_yu:good_smithing:s3', reason: 'deduct-error' }]), JSON.stringify(result.skipped));
        assert.equals(7, stock.liu_bei[SMITH]);
        assert.equals(7, stock.zhang_fei[SMITH]);
    });

    return suite;
}
