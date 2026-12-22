/**
 * 12/22 使用者裁定測試：店鋪價差 40%、市場交易稅 5%、靈玉獨立欄位、傳承卡上限 +10、待琢磨負向突變、存檔只存最終值。
 * 數值一律從 JSON 讀入核對，不在測試裡另寫一份。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { applyWalletDeltas, buildSaleDeltas, parseEconomyWalletParams, createEmptyWalletState } from '../assets/scripts/core/economy/EconomyWalletModel';
import { settleMarketSale } from '../assets/scripts/core/economy/MarketSaleSettlement';
import { normalizeEconomySlice, normalizeSpiritJade } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import {
    DEFAULT_LIFE_MARKET_SELL, normalizeLifeMarketSellConfig, sellQuote, sellUnitSilver,
} from '../assets/scripts/shared/item/LifeMarketSellRules';
import { quote, DEFAULT_MARKET_PRICE_CONFIG } from '../assets/scripts/shared/economy/MarketPriceFluctuation';
import {
    DEFAULT_INHERITANCE_RULINGS, clampCardBonus, describeNegativeMutation, parseInheritanceRulings, toFinalStatsOnly,
} from '../assets/scripts/core/systems/InheritanceRulings';

const ROOT = path.resolve(__dirname, '..');
const readJson = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

export function createEconomyInheritRulings1222Suite(): TestSuite {
    const suite = new TestSuite('EconomyInheritRulings1222 (使用者 12/22 經濟與傳承裁定)');

    suite.test('店鋪價差 40%：JSON 收購比例為 0.6，且與程式後備值一致', () => {
        const raw = readJson('assets/resources/data/life-market-sell.json');
        assert.equals(0.6, raw.buybackRatio);
        assert.equals(raw.buybackRatio, normalizeLifeMarketSellConfig(raw).buybackRatio);
        assert.equals(raw.buybackRatio, DEFAULT_LIFE_MARKET_SELL.buybackRatio);
    });

    suite.test('店鋪收購單價＝行情賣價 × 0.6（四捨五入、至少 1）；總價隨之改變', () => {
        const id = DEFAULT_LIFE_MARKET_SELL.prices[0].itemId;
        const base = DEFAULT_LIFE_MARKET_SELL.prices[0].silver;
        const full = quote(base, id, 0, 'default', {}, DEFAULT_MARKET_PRICE_CONFIG);
        assert.equals(Math.max(1, Math.round(full * 0.6)), sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, id));
        const q = sellQuote(DEFAULT_LIFE_MARKET_SELL, id, 2, 5);
        assert.equals(true, q.ok);
        if (q.ok) assert.equals(q.unitSilver * 2, q.total);
        const cheap = normalizeLifeMarketSellConfig({ ...readJson('assets/resources/data/life-market-sell.json'), buybackRatio: 0.0001 });
        // 非法比例（<=0 以外但極小仍合法）不會把單價壓到 0
        assert.equals(true, (sellUnitSilver(cheap, id) ?? 0) >= 1);
    });

    suite.test('市場交易稅 5%：JSON 值、參數解析、非法值拒絕', () => {
        const raw = readJson('assets/resources/data/economy-wallet.provisional.json');
        assert.equals(0.05, raw.marketTaxRate);
        assert.equals(0.05, parseEconomyWalletParams(raw)?.marketTaxRate);
        assert.equals(null, parseEconomyWalletParams({ ...raw, marketTaxRate: 1.5 }));
        assert.equals(null, parseEconomyWalletParams({ ...raw, marketTaxRate: 'x' }));
        assert.equals(undefined, parseEconomyWalletParams({ saleTreasuryShare: 0.8, foodToGrainRatePerUnit: 10 })?.marketTaxRate);
    });

    suite.test('成交價 200：稅 10 回收、其餘 190 依 8/2 分帳；買方扣 200、府庫與賣方合計少 10', () => {
        const params = parseEconomyWalletParams(readJson('assets/resources/data/economy-wallet.provisional.json'))!;
        const state = { ...createEmptyWalletState(), personalGold: { buyer: 500, seller: 0 } };
        const r = settleMarketSale(state, params, { eventId: 'EV-T', buyerId: 'buyer', sellerId: 'seller', price: 200, timestamp: 1, itemLabel: 'x' });
        assert.equals(true, r.ok);
        if (!r.ok) return;
        assert.equals(10, r.taxPart);
        assert.equals(152, r.treasuryPart);
        assert.equals(38, r.sellerPart);
        assert.equals(300, r.state.personalGold.buyer);
        assert.equals(38, r.state.personalGold.seller);
        assert.equals(152, r.state.treasury.gold);
        assert.equals(200, 38 + 152 + 10);
    });

    suite.test('稅率 0 時分錄與舊行為一致（不多出稅分錄）；稅金分錄走 market-tax 消耗並可原子套用', () => {
        const none = buildSaleDeltas({ eventId: 'E', buyerId: 'b', sellerId: 's', price: 100, timestamp: 1, treasuryShare: 0.8, itemLabel: 'x' });
        assert.equals(true, none.ok);
        if (none.ok) { assert.equals(0, none.taxPart); assert.equals(3, none.batch.length); }
        const taxed = buildSaleDeltas({ eventId: 'E', buyerId: 'b', sellerId: 's', price: 100, timestamp: 1, treasuryShare: 0.8, taxRate: 0.05, itemLabel: 'x' });
        assert.equals(true, taxed.ok);
        if (!taxed.ok) return;
        assert.equals(5, taxed.taxPart);
        assert.equals(true, taxed.batch.some((e) => e.consumption === 'market-tax'));
        const applied = applyWalletDeltas({ ...createEmptyWalletState(), personalGold: { b: 100 } }, taxed.batch);
        assert.equals(true, applied.ok);
    });

    suite.test('靈玉獨立欄位 economy.spiritJade：舊檔缺鍵為 0；壞值回 0；小數捨去；既有欄位不受影響', () => {
        const old = normalizeEconomySlice({ treasury: { gold: 7, grain: 3 }, personalGold: { a: 1 } });
        assert.equals(0, old.spiritJade);
        assert.equals(7, old.treasury.gold);
        assert.equals(0, normalizeEconomySlice(undefined).spiritJade);
        assert.equals(120, normalizeEconomySlice({ spiritJade: 120 }).spiritJade);
        assert.equals(0, normalizeSpiritJade(-5));
        assert.equals(0, normalizeSpiritJade('9'));
        assert.equals(0, normalizeSpiritJade(NaN));
        assert.equals(4, normalizeSpiritJade(4.9));
        // 不併入府庫
        assert.equals(undefined, (old.treasury as any).spiritJade);
    });

    suite.test('錢包 apply 後 spiritJade 原樣保留（不被錢包流程洗掉）', () => {
        const start = { ...createEmptyWalletState(), spiritJade: 33, personalGold: { b: 100 } };
        const params = parseEconomyWalletParams(readJson('assets/resources/data/economy-wallet.provisional.json'))!;
        const r = settleMarketSale(start, params, { eventId: 'E', buyerId: 'b', sellerId: 's', price: 50, timestamp: 1, itemLabel: 'x' });
        assert.equals(true, r.ok);
        if (r.ok) assert.equals(33, (r.state as any).spiritJade);
    });

    suite.test('傳承卡上限 +10：JSON 與後備一致；超過夾到 10、負數與壞值為 0', () => {
        const raw = readJson('assets/resources/data/inheritance-rulings.provisional.json');
        assert.equals(10, raw.cardBonusCap);
        assert.equals(raw.cardBonusCap, DEFAULT_INHERITANCE_RULINGS.cardBonusCap);
        assert.equals(10, clampCardBonus(25));
        assert.equals(10, clampCardBonus(10));
        assert.equals(7, clampCardBonus(7));
        assert.equals(0, clampCardBonus(-3));
        assert.equals(0, clampCardBonus(NaN));
        assert.equals(8, clampCardBonus(25, parseInheritanceRulings({ cardBonusCap: 8 })));
        assert.equals(10, parseInheritanceRulings(null).cardBonusCap);
    });

    suite.test('負向突變顯示為可克服的「待琢磨」：回 i18n key 與克服途徑；非負向不顯示', () => {
        const raw = readJson('assets/resources/data/inheritance-rulings.provisional.json');
        const d = describeNegativeMutation('str', -4, parseInheritanceRulings(raw));
        assert.equals(true, d !== null);
        if (d) {
            assert.equals(4, d.deficit);
            assert.equals('trait_unrefined', d.traitId);
            assert.equals(true, d.nameKey.startsWith('lineage.trait.unrefined'));
            assert.equals(true, d.overcomeVia.length > 0);
        }
        assert.equals(null, describeNegativeMutation('str', 0));
        assert.equals(null, describeNegativeMutation('str', 5));
    });

    suite.test('待琢磨新字串走 i18n-requests，不直接改 i18n 主檔', () => {
        const req = readJson('i18n-requests/econ-inherit-rulings-1222.json');
        const keys = req.requests.map((r: any) => r.key);
        const cfg = readJson('assets/resources/data/inheritance-rulings.provisional.json').unrefinedTrait;
        assert.equals(true, keys.includes(cfg.nameKey));
        assert.equals(true, keys.includes(cfg.descKey));
    });

    suite.test('存檔只存最終五維與 parentIds：剝掉中間計算欄位', () => {
        const child = { stats: { str: 70 }, parentIds: ['a', 'b'], latentBonus: 3, cardBonusUsed: 5 } as any;
        const saved = toFinalStatsOnly(child);
        assert.equals(JSON.stringify(['stats', 'parentIds']), JSON.stringify(Object.keys(saved)));
        saved.parentIds.push('z');
        assert.equals(2, child.parentIds.length);
    });

    return suite;
}
