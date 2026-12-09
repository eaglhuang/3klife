/**
 * LifeCurrencyExchange.test.ts — 12/07 貨幣裁決：雜貨鋪收銀兩、府庫用黃金，兩者換算（PM 暫定 1 金 = 100 銀兩）
 *
 * 鎖住：換算比率 JSON 與內建預設一致、壞設定回預設；金銀雙向換算與餘數守恆；
 * 扣款不足整筆拒絕；雜貨鋪標價與收購入帳都是銀兩、入帳守恆。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    CURRENCY_EXCHANGE_SCHEMA, DEFAULT_CURRENCY_EXCHANGE, SHOP_CURRENCY, TREASURY_CURRENCY,
    getCurrencyExchangeConfig, goldToSilver, silverGoldHint, normalizeCurrencyExchangeConfig, setCurrencyExchangeConfig, silverToGold, trySpend,
} from '../assets/scripts/shared/economy/CurrencyExchange';
import { marketSellSilverText } from '../assets/scripts/ui/life/LifeMarketSellPanelModel';
import {
    DEFAULT_LIFE_MARKET_SELL, sellQuote, sellUnitSilver,
} from '../assets/scripts/shared/item/LifeMarketSellRules';

const ROOT = path.join(__dirname, '..');

export function createLifeCurrencyExchangeSuite(): TestSuite {
    const suite = new TestSuite('LifeCurrencyExchange (12/07 雜貨鋪銀兩／府庫黃金)');

    suite.test('換算比率 JSON 與內建預設完全一致（鎖定 1 金 = 100 銀兩，暫定）', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/currency-exchange.provisional.json'), 'utf8'));
        const cfg = normalizeCurrencyExchangeConfig(raw);
        assert.equals(CURRENCY_EXCHANGE_SCHEMA, raw.schema);
        assert.equals(DEFAULT_CURRENCY_EXCHANGE.silverPerGold, cfg.silverPerGold);
        assert.equals(100, cfg.silverPerGold);
        assert.isTrue(cfg.provisional);
    });

    suite.test('改參數後換算跟著變：注入 silverPerGold 後金銀換算與守恆都改用新比率；壞資料與 null 退回 100', () => {
        try {
            assert.equals(100, getCurrencyExchangeConfig().silverPerGold);

            const changed = setCurrencyExchangeConfig({ schema: CURRENCY_EXCHANGE_SCHEMA, provisional: false, silverPerGold: 50 });
            assert.equals(50, changed.silverPerGold);
            assert.equals(50, getCurrencyExchangeConfig().silverPerGold);
            assert.equals(150, goldToSilver(3) ?? -1);
            const r = silverToGold(250);
            assert.equals(5, r!.gold);
            assert.equals(0, r!.remainder);
            assert.equals(250, (r!.gold * 50) + r!.remainder);

            // 壞資料（小數）不採用，退回預設 100
            assert.equals(100, setCurrencyExchangeConfig({ schema: CURRENCY_EXCHANGE_SCHEMA, silverPerGold: 12.5 }).silverPerGold);
            assert.equals(300, goldToSilver(3) ?? -1);
        } finally {
            setCurrencyExchangeConfig(null);
        }
        assert.equals(100, getCurrencyExchangeConfig().silverPerGold);
        assert.equals(300, goldToSilver(3) ?? -1);
    });

    suite.test('壞設定回預設：非物件、schema 不對、比率非正整數或小數都不採用', () => {
        assert.equals(DEFAULT_CURRENCY_EXCHANGE.silverPerGold, normalizeCurrencyExchangeConfig(null).silverPerGold);
        assert.equals(DEFAULT_CURRENCY_EXCHANGE.silverPerGold, normalizeCurrencyExchangeConfig([]).silverPerGold);
        assert.equals(DEFAULT_CURRENCY_EXCHANGE.silverPerGold, normalizeCurrencyExchangeConfig({ schema: 'x', silverPerGold: 50 }).silverPerGold);
        assert.equals(DEFAULT_CURRENCY_EXCHANGE.silverPerGold, normalizeCurrencyExchangeConfig({ schema: CURRENCY_EXCHANGE_SCHEMA, silverPerGold: 0 }).silverPerGold);
        assert.equals(DEFAULT_CURRENCY_EXCHANGE.silverPerGold, normalizeCurrencyExchangeConfig({ schema: CURRENCY_EXCHANGE_SCHEMA, silverPerGold: 12.5 }).silverPerGold);
    });

    suite.test('換算雙向：金→銀整數不損耗；銀→金只換整數金，餘數守恆', () => {
        assert.equals(300, goldToSilver(3) ?? -1);
        assert.equals(0, goldToSilver(0) ?? -1);
        assert.isTrue(goldToSilver(-1) === null);
        assert.isTrue(goldToSilver(1.5) === null);

        const r = silverToGold(250);
        assert.isTrue(r !== null);
        assert.equals(2, r!.gold);
        assert.equals(50, r!.remainder);
        // 守恆：金換回銀加餘數等於原銀兩
        assert.equals(250, (r!.gold * DEFAULT_CURRENCY_EXCHANGE.silverPerGold) + r!.remainder);
        assert.isTrue(silverToGold(-5) === null);
        assert.isTrue(silverToGold(NaN) === null);

        // 往返：金→銀→金回到原值（不損耗）
        const back = silverToGold(goldToSilver(7) ?? -1);
        assert.equals(7, back!.gold);
        assert.equals(0, back!.remainder);
    });

    suite.test('扣款不足整筆拒絕：餘額不動；足夠才扣，扣完剛好為 0 也合法', () => {
        const short = trySpend(40, 50);
        assert.isFalse(short.ok);
        assert.equals(40, short.balance);

        const ok = trySpend(120, 50);
        assert.isTrue(ok.ok);
        assert.equals(70, ok.balance);

        const exact = trySpend(50, 50);
        assert.isTrue(exact.ok);
        assert.equals(0, exact.balance);

        assert.isFalse(trySpend(100, 0).ok);
        assert.isFalse(trySpend(100, 1.5).ok);
    });

    suite.test('雜貨鋪標價與收購入帳都是銀兩：幣別鎖定、單價為正整數、入帳守恆', () => {
        assert.equals('silver', SHOP_CURRENCY);
        assert.equals('gold', TREASURY_CURRENCY);
        assert.equals('silver', DEFAULT_LIFE_MARKET_SELL.currency);
        for (const row of DEFAULT_LIFE_MARKET_SELL.prices) {
            const unit = sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, row.itemId);
            assert.isTrue(unit !== null && Number.isInteger(unit) && unit > 0);
        }
        const itemId = DEFAULT_LIFE_MARKET_SELL.prices[0].itemId;
        const q = sellQuote(DEFAULT_LIFE_MARKET_SELL, itemId, 2, 5);
        assert.isTrue(q.ok);
        if (!q.ok) return;
        // 守恆：入帳增量等於 單價×數量；庫存剩餘 = 持有 − 數量
        assert.equals(q.unitSilver * 2, q.total);
        assert.equals(3, q.left);
    });

    suite.test('畫面提示讀生效比率：改參數後「約合黃金」跟著變，不夠 1 金不顯示', () => {
        const before = getCurrencyExchangeConfig();
        try {
            setCurrencyExchangeConfig({ schema: CURRENCY_EXCHANGE_SCHEMA, provisional: true, silverPerGold: 100 });
            assert.isTrue(silverGoldHint(99) === null, '99 銀兩不夠 1 金，不顯示');
            assert.isTrue(silverGoldHint(250)?.gold === 2, '100 比率：250 銀兩約 2 金');
            const t = (key: string, ...a: string[]): string => (key === 'UI_SHOP_TAB_GOLD' ? '黃金' : `銀兩 ${a[0]}`);
            assert.isTrue(marketSellSilverText(250, t) === '銀兩 250（≈ 黃金 2）', '雜貨鋪銀兩列補約合黃金');
            assert.isTrue(marketSellSilverText(50, t) === '銀兩 50', '不足 1 金維持原樣');
            setCurrencyExchangeConfig({ schema: CURRENCY_EXCHANGE_SCHEMA, provisional: true, silverPerGold: 50 });
            assert.isTrue(silverGoldHint(250)?.gold === 5, '改成 50 比率：250 銀兩約 5 金');
            assert.isTrue(marketSellSilverText(250, t) === '銀兩 250（≈ 黃金 5）', '雜貨鋪銀兩列跟著新比率');
        } finally {
            setCurrencyExchangeConfig(before);
        }
    });

    suite.test('存檔不存匯率：存檔服務與家族存檔欄位都不含 silverPerGold', () => {
        for (const f of ['assets/scripts/core/services/PlayerSaveService.ts', 'assets/scripts/shared/family/FamilyTypes.ts', 'assets/scripts/core/shared-base/SharedBaseTypes.ts']) {
            assert.isTrue(!fs.readFileSync(path.join(ROOT, f), 'utf8').includes('silverPerGold'), `${f} 不應存匯率`);
        }
    });

    return suite;
}
