/**
 * LifeMarketBoardModel 測試（市集行情看板列資料與文字）
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/LifeMarketBoardModel.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildMarketBoardLines, buildMarketBoardRows, loadMarketBoardRows, marketBoardBuyFailKey, marketBoardEmptyText,
    MARKET_BOARD_MAX_ROWS, trendOfArrow,
} from '../assets/scripts/ui/life/LifeMarketBoardModel';
import type { GroceryBuyRow } from '../assets/scripts/core/economy/GroceryShopController';

const t = (key: string, ...args: string[]): string => [key, ...args].join('|');
const buy = (itemId: string, price: number, arrow = '–', special = false): GroceryBuyRow => ({ itemId, nameKey: `item.${itemId}`, price, arrow, special });

export function createLifeMarketBoardModelSuite(): TestSuite {
    const suite = new TestSuite('LifeMarketBoardModel (市集行情看板)');

    suite.test('箭頭轉漲跌，未知字元視為持平', () => {
        assert.equals('up', trendOfArrow('▲'));
        assert.equals('down', trendOfArrow('▼'));
        assert.equals('flat', trendOfArrow('x'));
    });

    suite.test('合併列：收購價與持有量只在有資料時可賣', () => {
        const rows = buildMarketBoardRows(
            [buy('rice', 10, '▲'), buy('tofu', 5), buy('wine', 0)],
            [{ itemId: 'rice', unitSilver: 8, band: 'high' }, { itemId: 'wine', unitSilver: 3, band: 'low' }],
            new Map([['rice', 2], ['tofu', 4]]),
        );
        assert.equals(true, rows[0].canSell);
        assert.equals('up', rows[0].trend);
        assert.equals(false, rows[1].canSell);
        assert.equals(null, rows[1].sellPrice);
        assert.equals(false, rows[2].canBuy);
        assert.equals(false, rows[2].canSell);
    });

    suite.test('文字：缺收購價時該欄為空，列數不超過上限', () => {
        const many = Array.from({ length: MARKET_BOARD_MAX_ROWS + 3 }, (_, i) => buy(`i${i}`, 1));
        const lines = buildMarketBoardLines(buildMarketBoardRows(many, [], new Map()), t);
        assert.equals(MARKET_BOARD_MAX_ROWS, lines.length);
        assert.equals('', lines[0].sellText);
        assert.equals('', lines[0].bandText);
        assert.equals('life.market_board.buy_price|1', lines[0].buyText);
    });

    suite.test('空狀態與買入失敗鍵', () => {
        assert.equals('life.market_board.empty', marketBoardEmptyText([], t));
        assert.equals('', marketBoardEmptyText(buildMarketBoardRows([buy('a', 1)], [], new Map()), t));
        assert.equals('life.market_board.fail.insufficient', marketBoardBuyFailKey('insufficient'));
        assert.equals('life.market_board.fail.generic', marketBoardBuyFailKey('zzz'));
    });

    suite.test('讀權威端：收購表失敗不擋面板，庫房失敗持有量為 0', async () => {
        const api = { cmd: async () => ({ ok: false, error: { code: 'X', message: 'x' } }) } as never;
        const rows = await loadMarketBoardRows(api, [buy('rice', 10)]);
        assert.equals(1, rows.length);
        assert.equals(0, rows[0].hold);
        assert.equals(null, rows[0].sellPrice);
    });

    return suite;
}

if (require.main === module) {
    createLifeMarketBoardModelSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
