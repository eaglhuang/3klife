/**
 * SeasonPayrollRule — 季末發薪流程純函式（P23-E03，PROG-2-10633）
 *
 * 固定順序：① 食材轉糧草 → ② 市場成交入庫 → ③ 府庫發黃金薪水給每位武將。
 * - 所有帳目只經 EconomyWalletModel（convertFoodToGrain／applyWalletDeltas），守恆以 applyWalletDeltas 保證。
 * - 府庫黃金不足：該武將欠薪，扣少量忠誠（回傳 loyaltyDeltas，由呼叫端經既有忠誠介面套用），
 *   並標記「清貧共苦」旗標；糧草見底標記「強制下架」旗標。
 * - 本模組不直接改他系統內部狀態；背包扣除、忠誠變動、事件發送皆由呼叫端依回傳值執行。
 * - 所有數值 provisional（見 assets/resources/data/season-payroll.provisional.json）。
 * - 糧草薪水：E01 帳本尚無「消耗」分類，糧草配給本卡不扣減，僅以 grainDepleted 旗標表達；待 PM 裁決後補。
 */
import { applyWalletDeltas, convertFoodToGrain } from './EconomyWalletModel';
import type { FoodProduct, WalletDelta } from './EconomyWalletModel';
import type { EconomySaveSlice } from '../shared-base/SharedBaseTypes';

/** 季末發薪參數（provisional）。 */
export interface SeasonPayrollParams {
    /** 欠薪每位武將扣的忠誠（正整數）。 */
    unpaidLoyaltyPenalty: number;
    /** 送禮安撫回復的忠誠（正整數）。 */
    reliefGiftLoyalty: number;
}

/** 食物成品處置：toGrain＝換糧草；list／keep＝本卡不處理（上架由市場卡、保留由背包）。 */
export interface PayrollFoodEntry {
    product: FoodProduct;
    count: number;
    policy: 'toGrain' | 'list' | 'keep';
}

export interface PayrollRosterEntry {
    generalId: string;
    /** 本季應發黃金薪水（金，正整數；0 表示無薪）。 */
    salaryGold: number;
}

export interface SeasonPayrollInput {
    eventId: string;
    season: number;
    timestamp: number;
    state: EconomySaveSlice;
    /** 食物兌換糧草比率（每單位成品 → 糧草），取自 EconomyWalletParams。 */
    foodToGrainRate: number;
    food: readonly PayrollFoodEntry[];
    /** 本季已撮合完成的掛單分錄（每筆掛單一組，由 E02 matchListing 產生）。 */
    marketBatches: readonly (readonly WalletDelta[])[];
    roster: readonly PayrollRosterEntry[];
    params: SeasonPayrollParams;
}

export interface PayrollUnpaid {
    generalId: string;
    owedGold: number;
}

export interface PayrollLoyaltyDelta {
    generalId: string;
    delta: number;
    reason: string;
}

export interface PayrollFlags {
    /** 清貧共苦：府庫黃金不足以發足薪水。 */
    hardTimes: boolean;
    /** 強制下架：糧草見底（治理層據此下架食物供應）。 */
    grainDepleted: boolean;
}

export interface SeasonPayrollSuccess {
    ok: true;
    state: EconomySaveSlice;
    /** 背包應扣除的成品（由呼叫端經 IInventoryPort 扣除）。 */
    inventoryChanges: { itemId: string; count: number }[];
    /** 本次實際套用的全部分錄（供事件紀錄與守恆斷言）。 */
    ledger: WalletDelta[];
    flags: PayrollFlags;
    unpaid: PayrollUnpaid[];
    loyaltyDeltas: PayrollLoyaltyDelta[];
    /** 套用失敗的掛單數（失敗者整筆不套用，狀態不變）。 */
    marketFailures: number;
}

export type SeasonPayrollResult = SeasonPayrollSuccess | { ok: false; reason: string };

function isPositiveInt(n: unknown): n is number {
    return typeof n === 'number' && Number.isInteger(n) && n > 0;
}

/** 讀取發薪參數；缺欄位或非正整數即拒絕（回傳 null）。 */
export function parseSeasonPayrollParams(raw: unknown): SeasonPayrollParams | null {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw as Partial<Record<keyof SeasonPayrollParams, unknown>>;
    if (!isPositiveInt(src.unpaidLoyaltyPenalty) || !isPositiveInt(src.reliefGiftLoyalty)) return null;
    return { unpaidLoyaltyPenalty: src.unpaidLoyaltyPenalty, reliefGiftLoyalty: src.reliefGiftLoyalty };
}

/** 季末發薪主流程：固定順序執行，任一步驟的分錄整批失敗即跳過該步（不寫入部分結果）。 */
export function runSeasonPayroll(input: SeasonPayrollInput): SeasonPayrollResult {
    if (!input.eventId) return { ok: false, reason: 'missing-event-id' };
    if (!isPositiveInt(input.foodToGrainRate)) return { ok: false, reason: 'bad-params' };
    if (!isPositiveInt(input.params.unpaidLoyaltyPenalty) || !isPositiveInt(input.params.reliefGiftLoyalty)) {
        return { ok: false, reason: 'bad-params' };
    }

    let state = input.state;
    const ledger: WalletDelta[] = [];
    const inventoryChanges: { itemId: string; count: number }[] = [];
    let marketFailures = 0;

    // ① 食材轉糧草
    input.food.forEach((entry, i) => {
        if (entry.policy !== 'toGrain') return;
        const conv = convertFoodToGrain({
            eventId: `${input.eventId}:food:${i}`,
            product: entry.product,
            count: entry.count,
            rate: input.foodToGrainRate,
            timestamp: input.timestamp,
        });
        if (!('batch' in conv)) return;
        const applied = applyWalletDeltas(state, conv.batch);
        if (!applied.ok) return;
        state = applied.state;
        ledger.push(...applied.ledger);
        inventoryChanges.push({ ...conv.inventoryChange });
    });

    // ② 市場成交入庫
    for (const batch of input.marketBatches) {
        const applied = applyWalletDeltas(state, batch);
        if (!applied.ok) {
            marketFailures++;
            continue;
        }
        state = applied.state;
        ledger.push(...applied.ledger);
    }

    // ③ 府庫發黃金薪水給每位武將（依名冊順序；府庫不足者欠薪）
    const unpaid: PayrollUnpaid[] = [];
    const loyaltyDeltas: PayrollLoyaltyDelta[] = [];
    let hardTimes = false;
    for (const entry of input.roster) {
        if (!isPositiveInt(entry.salaryGold)) continue;
        const pay: WalletDelta[] = [
            { eventId: `${input.eventId}:pay:${entry.generalId}`, account: { kind: 'treasury' }, currency: 'gold', delta: -entry.salaryGold, reason: `季末薪水發放：${entry.generalId}`, timestamp: input.timestamp },
            { eventId: `${input.eventId}:pay:${entry.generalId}`, account: { kind: 'personal', generalId: entry.generalId }, currency: 'gold', delta: entry.salaryGold, reason: `季末薪水入帳：${entry.generalId}`, timestamp: input.timestamp },
        ];
        const applied = applyWalletDeltas(state, pay);
        if (!applied.ok) {
            hardTimes = true;
            unpaid.push({ generalId: entry.generalId, owedGold: entry.salaryGold });
            loyaltyDeltas.push({ generalId: entry.generalId, delta: -input.params.unpaidLoyaltyPenalty, reason: '季末欠薪' });
            continue;
        }
        state = applied.state;
        ledger.push(...applied.ledger);
    }

    const grainDepleted = state.treasury.grain <= 0;

    return {
        ok: true,
        state,
        inventoryChanges,
        ledger,
        flags: { hardTimes, grainDepleted },
        unpaid,
        loyaltyDeltas,
        marketFailures,
    };
}

export type PayrollReliefKind = 'gift' | 'backpay';

export interface PayrollReliefInput {
    eventId: string;
    timestamp: number;
    state: EconomySaveSlice;
    unpaid: readonly PayrollUnpaid[];
    generalId: string;
    kind: PayrollReliefKind;
    /** 送禮時的禮物道具 ID（backpay 不需要）。 */
    giftItemId?: string;
    params: SeasonPayrollParams;
}

export type PayrollReliefResult =
    | {
        ok: true;
        state: EconomySaveSlice;
        unpaid: PayrollUnpaid[];
        /** 送禮消耗的禮物（由呼叫端經 IInventoryPort 扣除）。 */
        inventoryChange: { itemId: string; count: number } | null;
        /** 欠薪回復的忠誠（由呼叫端經既有忠誠介面套用）。 */
        loyaltyDelta: number;
        ledger: WalletDelta[];
    }
    | { ok: false; reason: string };

/**
 * 欠薪安撫：送禮（消耗一件禮物、回復忠誠，欠薪保留）或補發（府庫補付欠額、回復扣掉的忠誠）。
 * 補發不足府庫餘額即拒絕，狀態不變。
 */
export function applyPayrollRelief(input: PayrollReliefInput): PayrollReliefResult {
    if (!input.eventId) return { ok: false, reason: 'missing-event-id' };
    const owed = input.unpaid.find((u) => u.generalId === input.generalId);
    if (!owed) return { ok: false, reason: 'not-unpaid' };
    if (input.kind === 'gift') {
        if (!input.giftItemId) return { ok: false, reason: 'missing-gift' };
        return {
            ok: true,
            state: input.state,
            unpaid: input.unpaid.map((u) => ({ ...u })),
            inventoryChange: { itemId: input.giftItemId, count: -1 },
            loyaltyDelta: input.params.reliefGiftLoyalty,
            ledger: [],
        };
    }
    const pay: WalletDelta[] = [
        { eventId: input.eventId, account: { kind: 'treasury' }, currency: 'gold', delta: -owed.owedGold, reason: `欠薪補發：${input.generalId}`, timestamp: input.timestamp },
        { eventId: input.eventId, account: { kind: 'personal', generalId: input.generalId }, currency: 'gold', delta: owed.owedGold, reason: `欠薪補發入帳：${input.generalId}`, timestamp: input.timestamp },
    ];
    const applied = applyWalletDeltas(input.state, pay);
    if (!applied.ok) return { ok: false, reason: applied.reason };
    return {
        ok: true,
        state: applied.state,
        unpaid: input.unpaid.filter((u) => u.generalId !== input.generalId).map((u) => ({ ...u })),
        inventoryChange: null,
        loyaltyDelta: input.params.unpaidLoyaltyPenalty,
        ledger: applied.ledger,
    };
}
