/**
 * 生活經濟「整季端到端守恆」模擬（PROG-2-10952）
 *
 * 無畫面、不建 GameSession：以既有純函式串起一整季的流程，連續跑 8 季，每季驗證：
 *   成品上架（createListing）→ 食材換糧（convertFoodToGrain）→ NPC 季末採購（planNpcMarketPurchases／settleNpcMarketPurchases）
 *   → 季末發薪（settleSeasonPayroll，欠薪扣忠誠）→ 武將互市（sellMarketListing，80/20 分帳）
 *
 * 守恆斷言（每季）：
 *   - 黃金總量變化 ＝ 商業稅 + NPC 外部注入（其餘皆為內部轉移）
 *   - 糧草變化 ＝ 食材換糧增量 − 實際發出的糧薪
 *   - 成品總量（背包＋未成交掛單）變化 ＝ 生產 − 食材消耗
 *   - 無負數餘額、無負數庫存、府庫不為負
 *   - 掛單不重複成交（已成交者再賣必拒絕）、成交分帳精確（府庫 round(價×八成)、賣家拿剩餘）
 *   - 欠薪武將每季只扣一次忠誠（扣款量 = unpaidLoyaltyPenalty）；欠薪者錢包不入帳薪水
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    applyWalletDeltas,
    convertFoodToGrain,
    parseEconomyWalletParams,
    type EconomyWalletParams,
} from '../assets/scripts/core/economy/EconomyWalletModel';
import {
    goldPayrollTotal,
    parseSeasonPayrollConfig,
    settleSeasonPayroll,
    startingTreasuryGold,
    type PayrollPerson,
    type SeasonPayrollConfig,
} from '../assets/scripts/core/economy/SeasonPayrollRule';
import { createListing } from '../assets/scripts/core/economy/MarketListingModel';
import { sellMarketListing } from '../assets/scripts/core/economy/MarketListingStore';
import {
    parseNpcMarketBuyParams,
    planNpcMarketPurchases,
    type NpcMarketBuyParams,
} from '../assets/scripts/core/economy/NpcMarketBuyer';
import { settleNpcMarketPurchases } from '../assets/scripts/core/economy/NpcMarketSettlement';
import { salaryOfRank } from '../assets/scripts/core/systems/GeneralSalary';
import type { EconomySaveSlice, MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const DATA_DIR = path.resolve(__dirname, '../assets/resources/data');
const SEASONS = 8;
const GENERALS = ['g1', 'g2', 'g3', 'g4', 'g5'];
const RANKS: Record<string, number> = { g1: 1, g2: 2, g3: 3, g4: 4, g5: 5 };
const ITEMS = ['fish_meat', 'herb', 'silk'];
const RICE = 'rice';

function readData(name: string): unknown {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8'));
}

interface Scenario {
    label: string;
    /** full：府庫開局給足四季薪水；lean：只給一季薪水。 */
    startGold: 'full' | 'lean';
    taxPercent: number;
    startFood: number;
}

const SCENARIOS: Scenario[] = [
    { label: '充裕（開局四季薪水、商業稅 110%）', startGold: 'full', taxPercent: 110, startFood: 200 },
    { label: '枯竭（開局一季薪水、無商業稅、糧草少）', startGold: 'lean', taxPercent: 0, startFood: 30 },
];

type Inv = Record<string, Record<string, number>>;

interface Sim {
    econ: EconomySaveSlice;
    food: number;
    listings: MarketListing[];
    inv: Inv;
    people: PayrollPerson[];
    produced: Record<string, number>;
    consumedRice: number;
    unpaidSeasons: number;
    settledSales: number;
}

function addInv(inv: Inv, holder: string, item: string, n: number): void {
    inv[holder] = inv[holder] ?? {};
    inv[holder][item] = (inv[holder][item] ?? 0) + n;
}

function takeInv(inv: Inv, holder: string, item: string, n: number): boolean {
    const have = inv[holder]?.[item] ?? 0;
    if (have < n) return false;
    inv[holder][item] = have - n;
    return true;
}

function itemTotal(sim: Sim, item: string): number {
    let total = 0;
    for (const holder of Object.keys(sim.inv)) total += sim.inv[holder][item] ?? 0;
    for (const l of sim.listings) if (l.settledAt === null && l.itemId === item) total += l.count;
    return total;
}

function goldTotal(econ: EconomySaveSlice): number {
    return econ.treasury.gold + Object.values(econ.personalGold).reduce((a, b) => a + b, 0);
}

function assertNonNegative(sim: Sim, season: number): void {
    assert.isTrue(sim.econ.treasury.gold >= 0, `第 ${season} 季府庫黃金為負`);
    assert.isTrue(sim.food >= 0, `第 ${season} 季糧草為負`);
    for (const [id, gold] of Object.entries(sim.econ.personalGold)) {
        assert.isTrue(gold >= 0, `第 ${season} 季 ${id} 錢包為負`);
    }
    for (const holder of Object.keys(sim.inv)) {
        for (const [item, count] of Object.entries(sim.inv[holder])) {
            assert.isTrue(count >= 0, `第 ${season} 季 ${holder} 的 ${item} 庫存為負`);
        }
    }
}

async function runScenario(sc: Scenario): Promise<void> {
    const base = parseSeasonPayrollConfig(readData('season-payroll.provisional.json'));
    assert.isTrue(base !== null, '季末發薪參數檔讀取失敗');
    const cfg: SeasonPayrollConfig = { ...(base as SeasonPayrollConfig), commerceTaxPercent: sc.taxPercent };
    const walletParams: EconomyWalletParams | null = parseEconomyWalletParams(readData('economy-wallet.provisional.json'));
    assert.isTrue(walletParams !== null, '經濟錢包參數檔讀取失敗');
    const npcParams: NpcMarketBuyParams = parseNpcMarketBuyParams(readData('npc-market-buyer.provisional.json'));
    const params = walletParams as EconomyWalletParams;
    const npcId = npcParams.buyerId;

    const people: PayrollPerson[] = GENERALS.map((id) => ({
        id,
        name: id,
        rank: RANKS[id],
        canDesert: true,
        isGacha: false,
        loyalty: 50,
        arrears: 0,
        warned: false,
    }));
    const startGold = sc.startGold === 'full'
        ? startingTreasuryGold(people, cfg)
        : goldPayrollTotal(people);

    const sim: Sim = {
        econ: { treasury: { gold: startGold, grain: 0 }, personalGold: {} },
        food: sc.startFood,
        listings: [],
        inv: {},
        people,
        produced: {},
        consumedRice: 0,
        unpaidSeasons: 0,
        settledSales: 0,
    };

    let npcBoughtTotal = 0;
    /** 武將互市收的市場交易稅（5%，回收＝自黃金總量移除，不入任何帳戶）累計 */
    let marketTaxTotal = 0;
    for (let season = 1; season <= SEASONS; season++) {
        const tag = `[${sc.label}] 第 ${season} 季`;
        const goldBefore = goldTotal(sim.econ);
        const marketTaxAtSeasonStart = marketTaxTotal;
        const foodBefore = sim.food;
        const itemsBefore: Record<string, number> = {};
        for (const item of [...ITEMS, RICE]) itemsBefore[item] = itemTotal(sim, item);

        // ① 生產：每位武將產出一項輪替成品＋一份食材（米）
        for (const [gi, g] of GENERALS.entries()) {
            const item = ITEMS[(gi + season) % ITEMS.length];
            addInv(sim.inv, g, item, 2);
            addInv(sim.inv, g, RICE, 1);
            sim.produced[item] = (sim.produced[item] ?? 0) + 2;
            sim.produced[RICE] = (sim.produced[RICE] ?? 0) + 1;
        }

        // ② 成品上架：每位武將把一件輪替成品掛上市場（自背包扣入掛單）
        for (const [gi, g] of GENERALS.entries()) {
            const item = ITEMS[(gi + season) % ITEMS.length];
            if (!takeInv(sim.inv, g, item, 1)) continue;
            const made = createListing({
                id: `${g}:${item}:s${season}`,
                sellerId: g,
                itemId: item,
                count: 1,
                unitPriceGold: 10 + gi * 5,
                createdSeason: season,
            });
            assert.isTrue(made.ok, `${tag} 掛單建立失敗`);
            if (made.ok) sim.listings.push(made.listing);
        }

        // ③ 季末 NPC 採購：外部注入（特產 NPC）→ 經 market.list.sell 成交（80/20 分帳）
        const npcPlan = planNpcMarketPurchases(sim.listings, npcParams, {
            citizenCount: npcParams.defaultCitizenCount,
            priceFactor: npcParams.priceFactor,
        });
        const npcResult = await settleNpcMarketPurchases({
            api: {
                cmd: async (_name: string, args: Record<string, unknown>) => {
                    const listingId = String(args.listingId);
                    const target = sim.listings.find((l) => l.id === listingId);
                    const res = sellMarketListing({
                        listings: sim.listings,
                        economy: sim.econ,
                        params,
                        listingId,
                        buyerId: String(args.buyerId),
                        settledSeason: season,
                        eventId: String(args.eventId),
                        timestamp: Number(args.timestamp),
                    });
                    if (!res.ok || !target) return { ok: false };
                    sim.listings = res.listings;
                    sim.econ = res.economy;
                    addInv(sim.inv, npcId, target.itemId, target.count);
                    sim.settledSales += 1;
                    assert.equals(Math.round(res.price * params.saleTreasuryShare), res.treasuryPart, `${tag} NPC 成交府庫分成不精確`);
                    return { ok: true };
                },
            },
            buyerId: npcId,
            season,
            timestamp: season * 100 + 1,
            purchases: npcPlan.purchases,
            economy: () => sim.econ,
            setEconomy: (next) => { sim.econ = next; },
        });
        const npcGold = npcResult.gold;
        npcBoughtTotal += npcResult.bought;
        assert.equals(npcPlan.purchases.length, npcResult.bought + npcResult.failed.length, `${tag} NPC 採購筆數對不上`);

        // ④ 食材換糧（每位武將把一份米換糧草入府庫；扣背包、糧草增量＝數量×比率）
        let foodGained = 0;
        for (const g of GENERALS) {
            if (!takeInv(sim.inv, g, RICE, 1)) continue;
            sim.consumedRice += 1;
            const conv = convertFoodToGrain({
                eventId: `food:${season}:${g}`,
                product: { kind: 'food', itemId: RICE },
                count: 1,
                rate: params.foodToGrainRatePerUnit,
                timestamp: season * 100 + 2,
            });
            assert.isTrue('batch' in conv, `${tag} 食材換糧被拒`);
            if (!('batch' in conv)) continue;
            const applied = applyWalletDeltas(
                { treasury: { gold: sim.econ.treasury.gold, grain: sim.food }, personalGold: sim.econ.personalGold },
                conv.batch,
            );
            assert.isTrue(applied.ok, `${tag} 食材換糧分錄套用失敗`);
            if (!applied.ok) continue;
            sim.food = applied.state.treasury.grain;
            foodGained += conv.grainGained;
        }

        // ⑤ 季末發薪（府庫黃金＋糧草；欠薪扣忠誠；商業稅入府庫）
        const personalBeforePay = { ...sim.econ.personalGold };
        const goldBeforePay = goldTotal(sim.econ);
        const payroll = settleSeasonPayroll({
            eventId: `pay:${season}`,
            season,
            timestamp: season * 100 + 3,
            economy: sim.econ,
            food: sim.food,
            people: sim.people,
            config: cfg,
            rollOf: () => 0.99,
        });
        const taxGold = payroll.taxGold;
        const unpaidIds = payroll.unpaid.map((u) => u.id);
        if (unpaidIds.length > 0) sim.unpaidSeasons += 1;

        // 欠薪忠誠：每位欠薪者恰好一筆、扣款量＝unpaidLoyaltyPenalty，不重複、不漏扣
        const loyaltyIds = payroll.loyaltyDeltas.map((d) => d.id);
        assert.equals(new Set(loyaltyIds).size, loyaltyIds.length, `${tag} 忠誠扣款有重複武將`);
        assert.equals(unpaidIds.length, loyaltyIds.length, `${tag} 忠誠扣款筆數與欠薪人數不符`);
        for (const id of unpaidIds) {
            const d = payroll.loyaltyDeltas.find((x) => x.id === id);
            assert.equals(-cfg.unpaidLoyaltyPenalty, d?.delta ?? 0, `${tag} ${id} 欠薪扣忠誠量不是 -${cfg.unpaidLoyaltyPenalty}`);
        }

        // 錢包：欠薪者不入帳；有薪者入帳恰為 salaryOfRank
        for (const p of sim.people) {
            const before = personalBeforePay[p.id] ?? 0;
            const after = payroll.economy.personalGold[p.id] ?? 0;
            const expected = unpaidIds.includes(p.id) ? 0 : salaryOfRank(p.rank);
            assert.equals(expected, after - before, `${tag} ${p.id} 薪水入帳不符`);
        }

        // 套回狀態：忠誠、欠薪季數、警告
        sim.econ = payroll.economy;
        sim.food = payroll.food;
        for (const p of sim.people) {
            const d = payroll.loyaltyDeltas.find((x) => x.id === p.id);
            if (d) p.loyalty += d.delta;
            p.arrears = payroll.arrears[p.id] ?? 0;
            p.warned = payroll.warnedNow.includes(p.id);
        }

        // 糧草守恆：本季糧草變化 ＝ 換糧增量 − 實際發出的糧薪（paidGrain）
        assert.equals(foodGained - payroll.paidGrain, sim.food - foodBefore, `${tag} 糧草守恆失敗`);
        // 黃金守恆（發薪前）：發薪本身只做內部轉移＋商業稅外部注入
        assert.equals(goldBeforePay + taxGold, goldTotal(sim.econ), `${tag} 發薪後黃金守恆失敗`);

        // ⑥ 武將互市：每張未成交掛單由下一位武將買下（80/20 分帳），同一掛單再買必拒
        const snapshot = sim.listings.filter((l) => l.settledAt === null).map((l) => ({ ...l }));
        for (const [n, lst] of snapshot.entries()) {
            const idx = GENERALS.indexOf(lst.sellerId);
            const buyer = GENERALS[(idx + 1 + season) % GENERALS.length];
            if (buyer === lst.sellerId) continue;
            const eventId = `trade:${season}:${lst.id}`;
            const ts = season * 100 + 4 + n / 1000;
            const res = sellMarketListing({
                listings: sim.listings,
                economy: sim.econ,
                params,
                listingId: lst.id,
                buyerId: buyer,
                settledSeason: season,
                eventId,
                timestamp: ts,
            });
            if (!res.ok) continue;
            const price = lst.count * lst.unitPriceGold;
            assert.equals(price, res.price, `${tag} 成交價不等於數量×單價`);
            // 算法：稅 = round(價 × 稅率)（回收）；淨額 = 價 − 稅，府庫 = round(淨額 × 分成)，賣方 = 淨額 − 府庫
            const taxRate = params.marketTaxRate ?? 0;
            const expectTax = Math.round(price * taxRate);
            const expectTreasury = Math.round((price - expectTax) * params.saleTreasuryShare);
            assert.equals(expectTax, res.taxPart, `${tag} 交易稅不精確`);
            assert.equals(expectTreasury, res.treasuryPart, `${tag} 府庫分成不精確`);
            assert.equals(price - res.taxPart - res.treasuryPart, res.sellerPart, `${tag} 賣方分成不精確`);
            marketTaxTotal += res.taxPart;
            sim.listings = res.listings;
            sim.econ = res.economy;
            addInv(sim.inv, buyer, lst.itemId, lst.count);
            sim.settledSales += 1;
            const again = sellMarketListing({
                listings: sim.listings,
                economy: sim.econ,
                params,
                listingId: lst.id,
                buyerId: buyer,
                settledSeason: season,
                eventId: `${eventId}:again`,
                timestamp: ts,
            });
            assert.equals(false, again.ok, `${tag} 已成交掛單 ${lst.id} 被重複成交`);
        }

        // 掛單：每筆已成交掛單只有一個 settledAt、買家不是賣家、ID 不重複
        const settled = sim.listings.filter((l) => l.settledAt !== null);
        assert.equals(new Set(sim.listings.map((l) => l.id)).size, sim.listings.length, `${tag} 掛單 ID 重複`);
        for (const l of settled) {
            assert.isTrue(l.buyerId !== null && l.buyerId !== l.sellerId, `${tag} 掛單 ${l.id} 買賣方異常`);
        }
        assert.equals(sim.settledSales, settled.length, `${tag} 成交計數與已成交掛單數不符`);

        // 全局守恆（整季）：黃金變化 ＝ 商業稅 + NPC 外部注入；內部互市不改總量
        // 交易稅是已記錄的回收（消耗），整季黃金變化要減掉它
        const seasonMarketTax = marketTaxTotal - marketTaxAtSeasonStart;
        assert.equals(taxGold + npcGold - seasonMarketTax, goldTotal(sim.econ) - goldBefore, `${tag} 整季黃金守恆失敗（外部注入與回收對不上）`);
        // 成品守恆（背包＋未成交掛單）：本季生產 2 件輪替成品（無消耗）；米生產 1 份/武將，換糧消耗 ＝ foodGained ÷ 比率
        const convertedRice = foodGained / params.foodToGrainRatePerUnit;
        assert.equals(GENERALS.length - convertedRice, itemTotal(sim, RICE) - itemsBefore[RICE], `${tag} 米的守恆失敗`);
        const itemRise = ITEMS.reduce((sum, item) => sum + (itemTotal(sim, item) - itemsBefore[item]), 0);
        assert.equals(GENERALS.length * 2, itemRise, `${tag} 輪替成品守恆失敗`);

        assertNonNegative(sim, season);
    }

    assert.isTrue(sim.settledSales > 0, `[${sc.label}] 整段沒有任何成交，守恆測試失去鑑別力`);
    assert.isTrue(npcBoughtTotal > 0, `[${sc.label}] 整段 NPC 採購為 0，外部注入路徑未被涵蓋`);
    if (sc.startGold === 'lean') {
        assert.isTrue(sim.unpaidSeasons > 0, `[${sc.label}] 枯竭情境應出現欠薪，實際為 0 季（測試失去鑑別力）`);
    }

    // 整段模擬的收尾斷言
    const totalProduced = Object.values(sim.produced).reduce((a, b) => a + b, 0);
    const totalNow = [...ITEMS, RICE].reduce((sum, item) => sum + itemTotal(sim, item), 0);
    assert.equals(totalProduced - sim.consumedRice, totalNow, `[${sc.label}] 整段成品守恆失敗`);
}

export function createLifeEconomySeasonE2ESuite(): TestSuite {
    const suite = new TestSuite('生活經濟整季端到端守恆（PROG-2-10952）');

    suite.test('充裕情境：八季黃金／糧草／成品守恆，無負數、無重複成交、分帳精確', async () => {
        await runScenario(SCENARIOS[0]);
    });

    suite.test('枯竭情境：八季守恆成立，且確實出現欠薪（欠薪扣忠誠只扣一次）', async () => {
        await runScenario(SCENARIOS[1]);
    });

    return suite;
}
