/**
 * LifeMarketBoardModel 測試（生活圈市集行情面板：只顯示的列資料與文字；面板數字與實際買賣同一函式）
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/LifeMarketBoardModel.test.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    buildMarketBoardLines, buildMarketBoardRows, loadMarketBoardRows, marketBoardEmptyText,
    MARKET_BOARD_MAX_ROWS, trendOfArrow,
} from '../assets/scripts/ui/life/LifeMarketBoardModel';
import type { GroceryBuyRow } from '../assets/scripts/core/economy/GroceryShopController';
import { GroceryShopController } from '../assets/scripts/core/economy/GroceryShopController';
import { EMPTY_GROCERY_MARKET, GroceryMarketSave, GroceryWalletPort, parseGroceryShopConfig } from '../assets/scripts/core/economy/GroceryShopModel';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import {
    normalizeLifeMarketSellConfig, normalizeMarketPriceConfig, sellPriceBand, sellQuote, sellUnitSilver,
    type MarketSellContext,
} from '../assets/scripts/shared/item/LifeMarketSellRules';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));

const t = (key: string, ...args: string[]): string => [key, ...args].join('|');
const buy = (itemId: string, price: number, arrow = '–', special = false): GroceryBuyRow => ({ itemId, nameKey: `item.${itemId}`, price, arrow, special });

/** 與 GroceryShopController.test 相同的最小控制器（不輪替上架，品項全部常駐） */
function makeController(silver: number): { controller: GroceryShopController; wallet: { silver: number }; grants: number } {
    const state = { silver, grants: 0, save: EMPTY_GROCERY_MARKET as GroceryMarketSave };
    const wallet: GroceryWalletPort = {
        balance: (c) => (c === 'silver' ? state.silver : 0),
        spend: (c, amount) => { if (c !== 'silver' || state.silver < amount) return false; state.silver -= amount; return true; },
        credit: (c, amount) => { if (c === 'silver') state.silver += amount; },
    };
    const cfg = parseGroceryShopConfig(readJson('grocery-shop.json'));
    const controller = new GroceryShopController({
        cfg: { ...cfg, rotation: undefined }, seasonCfg: parseSeasonalPriceConfig(readJson('seasonal-price-drift.provisional.json')),
        wallet, season: () => 8,
        getSave: () => state.save,
        setSave: (s) => { state.save = s; },
        grantItem: async () => { state.grants++; return true; },
        removeWork: () => true,
        works: () => [],
    });
    return { controller, wallet: state, grants: state.grants };
}

const SELL_CTX: MarketSellContext = { seasonIndex: 8, seed: 'test-seed|2026' };

export function createLifeMarketBoardModelSuite(): TestSuite {
    const suite = new TestSuite('LifeMarketBoardModel (市集行情面板，只顯示)');

    suite.test('箭頭轉漲跌，未知字元視為持平', () => {
        assert.equals('up', trendOfArrow('▲'));
        assert.equals('down', trendOfArrow('▼'));
        assert.equals('flat', trendOfArrow('x'));
    });

    suite.test('合併列：收購價缺席時為 null，持有量不為負', () => {
        const rows = buildMarketBoardRows(
            [buy('rice', 10, '▲'), buy('tofu', 5)],
            [{ itemId: 'rice', unitSilver: 8, band: 'high' }],
            new Map([['rice', -3]]),
        );
        assert.equals('up', rows[0].trend);
        assert.equals(8, rows[0].sellPrice as number);
        assert.equals(0, rows[0].hold);
        assert.equals(null, rows[1].sellPrice);
        assert.equals(null, rows[1].band);
    });

    suite.test('文字：缺收購價時該欄為空，列數不超過上限', () => {
        const many = Array.from({ length: MARKET_BOARD_MAX_ROWS + 3 }, (_, i) => buy(`i${i}`, 1));
        const lines = buildMarketBoardLines(buildMarketBoardRows(many, [], new Map()), t);
        assert.equals(MARKET_BOARD_MAX_ROWS, lines.length);
        assert.equals('', lines[0].sellText);
        assert.equals('', lines[0].bandText);
        assert.equals('life.market_board.buy_price|1', lines[0].buyText);
    });

    suite.test('空狀態文字', () => {
        assert.equals('life.market_board.empty', marketBoardEmptyText([], t));
        assert.equals('', marketBoardEmptyText(buildMarketBoardRows([buy('a', 1)], [], new Map()), t));
    });

    suite.test('讀權威端：收購表失敗不擋面板，庫房失敗持有量為 0', async () => {
        const api = { cmd: async () => ({ ok: false, error: { code: 'X', message: 'x' } }) } as never;
        const rows = await loadMarketBoardRows(api, [buy('rice', 10)]);
        assert.equals(1, rows.length);
        assert.equals(0, rows[0].hold);
        assert.equals(null, rows[0].sellPrice);
    });

    suite.test('相等：面板買價 == 實際買入扣的錢（同一個 GroceryShopController）', async () => {
        const h = makeController(1000000);
        const rows = h.controller.buyRows();
        assert.equals(true, rows.length > 0, '本季應有上架品項');
        for (const row of rows.slice(0, 5)) {
            const before = h.wallet.silver;
            const out = await h.controller.buy(row.itemId, 1);
            assert.equals(true, out.ok, `買 ${row.itemId} 應成功`);
            const charged = before - h.wallet.silver;
            assert.equals(row.price, charged, `${row.itemId} 面板買價應等於實扣`);
            assert.equals(row.price, (out as { amount: number }).amount, `${row.itemId} 回傳金額應等於面板買價`);
        }
    });

    suite.test('相等：面板收購價 == 實際出售單價（同一個 sellQuote／sellUnitSilver）', () => {
        const config = normalizeLifeMarketSellConfig(readJson('life-market-sell.json'));
        const market = normalizeMarketPriceConfig(readJson('market-price-fluctuation.json'));
        assert.equals(true, config.prices.length > 0, '收購表應有品項');
        const sellPrices = config.prices.map((p) => ({
            itemId: p.itemId,
            unitSilver: sellUnitSilver(config, p.itemId, SELL_CTX, market) as number,
            band: sellPriceBand(p.itemId, SELL_CTX, market),
        }));
        const rows = buildMarketBoardRows(config.prices.map((p) => buy(p.itemId, 1)), sellPrices, new Map());
        for (const row of rows) {
            const actual = sellQuote(config, row.itemId, 1, 1, SELL_CTX, market);
            assert.equals(true, actual.ok, `${row.itemId} 應可出售`);
            if (!actual.ok) continue;
            assert.equals(actual.unitSilver, row.sellPrice as number, `${row.itemId} 面板收購價應等於實際出售單價`);
            assert.equals(sellPriceBand(row.itemId, SELL_CTX, market), row.band as never, `${row.itemId} 面板行情應等於權威端分級`);
        }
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
