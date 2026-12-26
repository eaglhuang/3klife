/**
 * LifeListingBoardModel 測試（生活經濟落差表第 8 項：市集掛單看板畫面文字，PROG-2-10945）
 *
 * 鎖住：當季成交摘要只計本季成交、空狀態與超量文案、列文字組裝、可見列上限不丟資料。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/LifeListingBoardModel.test.ts
 */
import { readFileSync } from 'fs';
import { assert, TestSuite } from './TestRunner';
import {
    buildListingBoardLabels, buildListingBoardScreen, buildSeasonSummaryText, formatListingRowText, pageRange, type ListingBoardTranslate,
} from '../assets/scripts/ui/life/LifeListingBoardModel';
import {
    parseMarketListingBoardParams, type ListingBoardLabels, type MarketListingBoardParams,
} from '../assets/scripts/core/economy/MarketListingBoard';
import rawBoardParams from '../assets/resources/data/market-listing-board.provisional.json';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const params: MarketListingBoardParams = parseMarketListingBoardParams(rawBoardParams);

/** 測試用譯文：鍵加上參數，方便斷言。 */
const t: ListingBoardTranslate = (key, ...args) => [key, ...args].join('|');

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

export function createLifeListingBoardModelSuite(): TestSuite {
    const suite = new TestSuite('LifeListingBoardModel (生活經濟 第8項 市集掛單看板文字 PROG-2-10945)');

    suite.test('成交摘要：只計本季成交，筆數、份數與金額正確', () => {
        const settled = [
            listing({ id: 'a', settledAt: 6, count: 2, unitPriceGold: 10 }),
            listing({ id: 'b', settledAt: 6, count: 3, unitPriceGold: 5 }),
            listing({ id: 'c', settledAt: 5, count: 9, unitPriceGold: 9 }),
        ];
        assert.equals('life.listing_board.summary_silver|2|5|70', buildSeasonSummaryText(settled, 6, t));
    });

    suite.test('成交摘要：本季無成交時回空狀態摘要', () => {
        assert.equals('life.listing_board.summary_none', buildSeasonSummaryText([], 6, t));
        assert.equals('life.listing_board.summary_none', buildSeasonSummaryText([listing({ id: 'x', settledAt: 3 })], 6, t));
    });

    suite.test('畫面：無未成交掛單時給空狀態文案，有掛單則不給', () => {
        const empty = buildListingBoardScreen({ listings: [], settled: [], season: 6 }, LABELS, params, t);
        assert.equals('life.listing_board.empty', empty.emptyText);
        assert.equals(0, empty.view.rows.length);
        const some = buildListingBoardScreen({ listings: [listing({ id: 'a' })], settled: [], season: 6 }, LABELS, params, t);
        assert.equals('', some.emptyText);
    });

    suite.test('畫面：可見列上限內不列為超量；超過的列計入更多文案且不丟資料', () => {
        const many = Array.from({ length: 8 }, (_, i) => listing({ id: `l${i}`, createdSeason: 4 }));
        const screen = buildListingBoardScreen({ listings: many, settled: [], season: 6 }, LABELS, params, t, 6);
        assert.equals(6, screen.view.rows.length);
        assert.equals(8, screen.view.openCount);
        assert.equals(2, screen.view.hiddenCount);
        assert.equals('life.listing_board.more|2', screen.moreText);
        const all = buildListingBoardScreen({ listings: many, settled: [], season: 6 }, LABELS, params, t);
        assert.equals('', all.moreText);
        assert.equals(8, all.view.rows.length);
    });

    suite.test('畫面：未知武將與成品走通用稱呼，不露出內部 id', () => {
        const screen = buildListingBoardScreen(
            { listings: [listing({ id: 'a', sellerId: 'npc:merchant', itemId: 'unknown_x' })], settled: [], season: 6 },
            LABELS,
            params,
            t,
        );
        const row = screen.view.rows[0];
        assert.equals(params.npcSellerLabel, row.sellerLabel);
        assert.equals(params.unknownItemLabel, row.itemLabel);
        assert.equals(false, row.bubbleText.includes('npc:'));
    });

    suite.test('列文字：賣家、品名、數量、單價依序組裝', () => {
        const screen = buildListingBoardScreen({ listings: [listing({ id: 'a' })], settled: [], season: 6 }, LABELS, params, t);
        assert.equals('life.listing_board.row_silver|甲|工藝品|3|40', formatListingRowText(screen.view.rows[0], t));
    });

    suite.test('名稱查詢：武將名由名冊查出，列文字顯示名字而非 id', () => {
        const labels = buildListingBoardLabels([{ id: 'gen_7', name: '甲乙' }], t);
        const screen = buildListingBoardScreen(
            { listings: [listing({ id: 'a', sellerId: 'gen_7' })], settled: [], season: 6 },
            labels,
            params,
            t,
        );
        assert.equals('甲乙', screen.view.rows[0].sellerLabel);
        assert.equals(false, formatListingRowText(screen.view.rows[0], t).includes('gen_7'));
    });

    suite.test('名稱查詢：名冊查無或缺名時退回通用稱呼；品名譯文等於鍵時視為查無', () => {
        const labels = buildListingBoardLabels([{ id: 'gen_8', name: '' }], t);
        assert.equals(undefined, labels.generalName('gen_8'));
        assert.equals(undefined, labels.generalName('gen_missing'));
        assert.equals(undefined, labels.itemName('no_such_item'));
        const zh = (key: string) => (key === 'life.shop_game.item.good_craft' ? '工藝品' : key);
        assert.equals('工藝品', buildListingBoardLabels([], zh).itemName('good_craft') ?? '');
        const screen = buildListingBoardScreen(
            { listings: [listing({ id: 'a', sellerId: 'gen_missing', itemId: 'no_such_item' })], settled: [], season: 6 },
            labels,
            params,
            t,
        );
        assert.equals(params.unknownGeneralLabel, screen.view.rows[0].sellerLabel);
        assert.equals(params.unknownItemLabel, screen.view.rows[0].itemLabel);
    });

    suite.test('品名退回：i18n 查無時用 fallbackItemName，仍查無回 undefined', () => {
        const t = (k: string): string => k;
        const labels = buildListingBoardLabels([], t, (id) => (id === 'ITEM_GOOD_SMITHING' ? '精鐵軍械' : undefined));
        assert.equals('精鐵軍械', labels.itemName('ITEM_GOOD_SMITHING'));
        assert.equals(undefined, labels.itemName('ITEM_X'));
        assert.equals(undefined, buildListingBoardLabels([], t).itemName('ITEM_GOOD_SMITHING'));
    });

    suite.test('輸入不被修改', () => {
        const input = [listing({ id: 'b' }), listing({ id: 'a' })];
        const snapshot = JSON.stringify(input);
        buildListingBoardScreen({ listings: input, settled: [], season: 6 }, LABELS, params, t, 1);
        assert.equals(snapshot, JSON.stringify(input));
    });

    suite.test('翻頁：52 筆分 11 頁，每筆都翻得到；第 6 筆在第 2 頁；末頁清空退回前一頁', () => {
        const listings = Array.from({ length: 52 }, (_, n) => listing({ id: `L${String(n).padStart(2, '0')}`, sellerId: 'player' }));
        const at = (page: number, list = listings) => buildListingBoardScreen({ listings: list, season: 4 }, LABELS, params, t, 5, 'player', page);
        const seen: string[] = [];
        for (let p = 0; p < 11; p++) seen.push(...at(p).view.rows.map((r) => r.listingId));
        assert.equals(52, new Set(seen).size);
        assert.equals(11, at(0).pageCount);
        assert.equals('L05', at(1).view.rows[0].listingId);
        assert.equals('', at(0).moreText);
        assert.equals(9, at(10, listings.slice(0, 50)).page);
    });

    suite.test('上架面板翻頁：13 種成品分 3 頁，每一種都選得到', () => {
        const goods = Array.from({ length: 13 }, (_, n) => n);
        const seen: number[] = [];
        for (let p = 0; p < pageRange(13, 5, 0).pageCount; p++) {
            const r = pageRange(13, 5, p);
            seen.push(...goods.slice(r.start, r.end));
        }
        assert.equals(13, seen.length);
        assert.equals(1, pageRange(5, 5, 3).pageCount);
        assert.equals(0, pageRange(0, 5, 2).page);
        const src = readFileSync('assets/scripts/ui/life/cocos/LifePlayerListPanel.ts', 'utf8');
        assert.equals(true, src.includes('pageRange(all.length, ROWS_PER_PAGE, this.page)'));
        assert.equals(false, src.includes('.slice(0, MAX_ROWS)'));
    });

    return suite;
}

if (require.main === module) {
    createLifeListingBoardModelSuite()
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
