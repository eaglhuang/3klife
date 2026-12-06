/**
 * LifeEconomyBoundary.test.ts — 生活經濟與地點偶遇的邊界補強（12/06 測試補強）
 *
 * 補的是既有測試沒鎖住的邊界：零庫存與剛好賣完、數量與價格的非法值、收購表清空、
 * 行情倍率夾限與季節循環、欠薪門檻的等號邊界、府庫季數的等號邊界、偶遇 rng 超界與空狀態、
 * 偶遇狀態回傳複本、{name} 替換的特殊字元、用真實偶遇資料開出的武將必在 pool 內。
 *
 * 不重複 LifeMarketSell／PayrollStatusView／LifeEncounterModel 既有測試已鎖的主線案例。
 * Unity 對照：像 ScriptableObject 數值表的 EditMode 邊界測試，不依賴場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    DEFAULT_LIFE_MARKET_SELL, findSellPrice, normalizeLifeMarketSellConfig, sellPriceBand, sellQuote, sellUnitSilver,
    type LifeMarketSellConfigV1,
} from '../assets/scripts/shared/item/LifeMarketSellRules';
import {
    DEFAULT_MARKET_PRICE_CONFIG, normalizeSeasonIndex, priceMultiplier, quote, type MarketPriceConfig,
} from '../assets/scripts/shared/economy/MarketPriceFluctuation';
import {
    bandTextKey, buildMarketSellLines, marketSellEmptyText, type MarketSellTranslate,
} from '../assets/scripts/ui/life/LifeMarketSellPanelModel';
import type { MarketSellRow } from '../assets/scripts/ui/life/LifeMarketSellController';
import {
    arrearsBadgeView, buildTreasurySummary, parsePayrollStatusUiParams, type PayrollStatusUiParams,
} from '../assets/scripts/core/economy/PayrollStatusView';
import { goldPayrollTotal, type SeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { salaryOfRank } from '../assets/scripts/core/systems/GeneralSalary';
import { LifeEncounterModel, fillEncounterName, emptyEncounterState, type EncounterData } from '../assets/scripts/ui/life/LifeEncounterModel';

const ROOT = path.join(__dirname, '..');
const BLADE = 'ITEM_SHOP_STEEL_BLADE';
const BASKET = 'ITEM_SHOP_BASKET';
const ALL_SELL_IDS = DEFAULT_LIFE_MARKET_SELL.prices.map((p) => p.itemId);

const t: MarketSellTranslate = (key, ...args) => (args.length > 0 ? `${key}|${args.join(',')}` : key);

const PAY_CONFIG: SeasonPayrollConfig = {
    unpaidLoyaltyPenalty: 2,
    reliefGiftLoyalty: 3,
    grainPerRank: 4,
    commerceTaxPercent: 110,
    startingSeasons: 4,
    departLoyaltyThreshold: 20,
    departChancePercent: 30,
};
const PAY_PARAMS: PayrollStatusUiParams = { lowTreasurySeasons: 2, badgeMinArrears: 1 };

function row(overrides: Partial<MarketSellRow>): MarketSellRow {
    return {
        itemId: BLADE,
        nameKey: 'item.shop.steel_blade',
        qty: 1,
        unitSilver: 10,
        totalSilver: 10,
        band: 'normal',
        ...overrides,
    };
}

function withSellPrices(prices: unknown[]): LifeMarketSellConfigV1 {
    return normalizeLifeMarketSellConfig({ currency: 'silver', prices });
}

function loadEncounterData(): EncounterData {
    const file = path.join(ROOT, 'assets', 'resources', 'data', 'life-encounter-events.json');
    return JSON.parse(fs.readFileSync(file, 'utf8')) as EncounterData;
}

export function createLifeEconomyBoundarySuite(): TestSuite {
    const suite = new TestSuite('LifeEconomyBoundary (生活經濟與偶遇邊界 12/06)');

    // ── 雜貨鋪出售：報價守門 ──

    suite.test('零庫存賣 1 個：INSUFFICIENT 且回報持有 0，不算錢', () => {
        const r = sellQuote(DEFAULT_LIFE_MARKET_SELL, BLADE, 1, 0);
        assert.equals(false, r.ok);
        if (r.ok) return;
        assert.equals('INSUFFICIENT', r.reason);
        assert.equals(0, r.have);
    });

    suite.test('剛好賣完：持有等於數量通過，剩餘 0，總價 = 單價 × 數量', () => {
        const r = sellQuote(DEFAULT_LIFE_MARKET_SELL, BASKET, 4, 4);
        assert.equals(true, r.ok);
        if (!r.ok) return;
        assert.equals(0, r.left);
        assert.equals(r.unitSilver * 4, r.total);
    });

    suite.test('不收購且零庫存時，回 NOT_SELLABLE（收購資格先於持有量判定）', () => {
        const r = sellQuote(DEFAULT_LIFE_MARKET_SELL, 'ITEM_NOT_IN_TABLE', 1, 0);
        assert.equals(false, r.ok);
        if (r.ok) return;
        assert.equals('NOT_SELLABLE', r.reason);
    });

    suite.test('數量非正整數（0、負數、小數、NaN、Infinity）一律 INVALID_QTY，即使持有很多', () => {
        for (const qty of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            const r = sellQuote(DEFAULT_LIFE_MARKET_SELL, BLADE, qty, 999);
            assert.equals(false, r.ok);
            if (r.ok) continue;
            assert.equals('INVALID_QTY', r.reason);
        }
    });

    // ── 收購表：壞價格與空表 ──

    suite.test('收購表價格為 0、負數、小數、字串的列全部丟掉，該物品不收購且不付負數', () => {
        const cfg = withSellPrices([
            { itemId: 'A_ZERO', silver: 0 },
            { itemId: 'A_NEG', silver: -3 },
            { itemId: 'A_FRAC', silver: 2.5 },
            { itemId: 'A_STR', silver: '8' },
            { itemId: 'A_OK', silver: 6 },
        ]);
        assert.equals(1, cfg.prices.length);
        assert.equals(6, findSellPrice(cfg, 'A_OK') ?? -1);
        for (const bad of ['A_ZERO', 'A_NEG', 'A_FRAC', 'A_STR']) {
            assert.equals(null, findSellPrice(cfg, bad));
            const r = sellQuote(cfg, bad, 1, 5);
            assert.equals(false, r.ok);
        }
    });

    suite.test('收購表是空陣列時回空清單（不回內建預設），所有物品都 NOT_SELLABLE', () => {
        const cfg = normalizeLifeMarketSellConfig({ currency: 'silver', prices: [] });
        assert.equals(0, cfg.prices.length);
        const r = sellQuote(cfg, BLADE, 1, 5);
        assert.equals(false, r.ok);
        if (r.ok) return;
        assert.equals('NOT_SELLABLE', r.reason);
    });

    suite.test('收購表重複 itemId 只留第一筆，後面的單價不會覆蓋', () => {
        const cfg = withSellPrices([
            { itemId: 'A_DUP', silver: 7 },
            { itemId: 'A_DUP', silver: 99 },
        ]);
        assert.equals(1, cfg.prices.length);
        assert.equals(7, findSellPrice(cfg, 'A_DUP') ?? -1);
    });

    // ── 行情：報價下限、倍率夾限、季節與種子 ──

    suite.test('基價為 0、負數、NaN 的 quote 回 0；正的小數基價最低回 1（不會四捨五入成 0）', () => {
        assert.equals(0, quote(0, BLADE, 0, 's'));
        assert.equals(0, quote(-5, BLADE, 0, 's'));
        assert.equals(0, quote(Number.NaN, BLADE, 0, 's'));
        assert.equals(true, quote(0.4, BLADE, 0, 's') >= 1);
    });

    suite.test('倍率夾在 [min, max] 之內，即使波動幅度極大', () => {
        const wild: MarketPriceConfig = { ...DEFAULT_MARKET_PRICE_CONFIG, fluctuationBand: 10 };
        for (let i = 0; i < 50; i++) {
            const m = priceMultiplier(BLADE, i % 4, `seed-${i}`, {}, wild);
            assert.equals(true, m >= wild.minMultiplier && m <= wild.maxMultiplier);
        }
    });

    suite.test('季節循環：index 4 等於 0、-1 等於最後一季；非有限數字視為第 0 季', () => {
        const seasons = DEFAULT_MARKET_PRICE_CONFIG.seasonCoefficients.length;
        assert.equals(0, normalizeSeasonIndex(seasons, seasons));
        assert.equals(seasons - 1, normalizeSeasonIndex(-1, seasons));
        assert.equals(0, normalizeSeasonIndex(Number.NaN, seasons));
        assert.equals(0, normalizeSeasonIndex(2, 0));
        assert.equals(
            priceMultiplier(BLADE, 0, 'same'),
            priceMultiplier(BLADE, seasons, 'same'),
        );
    });

    suite.test('同季同種子多次呼叫結果固定；換種子（換年）會有不同的波動', () => {
        const first = sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, BLADE, { seasonIndex: 1, seed: 'save|2026' });
        for (let i = 0; i < 5; i++) {
            assert.equals(first, sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, BLADE, { seasonIndex: 1, seed: 'save|2026' }));
        }
        const seen = new Set<number | null>();
        for (let year = 2000; year < 2020; year++) {
            seen.add(sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, BLADE, { seasonIndex: 1, seed: `save|${year}` }));
        }
        assert.equals(true, seen.size > 1);
    });

    suite.test('所有收購物品在各季、各種子下單價都是 ≥1 的整數、分級有效', () => {
        const bands = new Set(['high', 'low', 'normal']);
        for (const id of ALL_SELL_IDS) {
            for (let season = 0; season < 4; season++) {
                for (const seed of ['a', 'b', 'c']) {
                    const unit = sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, id, { seasonIndex: season, seed });
                    assert.equals(true, unit !== null && Number.isInteger(unit) && unit >= 1);
                }
            }
            assert.equals(true, bands.has(sellPriceBand(id, { seasonIndex: 0, seed: 'x' })));
        }
        assert.equals(null, sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, 'ITEM_NOT_IN_TABLE'));
    });

    // ── 出售面板列資料 ──

    suite.test('持有量為 0 或負數的列不能賣：兩個按鈕都關、全賣數量為 0', () => {
        for (const qty of [0, -2]) {
            const [line] = buildMarketSellLines([row({ qty })], t);
            assert.equals(false, line.canSellOne);
            assert.equals(false, line.canSellAll);
            assert.equals(0, line.sellAllQty);
        }
    });

    suite.test('持有 1 個：可賣，全賣數量為 1', () => {
        const [line] = buildMarketSellLines([row({ qty: 1 })], t);
        assert.equals(true, line.canSellOne);
        assert.equals(1, line.sellAllQty);
    });

    suite.test('清單為空時給空清單提示，有列時提示為空字串；行情分級對應正確 i18n key', () => {
        assert.equals('life.market_sell.empty', marketSellEmptyText([], t));
        assert.equals('', marketSellEmptyText([row({})], t));
        assert.equals('life.market_sell.band.high', bandTextKey('high'));
        assert.equals('life.market_sell.band.low', bandTextKey('low'));
        assert.equals('life.market_sell.band.normal', bandTextKey('normal'));
    });

    // ── 府庫總覽 ──

    suite.test('沒有應領薪武將：季數為無限、不標紅、人數 0、稅入 0', () => {
        const view = buildTreasurySummary({ treasuryGold: 0, payees: [], config: PAY_CONFIG, params: PAY_PARAMS });
        assert.equals(true, view !== null);
        if (!view) return;
        assert.equals(0, view.headcount);
        assert.equals(0, view.seasonGold);
        assert.equals(0, view.taxGold);
        assert.equals(Number.POSITIVE_INFINITY, view.seasonsCovered);
        assert.equals(false, view.lowTreasury);
    });

    suite.test('府庫黃金為 0 且有薪水武將：可支付 0 季，標紅', () => {
        const view = buildTreasurySummary({ treasuryGold: 0, payees: [{ rank: 3 }], config: PAY_CONFIG, params: PAY_PARAMS });
        assert.equals(true, view !== null);
        if (!view) return;
        assert.equals(0, view.seasonsCovered);
        assert.equals(true, view.lowTreasury);
    });

    suite.test('府庫季數等號邊界：剛好 lowTreasurySeasons 季不標紅，少 1 黃金就標紅', () => {
        const payees = [{ rank: 3 }];
        const perSeason = goldPayrollTotal(payees);
        const exact = buildTreasurySummary({ treasuryGold: perSeason * PAY_PARAMS.lowTreasurySeasons, payees, config: PAY_CONFIG, params: PAY_PARAMS });
        const short = buildTreasurySummary({ treasuryGold: perSeason * PAY_PARAMS.lowTreasurySeasons - 1, payees, config: PAY_CONFIG, params: PAY_PARAMS });
        assert.equals(true, exact !== null && short !== null);
        if (!exact || !short) return;
        assert.equals(PAY_PARAMS.lowTreasurySeasons, exact.seasonsCovered);
        assert.equals(false, exact.lowTreasury);
        assert.equals(PAY_PARAMS.lowTreasurySeasons - 1, short.seasonsCovered);
        assert.equals(true, short.lowTreasury);
    });

    suite.test('階級 0 或負數：薪水與糧草為 0，但仍計入人數', () => {
        const view = buildTreasurySummary({ treasuryGold: 100, payees: [{ rank: 0 }, { rank: -2 }], config: PAY_CONFIG, params: PAY_PARAMS });
        assert.equals(true, view !== null);
        if (!view) return;
        assert.equals(2, view.headcount);
        assert.equals(0, view.seasonGold);
        assert.equals(0, view.seasonGrain);
        assert.equals(salaryOfRank(0), 0);
    });

    // ── 欠薪參數與徽章 ──

    suite.test('參數 JSON 邊界：lowTreasurySeasons 可為 0；badgeMinArrears 為 0、負數、小數、字串、null、陣列都回 null', () => {
        assert.equals(0, parsePayrollStatusUiParams({ lowTreasurySeasons: 0, badgeMinArrears: 1 })?.lowTreasurySeasons ?? -1);
        assert.equals(null, parsePayrollStatusUiParams({ lowTreasurySeasons: 2, badgeMinArrears: 0 }));
        assert.equals(null, parsePayrollStatusUiParams({ lowTreasurySeasons: 2, badgeMinArrears: 1.5 }));
        assert.equals(null, parsePayrollStatusUiParams({ lowTreasurySeasons: -1, badgeMinArrears: 1 }));
        assert.equals(null, parsePayrollStatusUiParams({ lowTreasurySeasons: '2', badgeMinArrears: 1 }));
        assert.equals(null, parsePayrollStatusUiParams(null));
        assert.equals(null, parsePayrollStatusUiParams([]));
    });

    suite.test('欠薪為 0 時不顯示徽章，即使已警告或忠誠很低（沒欠就不是快離職）', () => {
        const view = arrearsBadgeView({ arrears: 0, warned: true, loyalty: 0 }, PAY_CONFIG, PAY_PARAMS);
        assert.equals(false, view.visible);
        assert.equals('owed', view.tone);
        assert.equals(0, view.arrears);
    });

    suite.test('欠薪負數或小數：先取整數下限，負數當 0；1.9 季仍算 1 季', () => {
        const neg = arrearsBadgeView({ arrears: -3, warned: false, loyalty: 50 }, PAY_CONFIG, PAY_PARAMS);
        assert.equals(0, neg.arrears);
        assert.equals(false, neg.visible);
        const frac = arrearsBadgeView({ arrears: 1.9, warned: false, loyalty: 50 }, PAY_CONFIG, PAY_PARAMS);
        assert.equals(1, frac.arrears);
        assert.equals(true, frac.visible);
    });

    suite.test('快離職等號邊界：忠誠剛好等於門檻且欠薪為 danger；高一點仍為 owed', () => {
        const atThreshold = arrearsBadgeView({ arrears: 1, warned: false, loyalty: PAY_CONFIG.departLoyaltyThreshold }, PAY_CONFIG, PAY_PARAMS);
        assert.equals('danger', atThreshold.tone);
        const above = arrearsBadgeView({ arrears: 1, warned: false, loyalty: PAY_CONFIG.departLoyaltyThreshold + 1 }, PAY_CONFIG, PAY_PARAMS);
        assert.equals('owed', above.tone);
    });

    suite.test('徽章顯示門檻與語氣互相獨立：欠薪未達 badgeMinArrears 時不顯示，但語氣仍依快離職判定', () => {
        const params: PayrollStatusUiParams = { lowTreasurySeasons: 2, badgeMinArrears: 3 };
        const view = arrearsBadgeView({ arrears: 2, warned: true, loyalty: 0 }, PAY_CONFIG, params);
        assert.equals(false, view.visible);
        assert.equals('danger', view.tone);
    });

    // ── 地點偶遇：rng 與空狀態 ──

    suite.test('rng 回傳超界值（0、接近 1、恰為 1）都不越界：0 取第一位，超界取最後一位', () => {
        const data: EncounterData = loadEncounterData();
        const loc = data.locations[0];
        const first = new LifeEncounterModel(data).encounter(loc.sceneId, () => 0);
        assert.equals(loc.pool[0], first?.generalId ?? '');
        const last = new LifeEncounterModel(data).encounter(loc.sceneId, () => 1);
        assert.equals(loc.pool[loc.pool.length - 1], last?.generalId ?? '');
    });

    suite.test('偶遇池為空的地點開偶遇回 null，不扣次數、不留待選', () => {
        const data = loadEncounterData();
        const loc = data.locations[0];
        const emptied: EncounterData = { ...data, locations: [{ ...loc, pool: [] }, ...data.locations.slice(1)] };
        const model = new LifeEncounterModel(emptied);
        const before = JSON.stringify(model.serialize());
        assert.equals(null, model.encounter(loc.sceneId, () => 0));
        assert.equals(before, JSON.stringify(model.serialize()));
        assert.equals(data.limits.perSeasonPerLocation, model.remainingAt(loc.sceneId));
        assert.equals(null, model.state.pending);
    });

    suite.test('未登記的地點開偶遇回 null，狀態完全不動（不扣次數、不留待選）', () => {
        const model = new LifeEncounterModel(loadEncounterData());
        const before = JSON.stringify(model.serialize());
        assert.equals(null, model.encounter('NO_SUCH_SCENE', () => 0));
        assert.equals('unknown', model.blockedReason('NO_SUCH_SCENE') ?? '');
        assert.equals(before, JSON.stringify(model.serialize()));
    });

    suite.test('沒有待選偶遇時選項結算回 null；同一偶遇只能結算一次', () => {
        const data = loadEncounterData();
        const model = new LifeEncounterModel(data);
        assert.equals(null, model.choose(data.locations[0].choices[0].id));
        const loc = data.locations[0];
        model.encounter(loc.sceneId, () => 0);
        assert.equals(true, model.choose(loc.choices[0].id) !== null);
        assert.equals(null, model.choose(loc.choices[0].id));
    });

    suite.test('serialize 回傳複本，外部改動不影響模型；建構時傳入的狀態也會被複製', () => {
        const data = loadEncounterData();
        const loc = data.locations[0];
        const input = emptyEncounterState();
        const model = new LifeEncounterModel(data, input);
        model.encounter(loc.sceneId, () => 0);
        const snap = model.serialize();
        snap.usedBySeason[loc.sceneId] = 99;
        assert.equals(1, model.serialize().usedBySeason[loc.sceneId] ?? -1);
        input.usedBySeason[loc.sceneId] = 42;
        assert.equals(1, model.serialize().usedBySeason[loc.sceneId] ?? -1);
        assert.equals(data.limits.perSeasonPerLocation - 1, model.remainingAt(loc.sceneId));
    });

    suite.test('換季時待選偶遇保留、次數重置；換季不會被同季或較早季覆蓋', () => {
        const data = loadEncounterData();
        const loc = data.locations[0];
        const model = new LifeEncounterModel(data);
        model.encounter(loc.sceneId, () => 0);
        assert.equals(true, model.onSeasonChange(1));
        assert.equals(data.limits.perSeasonPerLocation, model.remainingAt(loc.sceneId));
        assert.equals(true, model.state.pending !== null);
        assert.equals(false, model.onSeasonChange(1));
        assert.equals(false, model.onSeasonChange(0));
    });

    suite.test('用真實偶遇資料：每個地點都能開出一位在 pool 內的武將，且台詞與選項齊全', () => {
        const data = loadEncounterData();
        for (const loc of data.locations) {
            const model = new LifeEncounterModel(data);
            const view = model.encounter(loc.sceneId, () => 0.5);
            assert.equals(true, view !== null);
            if (!view) continue;
            assert.equals(true, loc.pool.includes(view.generalId));
            assert.equals(true, view.line.length > 0);
            assert.equals(true, view.choices.length >= 2);
        }
    });

    suite.test('{name} 替換：多處都換、沒有佔位符不變、名字含 $& 等特殊字元原樣保留', () => {
        assert.equals('甲與甲', fillEncounterName('{name}與{name}', '甲'));
        assert.equals('無佔位', fillEncounterName('無佔位', '甲'));
        assert.equals('$& $1 {x}', fillEncounterName('{name}', '$& $1 {x}'));
    });

    return suite;
}
