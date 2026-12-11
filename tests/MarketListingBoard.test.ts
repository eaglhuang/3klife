/**
 * MarketListingBoard 測試（生活經濟落差表第 8 項，PROG-2-10854）
 *
 * 驗證：只列未成交、排序（季新到舊、id）、白話文案、商人與查無名稱的顯示、上限與隱藏筆數、
 * 參數檢查、不修改輸入。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/MarketListingBoard.test.ts
 * 不註冊進 tests/run-cli.ts（由 X-02 統一處理）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildMarketListingBoard,
    formatBubbleText,
    ListingBoardLabels,
    MarketListingBoardParams,
    parseMarketListingBoardParams,
} from '../assets/scripts/core/economy/MarketListingBoard';
import rawBoardParams from '../assets/resources/data/market-listing-board.provisional.json';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const params: MarketListingBoardParams = parseMarketListingBoardParams(rawBoardParams);

const LABELS: ListingBoardLabels = {
    generalName: (id) => (id === 'g1' ? '甲' : undefined),
    itemName: (id) => (id === 'good_craft' ? '工藝品' : undefined),
};

function listing(partial: Partial<MarketListing> & { id: string }): MarketListing {
    return {
        sellerId: 'g1',
        itemId: 'good_craft',
        count: 3,
        unitPriceGold: 20,
        buyerId: null,
        createdSeason: 4,
        settledAt: null,
        ...partial,
    };
}

export function createMarketListingBoardSuite(): TestSuite {
    const suite = new TestSuite('MarketListingBoard (生活經濟 第8項 掛單只讀面板 PROG-2-10854)');

    suite.test('參數：暫定檔可解析；缺欄位、上限錯誤或模板缺佔位符會丟錯', () => {
        assert.equals(20, params.maxRows);
        assert.throws(() => parseMarketListingBoardParams({ ...rawBoardParams, schema: 'x' }));
        assert.throws(() => parseMarketListingBoardParams({ ...rawBoardParams, maxRows: 0 }));
        assert.throws(() => parseMarketListingBoardParams({ ...rawBoardParams, npcSellerLabel: '' }));
        assert.throws(() => parseMarketListingBoardParams({ ...rawBoardParams, bubbleTemplate: '{seller}掛出' }));
    });

    suite.test('文案：模板佔位符逐一替換', () => {
        assert.equals('甲掛出 3 份工藝品，每份 20 金', formatBubbleText(params.bubbleTemplate, { seller: '甲', count: 3, item: '工藝品', price: 20 }));
    });

    suite.test('只列未成交掛單，已成交者不列入', () => {
        const view = buildMarketListingBoard(
            [listing({ id: 'a' }), listing({ id: 'b', settledAt: 5, buyerId: 'g2' })],
            LABELS,
            params,
        );
        assert.equals(1, view.rows.length);
        assert.equals('a', view.rows[0].listingId);
        assert.equals(1, view.openCount);
        assert.equals(0, view.hiddenCount);
    });

    suite.test('排序：上架季數新到舊，同季依 id 排序', () => {
        const view = buildMarketListingBoard(
            [listing({ id: 'z', createdSeason: 3 }), listing({ id: 'b', createdSeason: 5 }), listing({ id: 'a', createdSeason: 5 })],
            LABELS,
            params,
        );
        assert.equals('a', view.rows[0].listingId);
        assert.equals('b', view.rows[1].listingId);
        assert.equals('z', view.rows[2].listingId);
    });

    suite.test('名稱：武將查得到顯示名、商人顯示商人名、查無武將顯示通用稱呼、查無成品顯示不明成品', () => {
        const view = buildMarketListingBoard(
            [
                listing({ id: 'a', sellerId: 'g1' }),
                listing({ id: 'b', sellerId: 'npc:city_a:good_smithing', createdSeason: 4 }),
                listing({ id: 'c', sellerId: 'g9', itemId: 'mystery', createdSeason: 4 }),
            ],
            LABELS,
            params,
        );
        const byId = new Map(view.rows.map((r) => [r.listingId, r] as const));
        assert.equals('甲', byId.get('a')!.sellerLabel);
        assert.equals(params.npcSellerLabel, byId.get('b')!.sellerLabel);
        assert.equals(params.unknownGeneralLabel, byId.get('c')!.sellerLabel);
        assert.equals(params.unknownItemLabel, byId.get('c')!.itemLabel);
        assert.isFalse(byId.get('c')!.bubbleText.includes('g9'));
    });

    suite.test('金額：總價＝數量×單價，氣泡文案含數量與單價', () => {
        const [row] = buildMarketListingBoard([listing({ id: 'a', count: 4, unitPriceGold: 25 })], LABELS, params).rows;
        assert.equals(100, row.totalGold);
        assert.contains(row.bubbleText, '4 份');
        assert.contains(row.bubbleText, '每份 25 金');
    });

    suite.test('上限：超過 maxRows 的筆數計入 hiddenCount，不丟資料', () => {
        const small = { ...params, maxRows: 2 };
        const many = [1, 2, 3, 4, 5].map((n) => listing({ id: `L${n}`, createdSeason: n }));
        const view = buildMarketListingBoard(many, LABELS, small);
        assert.equals(2, view.rows.length);
        assert.equals(5, view.openCount);
        assert.equals(3, view.hiddenCount);
        assert.equals('L5', view.rows[0].listingId);
    });

    suite.test('不修改輸入掛單表', () => {
        const input = [listing({ id: 'b', createdSeason: 1 }), listing({ id: 'a', createdSeason: 9 })];
        const before = JSON.stringify(input);
        buildMarketListingBoard(input, LABELS, params);
        assert.equals(before, JSON.stringify(input));
    });

    return suite;
}

if (require.main === module) {
    createMarketListingBoardSuite()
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
