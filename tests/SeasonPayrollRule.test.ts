/**
 * SeasonPayrollRule — 季末發薪流程純函式測試（P23-E03，PROG-2-10633）
 *
 * 驗證：固定順序（食材轉糧草 → 市場入庫 → 發薪）、守恆（金總量不變；糧草增量＝食材數量×比率）、
 * 府庫不足欠薪扣忠誠與清貧旗標、糧草見底旗標、送禮／補發安撫、provisional 參數檔讀取。
 * 測試不經 run-cli.ts 註冊（由 X02 統一註冊）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { buildSaleDeltas, createEmptyWalletState } from '../assets/scripts/core/economy/EconomyWalletModel';
import {
    applyPayrollRelief,
    mergePayrollIntoSeasonSections,
    parseSeasonPayrollParams,
    runSeasonPayroll,
} from '../assets/scripts/core/economy/SeasonPayrollRule';
import type { PayrollFoodEntry, SeasonPayrollInput } from '../assets/scripts/core/economy/SeasonPayrollRule';
import type { EconomySaveSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const PARAMS = { unpaidLoyaltyPenalty: 2, reliefGiftLoyalty: 3 };
const RATE = 10;

function saleBatch(price: number, sellerId: string, buyerId: string, eventId: string) {
    const r = buildSaleDeltas({ eventId, buyerId, sellerId, price, timestamp: 1, treasuryShare: 0.8, itemLabel: '絹' });
    if (!r.ok) throw new Error('saleBatch refused');
    return r.batch;
}

function totalGold(state: EconomySaveSlice): number {
    return state.treasury.gold + Object.values(state.personalGold).reduce((a, b) => a + b, 0);
}

function withTreasury(gold: number, grain: number): EconomySaveSlice {
    return { treasury: { gold, grain }, personalGold: {} };
}

function baseInput(overrides: Partial<SeasonPayrollInput> = {}): SeasonPayrollInput {
    return {
        eventId: 'PAY-1',
        season: 4,
        timestamp: 100,
        state: withTreasury(300, 5),
        foodToGrainRate: RATE,
        food: [],
        marketBatches: [],
        roster: [
            { generalId: 'g1', salaryGold: 50 },
            { generalId: 'g2', salaryGold: 30 },
        ],
        params: PARAMS,
        ...overrides,
    };
}

export function createSeasonPayrollRuleSuite(): TestSuite {
    const suite = new TestSuite('SeasonPayrollRule (季末發薪流程 PROG-2-10633)');

    suite.test('順序：食材轉糧草 → 市場入庫 → 發薪；分錄 eventId 依此排列', () => {
        const food: PayrollFoodEntry[] = [{ product: { kind: 'food', itemId: 'rice' }, count: 2, policy: 'toGrain' }];
        const market = [saleBatch(10, 'seller', 'buyer', 'M-1')];
        const result = runSeasonPayroll(baseInput({ food, marketBatches: market, state: { treasury: { gold: 300, grain: 0 }, personalGold: { buyer: 100 } } }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        const ids = result.ledger.map((e) => e.eventId);
        const foodIdx = ids.findIndex((id) => id.includes(':food:'));
        const marketIdx = ids.findIndex((id) => id.startsWith('M-1'));
        const payIdx = ids.findIndex((id) => id.includes(':pay:'));
        assert.equals(true, foodIdx >= 0 && marketIdx > foodIdx && payIdx > marketIdx);
    });

    suite.test('守恆：金總量不變（無外部注入）；糧草增量＝食材數量×比率', () => {
        const food: PayrollFoodEntry[] = [{ product: { kind: 'food', itemId: 'rice' }, count: 3, policy: 'toGrain' }];
        const start: EconomySaveSlice = { treasury: { gold: 300, grain: 5 }, personalGold: { buyer: 40, seller: 0 } };
        const market = [saleBatch(20, 'seller', 'buyer', 'M-2')];
        const result = runSeasonPayroll(baseInput({ food, marketBatches: market, state: start }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(totalGold(start), totalGold(result.state));
        assert.equals(5 + 3 * RATE, result.state.treasury.grain);
        assert.equals(1, result.inventoryChanges.length);
        assert.equals(-3, result.inventoryChanges[0].count);
    });

    suite.test('食材 policy 為 list／keep 時不轉糧草，背包不扣', () => {
        const food: PayrollFoodEntry[] = [
            { product: { kind: 'food', itemId: 'rice' }, count: 3, policy: 'list' },
            { product: { kind: 'food', itemId: 'tea' }, count: 1, policy: 'keep' },
        ];
        const result = runSeasonPayroll(baseInput({ food, state: withTreasury(300, 5) }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(5, result.state.treasury.grain);
        assert.equals(0, result.inventoryChanges.length);
    });

    suite.test('市場分錄整批失敗即跳過：計數 marketFailures，狀態不被部分套用', () => {
        const bad = [saleBatch(500, 'seller', 'poor', 'M-3')];
        const result = runSeasonPayroll(baseInput({ marketBatches: bad, roster: [], state: withTreasury(300, 0) }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(1, result.marketFailures);
        assert.equals(300, result.state.treasury.gold);
        assert.equals(0, result.ledger.length);
    });

    suite.test('府庫足額：每位武將依名冊順序領薪，無欠薪、無旗標', () => {
        const result = runSeasonPayroll(baseInput({ state: withTreasury(100, 5) }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(20, result.state.treasury.gold);
        assert.equals(50, result.state.personalGold.g1);
        assert.equals(30, result.state.personalGold.g2);
        assert.equals(0, result.unpaid.length);
        assert.equals(0, result.loyaltyDeltas.length);
        assert.equals(false, result.flags.hardTimes);
    });

    suite.test('府庫黃金不足：後段武將欠薪扣忠誠、標記清貧共苦；前段已領薪者不受影響', () => {
        const result = runSeasonPayroll(baseInput({ state: withTreasury(60, 5) }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(50, result.state.personalGold.g1);
        assert.equals(undefined, result.state.personalGold.g2);
        assert.equals(10, result.state.treasury.gold);
        assert.equals(true, result.flags.hardTimes);
        assert.equals(1, result.unpaid.length);
        assert.equals('g2', result.unpaid[0].generalId);
        assert.equals(30, result.unpaid[0].owedGold);
        assert.equals(1, result.loyaltyDeltas.length);
        assert.equals(-PARAMS.unpaidLoyaltyPenalty, result.loyaltyDeltas[0].delta);
    });

    suite.test('糧草見底標記強制下架；有糧不標記', () => {
        const empty = runSeasonPayroll(baseInput({ state: withTreasury(300, 0), roster: [] }));
        const stocked = runSeasonPayroll(baseInput({ state: withTreasury(300, 1), roster: [] }));
        assert.equals(true, empty.ok && empty.flags.grainDepleted);
        assert.equals(true, stocked.ok && !stocked.flags.grainDepleted);
    });

    suite.test('參數或事件 ID 不合法即拒絕', () => {
        assert.equals(false, runSeasonPayroll(baseInput({ eventId: '' })).ok);
        assert.equals(false, runSeasonPayroll(baseInput({ foodToGrainRate: 0 })).ok);
        assert.equals(false, runSeasonPayroll(baseInput({ params: { unpaidLoyaltyPenalty: -1, reliefGiftLoyalty: 3 } })).ok);
    });

    suite.test('安撫（送禮）：消耗一件禮物、回復忠誠，欠薪保留，府庫與錢包不變', () => {
        const state = withTreasury(10, 0);
        const relief = applyPayrollRelief({
            eventId: 'R-1', timestamp: 1, state, unpaid: [{ generalId: 'g2', owedGold: 30, owedGrain: 0 }],
            generalId: 'g2', kind: 'gift', giftItemId: 'wine', params: PARAMS,
        });
        assert.equals(true, relief.ok);
        if (!relief.ok) return;
        assert.equals(PARAMS.reliefGiftLoyalty, relief.loyaltyDelta);
        assert.equals(-1, relief.inventoryChange!.count);
        assert.equals(1, relief.unpaid.length);
        assert.equals(10, relief.state.treasury.gold);
    });

    suite.test('安撫（補發）：府庫補付欠額、欠薪清除、回復扣掉的忠誠；府庫不足則拒絕且狀態不變', () => {
        const unpaid = [{ generalId: 'g2', owedGold: 30, owedGrain: 0 }];
        const ok = applyPayrollRelief({
            eventId: 'R-2', timestamp: 1, state: withTreasury(50, 0), unpaid, generalId: 'g2', kind: 'backpay', params: PARAMS,
        });
        assert.equals(true, ok.ok);
        if (!ok.ok) return;
        assert.equals(20, ok.state.treasury.gold);
        assert.equals(30, ok.state.personalGold.g2);
        assert.equals(0, ok.unpaid.length);
        assert.equals(totalGold(withTreasury(50, 0)), totalGold(ok.state));
        assert.equals(PARAMS.unpaidLoyaltyPenalty, ok.loyaltyDelta);

        const short = applyPayrollRelief({
            eventId: 'R-3', timestamp: 1, state: withTreasury(10, 0), unpaid, generalId: 'g2', kind: 'backpay', params: PARAMS,
        });
        assert.equals(false, short.ok);
    });

    suite.test('安撫對象不在欠薪名單即拒絕', () => {
        const r = applyPayrollRelief({
            eventId: 'R-4', timestamp: 1, state: withTreasury(10, 0), unpaid: [], generalId: 'g9', kind: 'gift', giftItemId: 'wine', params: PARAMS,
        });
        assert.equals(false, r.ok);
    });

    suite.test('provisional 參數檔可讀取；缺欄位或非正整數拒絕', () => {
        const file = path.resolve(__dirname, '../assets/resources/data/season-payroll.provisional.json');
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.equals(true, raw.provisional === true);
        // 12/06 使用者裁決：欠薪每次扣 2 點忠誠
        assert.equals(2, raw.unpaidLoyaltyPenalty);
        assert.equals(true, parseSeasonPayrollParams(raw) !== null);
        assert.equals(null, parseSeasonPayrollParams({ unpaidLoyaltyPenalty: 2 }));
        assert.equals(null, parseSeasonPayrollParams({ unpaidLoyaltyPenalty: 1.5, reliefGiftLoyalty: 3 }));
    });

    suite.test('季報併入：發薪行併進「本季行動」區段；沒有該區段時新建；沒有行時不變', () => {
        const base = [{ id: 'population' as const, title: '人口與民心', lines: ['人口 +1'] }];
        const merged = mergePayrollIntoSeasonSections(base, ['府庫發薪 −10 金']);
        assert.equals(2, merged.length);
        assert.equals('actions', merged[0].id);
        assert.equals('本季行動', merged[0].title);
        assert.equals('府庫發薪 −10 金', merged[0].lines[0]);
        const withActions = [{ id: 'actions' as const, title: '本季行動', lines: ['派任務'] }];
        assert.equals(2, mergePayrollIntoSeasonSections(withActions, ['發薪']).find((s) => s.id === 'actions')?.lines.length ?? 0);
        assert.equals(1, mergePayrollIntoSeasonSections(base, []).length);
    });

    suite.test('空存檔發薪：無武將、無食材，狀態與輸入相同', () => {
        const start = createEmptyWalletState();
        const result = runSeasonPayroll(baseInput({ state: start, roster: [] }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(0, result.state.treasury.gold);
        assert.equals(0, result.ledger.length);
    });

    suite.test('糧草薪水由府庫消耗（consumption）：糧草扣減＝糧薪總和，武將不得糧草，金總量守恆', () => {
        const start: EconomySaveSlice = { treasury: { gold: 300, grain: 100 }, personalGold: {} };
        const result = runSeasonPayroll(baseInput({
            state: start,
            roster: [{ generalId: 'g1', salaryGold: 50, salaryGrain: 20 }, { generalId: 'g2', salaryGold: 30, salaryGrain: 5 }],
        }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(100 - 25, result.state.treasury.grain);
        assert.equals(300 - 80, result.state.treasury.gold);
        assert.equals(50, result.state.personalGold.g1);
        assert.equals(30, result.state.personalGold.g2);
        assert.equals(totalGold(start), totalGold(result.state));
        assert.equals(2, result.ledger.filter((e) => e.consumption === 'grain-salary').length);
        assert.equals(0, result.unpaid.length);
    });

    suite.test('糧草剛好足夠：全額領到、糧草歸零並標記強制下架、無欠薪', () => {
        const result = runSeasonPayroll(baseInput({
            state: withTreasury(300, 20),
            roster: [{ generalId: 'g1', salaryGold: 50, salaryGrain: 20 }],
        }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(0, result.state.treasury.grain);
        assert.equals(50, result.state.personalGold.g1);
        assert.equals(true, result.flags.grainDepleted);
        assert.equals(false, result.flags.hardTimes);
        assert.equals(0, result.unpaid.length);
    });

    suite.test('糧草不足：整筆欠薪（黃金也不扣）、記 owedGold＋owedGrain、扣忠誠、清貧旗標；前段已領者不受影響', () => {
        const start = withTreasury(300, 19);
        const result = runSeasonPayroll(baseInput({
            state: start,
            roster: [
                { generalId: 'g1', salaryGold: 50, salaryGrain: 10 },
                { generalId: 'g2', salaryGold: 30, salaryGrain: 10 },
            ],
        }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(50, result.state.personalGold.g1);
        assert.equals(undefined, result.state.personalGold.g2);
        assert.equals(300 - 50, result.state.treasury.gold);
        assert.equals(19 - 10, result.state.treasury.grain);
        assert.equals(true, result.flags.hardTimes);
        assert.equals(1, result.unpaid.length);
        assert.equals(30, result.unpaid[0].owedGold);
        assert.equals(10, result.unpaid[0].owedGrain);
        assert.equals(-PARAMS.unpaidLoyaltyPenalty, result.loyaltyDeltas[0].delta);
        assert.equals(totalGold(start), totalGold(result.state));
    });

    suite.test('補發：府庫同時補付黃金與糧草，欠薪清除；糧草不足時拒絕且狀態不變', () => {
        const unpaid = [{ generalId: 'g2', owedGold: 30, owedGrain: 10 }];
        const ok = applyPayrollRelief({
            eventId: 'R-G1', timestamp: 1, state: { treasury: { gold: 50, grain: 10 }, personalGold: {} },
            unpaid, generalId: 'g2', kind: 'backpay', params: PARAMS,
        });
        assert.equals(true, ok.ok);
        if (!ok.ok) return;
        assert.equals(20, ok.state.treasury.gold);
        assert.equals(0, ok.state.treasury.grain);
        assert.equals(30, ok.state.personalGold.g2);
        assert.equals(0, ok.unpaid.length);

        const short = applyPayrollRelief({
            eventId: 'R-G2', timestamp: 1, state: { treasury: { gold: 50, grain: 9 }, personalGold: {} },
            unpaid, generalId: 'g2', kind: 'backpay', params: PARAMS,
        });
        assert.equals(false, short.ok);
    });

    suite.test('舊存檔缺欄位：名冊無 salaryGrain 視為 0（不扣糧）；欠薪紀錄缺 owedGrain 補發只付黃金', () => {
        const start = withTreasury(100, 5);
        const result = runSeasonPayroll(baseInput({ state: start, roster: [{ generalId: 'g1', salaryGold: 50 }] }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(5, result.state.treasury.grain);
        assert.equals(50, result.state.treasury.gold);
        assert.equals(50, result.state.personalGold.g1);
        assert.equals(0, result.ledger.filter((e) => e.consumption !== undefined).length);

        const legacy = [{ generalId: 'g2', owedGold: 30 } as unknown as { generalId: string; owedGold: number; owedGrain: number }];
        const relief = applyPayrollRelief({
            eventId: 'R-LEG', timestamp: 1, state: withTreasury(50, 0), unpaid: legacy, generalId: 'g2', kind: 'backpay', params: PARAMS,
        });
        assert.equals(true, relief.ok);
        if (!relief.ok) return;
        assert.equals(20, relief.state.treasury.gold);
        assert.equals(0, relief.state.treasury.grain);
        assert.equals(30, relief.state.personalGold.g2);
    });

    suite.test('逐項糧草值（PROG-2-10923）：食材有 grainRate 時用品目值，無則退回全域比率', () => {
        const food: PayrollFoodEntry[] = [
            { product: { kind: 'food', itemId: 'cooking_brew' }, count: 2, policy: 'toGrain', grainRate: 18 },
            { product: { kind: 'food', itemId: 'rice' }, count: 3, policy: 'toGrain' },
        ];
        const start = withTreasury(300, 0);
        const result = runSeasonPayroll(baseInput({ food, state: start, roster: [] }));
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(2 * 18 + 3 * RATE, result.state.treasury.grain);
        assert.equals(totalGold(start), totalGold(result.state));
    });

    return suite;
}
