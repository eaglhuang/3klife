/**
 * SeasonalPriceDrift 測試（市場作品價格浮動：季節＋近期賣出數＋小波動）
 *
 * 驗證：上下限、單季漲跌不超過 maxSeasonChange（±25%）、會回歸不漂移、
 * 季節與供需方向、同一種子可重現、近期成交計數、漲跌箭頭、設定檢查。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/SeasonalPriceDrift.test.ts
 * 不註冊進 tests/run-cli.ts（該檔依規定不由本卡修改）。
 */
import { assert, TestSuite } from './TestRunner';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import {
    SeasonalPriceConfig,
    SeasonalPriceInput,
    computeSeasonalPrice,
    countRecentSales,
    parseSeasonalPriceConfig,
} from '../assets/scripts/core/economy/SeasonalPriceDrift';
import rawConfig from '../assets/resources/data/seasonal-price-drift.provisional.json';

const config: SeasonalPriceConfig = parseSeasonalPriceConfig(rawConfig);
const CITY = 'city_test';
const GOOD = 'good_test';
const BASE = 100;
const REF_SOLD = config.demand.referenceSold;

/** 逐季模擬：sold(season) 決定每季近期賣出數，prev 串接上一季價格。 */
function simulate(
    startSeason: number,
    seasons: number,
    soldAt: (season: number) => number,
    basePrice = BASE,
    goodId = GOOD,
): number[] {
    const out: number[] = [];
    let prev: number | null = null;
    for (let i = 0; i < seasons; i++) {
        const season = startSeason + i;
        const input: SeasonalPriceInput = { goodId, cityId: CITY, basePrice, season, recentSold: soldAt(season), prevPrice: prev };
        const q = computeSeasonalPrice(input, config);
        out.push(q.price);
        prev = q.price;
    }
    return out;
}

function listing(id: string, itemId: string, settledAt: number | null): MarketListing {
    return {
        id,
        sellerId: 'seller',
        itemId,
        count: 1,
        unitPriceGold: 10,
        buyerId: settledAt === null ? null : 'buyer',
        createdSeason: 0,
        settledAt,
    };
}

export function createSeasonalPriceDriftSuite(): TestSuite {
    const suite = new TestSuite('SeasonalPriceDrift (市場作品價格浮動)');

    suite.test('設定：暫定檔可解析；四季係數、缺欄位與不合理值會丟錯', () => {
        assert.isTrue(config.provisional);
        assert.equals(4, config.seasonalFactor.length);
        assert.throws(() => parseSeasonalPriceConfig({ ...rawConfig, schema: 'x' }));
        assert.throws(() => parseSeasonalPriceConfig({ ...rawConfig, seasonalFactor: [1, 1, 1] }));
        assert.throws(() => parseSeasonalPriceConfig({ ...rawConfig, maxSeasonChange: 0 }));
        assert.throws(() => parseSeasonalPriceConfig({ ...rawConfig, bounds: { min: 2, max: 3 } }));
    });

    suite.test('上下限：任意季節與賣出數下，價格都落在 basePrice×[bounds.min, bounds.max] 內', () => {
        const lo = Math.ceil(BASE * config.bounds.min);
        const hi = Math.floor(BASE * config.bounds.max);
        for (let season = 0; season < 40; season++) {
            for (const sold of [0, 1, REF_SOLD, 20, 100]) {
                const q = computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season, recentSold: sold }, config);
                assert.isTrue(q.price >= lo && q.price <= hi, `season=${season} sold=${sold} price=${q.price}`);
                assert.isTrue(Number.isInteger(q.price));
            }
        }
    });

    suite.test('單季漲跌：連續多季、賣出數大幅跳動下，每季變動不超過 ±25%', () => {
        const sold = (s: number) => ((s * 7) % 13) * 3; // 0～36 的雜亂序列
        const prices = simulate(0, 60, sold);
        for (let i = 1; i < prices.length; i++) {
            const ratio = prices[i] / prices[i - 1];
            assert.isTrue(ratio <= 1.25 + 1e-9 && ratio >= 0.75 - 1e-9, `第${i}季 ${prices[i - 1]}→${prices[i]} 超過單季上限`);
        }
    });

    suite.test('會回歸：賣出數暴增數季後回到參考值，價格回到錨點（不一路漲）', () => {
        const shock = (s: number) => (s < 6 ? 30 : REF_SOLD);
        const prices = simulate(0, 30, shock);
        const last = prices[prices.length - 1];
        const anchor = computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season: 29, recentSold: REF_SOLD }, config).anchorPrice;
        assert.isTrue(Math.abs(last / anchor - 1) <= 0.03, `末價 ${last} 應回到錨點 ${anchor.toFixed(2)} 附近`);
        const peak = Math.max(...prices);
        assert.isTrue(peak > BASE * 1.1, `衝擊期應有明顯上漲，峰值 ${peak}`);
    });

    suite.test('不漂移：賣出數維持參考值 40 季，價格只在季節循環內擺動，末段不會單向漲跌', () => {
        const prices = simulate(0, 40, () => REF_SOLD);
        const tail = prices.slice(-8);
        const hi = Math.max(...tail);
        const lo = Math.min(...tail);
        // 季節最大擺幅 1.1／0.9 ≈ 1.22，加上小波動上限，末八季不應超過 1.3 倍
        assert.isTrue(hi / lo <= 1.3, `末八季擺動應受季節限制：${lo}～${hi}`);
        // 同一季節循環（相隔 4 季）價格應接近，代表沒有累積漂移
        const a = prices[36];
        const b = prices[32];
        assert.isTrue(Math.abs(a / b - 1) <= 0.1, `相隔一年價格應接近：${b}→${a}`);
    });

    suite.test('季節：秋收（season%4=2）價格低於冬季（3）', () => {
        const autumn = computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season: 2, recentSold: REF_SOLD }, config);
        const winter = computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season: 3, recentSold: REF_SOLD }, config);
        assert.isTrue(autumn.price < winter.price, `秋 ${autumn.price} 應低於冬 ${winter.price}`);
    });

    suite.test('供需：同季節下近期賣出多的價格高於賣出少的', () => {
        const few = computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season: 1, recentSold: 0 }, config);
        const many = computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season: 1, recentSold: 12 }, config);
        assert.isTrue(many.price > few.price, `賣多 ${many.price} 應高於賣少 ${few.price}`);
        assert.inRange(many.factors.demand, config.demand.min, config.demand.max);
        assert.inRange(few.factors.demand, config.demand.min, config.demand.max);
    });

    suite.test('同一種子可重現：同城市、季、商品、輸入得到同價；換商品或城市可能不同', () => {
        const input: SeasonalPriceInput = { goodId: GOOD, cityId: CITY, basePrice: BASE, season: 7, recentSold: 5, prevPrice: 98 };
        const a = computeSeasonalPrice(input, config);
        const b = computeSeasonalPrice(input, config);
        assert.equals(a.price, b.price);
        assert.equals(a.anchorPrice, b.anchorPrice);
        const runA = simulate(0, 24, (s) => s % 5);
        const runB = simulate(0, 24, (s) => s % 5);
        assert.equals(runA.join(','), runB.join(','));
    });

    suite.test('近期成交計數：只計同商品、已成交、落在視窗 (season-window, season] 內的筆數', () => {
        const listings: MarketListing[] = [
            listing('a', 'item_x', 10),
            listing('b', 'item_x', 9),
            listing('c', 'item_x', 7), // 超出視窗 window=3（10-3=7 不計）
            listing('d', 'item_x', null), // 未成交
            listing('e', 'item_y', 10), // 別的商品
            listing('f', 'item_x', 11), // 未來季
        ];
        assert.equals(2, countRecentSales(listings, 'item_x', 10, 3));
    });

    suite.test('漲跌箭頭：相對上一季價格，漲為 ▲、跌為 ▼、持平為 –', () => {
        const base = computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season: 0, recentSold: REF_SOLD }, config);
        const up = computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season: 0, recentSold: REF_SOLD, prevPrice: Math.round(base.price * 0.8) }, config);
        const down = computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season: 0, recentSold: REF_SOLD, prevPrice: Math.round(base.price * 1.2) }, config);
        const flat = computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season: 0, recentSold: REF_SOLD, prevPrice: base.price }, config);
        assert.equals('▲', up.arrow);
        assert.equals('▼', down.arrow);
        assert.equals('–', flat.arrow);
    });

    suite.test('輸入檢查：basePrice 非正整數或季序非整數會丟錯', () => {
        assert.throws(() => computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: 0, season: 0, recentSold: 0 }, config));
        assert.throws(() => computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: 10.5, season: 0, recentSold: 0 }, config));
        assert.throws(() => computeSeasonalPrice({ goodId: GOOD, cityId: CITY, basePrice: BASE, season: 1.5, recentSold: 0 }, config));
    });

    return suite;
}

if (require.main === module) {
    createSeasonalPriceDriftSuite()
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
