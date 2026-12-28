/**
 * SeasonPayrollRule — 季末發薪流程純函式（P23-E03，PROG-2-10633）
 *
 * 固定順序：① 食材轉糧草 → ② 市場成交入庫 → ③ 府庫發黃金薪水給每位武將。
 * - 所有帳目只經 EconomyWalletModel（convertFoodToGrain／applyWalletDeltas），守恆以 applyWalletDeltas 保證。
 * - 府庫黃金不足：該武將欠薪，扣少量忠誠（回傳 loyaltyDeltas，由呼叫端經既有忠誠介面套用），
 *   並標記「清貧共苦」旗標；糧草見底標記「強制下架」旗標。
 * - 本模組不直接改他系統內部狀態；背包扣除、忠誠變動、事件發送皆由呼叫端依回傳值執行。
 * - 所有數值 provisional（見 assets/resources/data/season-payroll.provisional.json）。
 * - 糧草薪水（PROG-2-10636）：roster.salaryGrain 由府庫糧草消耗（consumption: grain-salary）扣減，與黃金同批原子套用；
 *   糧草不足即與黃金不足同樣欠薪（扣忠誠、清貧旗標）。糧草見底另以 grainDepleted 旗標表達。
 * 季末府庫結算（settleSeasonPayroll，PROG-2-10651）：唯一的季末薪水入口。商業稅入府庫黃金 → 發黃金與糧草薪水（糧草扣軍糧）
 * → 欠薪扣忠誠；忠誠 ≤ 門檻且仍欠薪時第一季警告、之後依機率下野（轉蛋名將與主將不離開）。府庫黃金與轉蛋金分開記帳。
 */
import { applyWalletDeltas, convertFoodToGrain, resolveFoodGrainRate } from './EconomyWalletModel';
import type { FoodProduct, WalletDelta } from './EconomyWalletModel';
import type { EconomySaveSlice } from '../shared-base/SharedBaseTypes';
import { salaryOfRank } from '../systems/GeneralSalary';
import type { SeasonReportSection } from '../systems/SeasonReportSections';
import type { SeasonWorkLine } from '../life/work/GeneralShift';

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
    /** 逐項糧草值（每單位 → 糧，取自市場品目 grainValue）；省略或非正整數時用 SeasonPayrollInput.foodToGrainRate。 */
    grainRate?: number;
}

export interface PayrollRosterEntry {
    generalId: string;
    /** 本季應發黃金薪水（金，正整數；0 表示無薪）。 */
    salaryGold: number;
    /** 本季應發糧草薪水（糧，正整數；省略或 0 表示無糧薪）；由府庫糧草消耗（consumption: grain-salary）。 */
    salaryGrain?: number;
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
    /** 欠付糧草薪水（糧；沒有糧薪者為 0）。 */
    owedGrain: number;
}

export interface PayrollLoyaltyDelta {
    generalId: string;
    delta: number;
    reason: string;
}

export interface PayrollFlags {
    /** 清貧共苦：府庫黃金或糧草不足以發足薪水。 */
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
            rate: resolveFoodGrainRate(entry.grainRate, input.foodToGrainRate),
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
        const goldPay = isPositiveInt(entry.salaryGold) ? entry.salaryGold : 0;
        const grainPay = isPositiveInt(entry.salaryGrain) ? entry.salaryGrain : 0;
        if (goldPay === 0 && grainPay === 0) continue;
        const pay = buildSalaryDeltas(input.eventId, input.timestamp, entry.generalId, goldPay, grainPay, `季末薪水發放：${entry.generalId}`);
        const applied = applyWalletDeltas(state, pay);
        if (!applied.ok) {
            hardTimes = true;
            unpaid.push({ generalId: entry.generalId, owedGold: goldPay, owedGrain: grainPay });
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

/**
 * 組出一位武將的薪水分錄：黃金由府庫轉入個人錢包（內部轉移，淨額 0）；
 * 糧草由府庫消耗（consumption: grain-salary），武將錢包不承載糧草。金與糧同批原子套用。
 */
function buildSalaryDeltas(eventId: string, timestamp: number, generalId: string, gold: number, grain: number, goldReason: string): WalletDelta[] {
    const batch: WalletDelta[] = [];
    if (gold > 0) {
        batch.push(
            { eventId: `${eventId}:pay:${generalId}`, account: { kind: 'treasury' }, currency: 'gold', delta: -gold, reason: goldReason, timestamp },
            { eventId: `${eventId}:pay:${generalId}`, account: { kind: 'personal', generalId }, currency: 'gold', delta: gold, reason: goldReason.replace('發放', '入帳'), timestamp },
        );
    }
    if (grain > 0) {
        batch.push({ eventId: `${eventId}:ration:${generalId}`, account: { kind: 'treasury' }, currency: 'grain', delta: -grain, reason: `季末糧草薪水：${generalId}`, timestamp, consumption: 'grain-salary' });
    }
    return batch;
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
    const pay = buildSalaryDeltas(input.eventId, input.timestamp, input.generalId, owed.owedGold, owed.owedGrain, `欠薪補發：${input.generalId}`);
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

// ---- 季末府庫結算（PROG-2-10651 併入；唯一的季末薪水規則）----
/** 經濟錢包 JSON（economy-wallet.provisional.json）的 foodToGrainRatePerUnit；本卡不做食物兌換，只為 runSeasonPayroll 參數合法。 */
export const WALLET_FOOD_TO_GRAIN_RATE = 10;

export interface SeasonPayrollConfig {
    /** 欠薪每季扣的忠誠（正整數）。 */
    unpaidLoyaltyPenalty: number;
    /** 送禮安撫回復的忠誠（正整數）。 */
    reliefGiftLoyalty: number;
    /** 每階級每季的糧草薪水（正整數）。 */
    grainPerRank: number;
    /** 商業稅相對黃金薪水總額的百分比（正整數；110 ＝ 約 1.1 倍）。 */
    commerceTaxPercent: number;
    /** 開局／舊存檔遷移時府庫黃金給足幾季的薪水（正整數）。 */
    startingSeasons: number;
    /** 下野判定的忠誠門檻（忠誠 ≤ 此值才可能下野）。 */
    departLoyaltyThreshold: number;
    /** 警告後每季下野機率（百分比，0～100 的整數）。 */
    departChancePercent: number;
}

const CONFIG_KEYS: readonly (keyof SeasonPayrollConfig)[] = [
    'unpaidLoyaltyPenalty',
    'reliefGiftLoyalty',
    'grainPerRank',
    'commerceTaxPercent',
    'startingSeasons',
    'departLoyaltyThreshold',
    'departChancePercent',
];

/** 讀取發薪參數；任一欄位缺漏或不是合法整數即回傳 null（明確失敗，不靜默補值）。 */
export function parseSeasonPayrollConfig(raw: unknown): SeasonPayrollConfig | null {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw as Record<string, unknown>;
    for (const key of CONFIG_KEYS) {
        const value = src[key];
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return null;
    }
    const cfg = {
        unpaidLoyaltyPenalty: src.unpaidLoyaltyPenalty as number,
        reliefGiftLoyalty: src.reliefGiftLoyalty as number,
        grainPerRank: src.grainPerRank as number,
        commerceTaxPercent: src.commerceTaxPercent as number,
        startingSeasons: src.startingSeasons as number,
        departLoyaltyThreshold: src.departLoyaltyThreshold as number,
        departChancePercent: src.departChancePercent as number,
    };
    if (cfg.unpaidLoyaltyPenalty < 1 || cfg.reliefGiftLoyalty < 1 || cfg.grainPerRank < 1) return null;
    if (cfg.startingSeasons < 1 || cfg.departChancePercent > 100) return null;
    return cfg;
}

/** 名冊中的一位應領薪武將（已由呼叫端過濾掉傭兵、陣亡與傳承師）。 */
const goldPayOf = (p: { rank: number; payRate?: number }): number => Math.floor(salaryOfRank(p.rank) * (p.payRate ?? 1));
const grainPayOf = (p: { rank: number; payRate?: number }, grainPerRank: number): number =>
    Math.floor(Math.max(0, Math.floor(p.rank)) * grainPerRank * (p.payRate ?? 1));

export interface PayrollPerson {
    id: string;
    name: string;
    rank: number;
    /** 轉蛋名將或主將為 false：不會下野。 */
    canDesert: boolean;
    /** 俸祿比例（活教官半薪）；省略為全薪 */
    payRate?: number;
    /** 轉蛋名將：欠薪不扣忠誠（沿用既有規則）。 */
    isGacha: boolean;
    /** 目前忠誠（50 為起始值）。 */
    loyalty: number;
    /** 連續欠薪季數（沒有欠薪為 0）。 */
    arrears: number;
    /** 上一季結束時是否已處於警告狀態（忠誠 ≤ 門檻且欠薪過一季）。 */
    warned: boolean;
}

export type UnpaidReason = 'gold-short' | 'grain-short';

export interface SeasonPayrollSettleInput {
    eventId: string;
    season: number;
    timestamp: number;
    /** 府庫（treasury.gold 為府庫黃金）與個人錢包；treasury.grain 本函式不讀，糧草以 food 傳入。 */
    economy: EconomySaveSlice;
    /** 目前軍糧（MilitaryReserve.food）。 */
    food: number;
    people: readonly PayrollPerson[];
    config: SeasonPayrollConfig;
    /** 下野判定用亂數，回傳 [0, 1)。 */
    rollOf: (id: string) => number;
}

export interface SeasonPayrollUnpaidEntry {
    id: string;
    name: string;
    reason: UnpaidReason;
    owedGold: number;
    owedGrain: number;
}

export interface SeasonPayrollSettleResult {
    /** 本季發完後的府庫（黃金與個人錢包）。 */
    economy: EconomySaveSlice;
    /** 本季發完後的軍糧。 */
    food: number;
    taxGold: number;
    paidGold: number;
    paidGrain: number;
    unpaid: SeasonPayrollUnpaidEntry[];
    /** 欠薪扣忠誠（只列欠薪者；轉蛋名將不扣，由呼叫端依 isGacha 忽略）。 */
    loyaltyDeltas: { id: string; delta: number }[];
    /** 本季新進入警告的武將（忠誠 ≤ 門檻、首次欠薪）。 */
    warned: string[];
    /** 結算後仍處於警告狀態的武將（寫入帳本，供下季判斷）。 */
    warnedNow: string[];
    /** 本季下野的武將（呼叫端需自名冊移除）。 */
    departed: string[];
    /** 新的連續欠薪季數表（不含下野者）。 */
    arrears: Record<string, number>;
}

/** 開局／舊存檔遷移的府庫黃金：startingSeasons 季的黃金薪水總額。 */
export function startingTreasuryGold(people: readonly Pick<PayrollPerson, 'rank'>[], config: SeasonPayrollConfig): number {
    return people.reduce((sum, p) => sum + salaryOfRank(p.rank), 0) * config.startingSeasons;
}

/** 一季的黃金薪水總額（商業稅以此計）。 */
export function goldPayrollTotal(people: readonly Pick<PayrollPerson, 'rank'>[]): number {
    return people.reduce((sum, p) => sum + salaryOfRank(p.rank), 0);
}

/**
 * 季末府庫發薪。任一步的分錄整批失敗即跳過該步；runSeasonPayroll 拒絕參數時丟出錯誤（呼叫端應先驗證設定）。
 */
export function settleSeasonPayroll(input: SeasonPayrollSettleInput): SeasonPayrollSettleResult {
    const { config, people, season, eventId, timestamp } = input;
    const taxGold = Math.floor((goldPayrollTotal(people) * config.commerceTaxPercent) / 100);

    // ① 商業稅：外部注入進府庫黃金
    let state: EconomySaveSlice = { treasury: { gold: input.economy.treasury.gold, grain: input.food }, personalGold: { ...input.economy.personalGold } };
    if (taxGold > 0) {
        const tax: WalletDelta = {
            eventId: `${eventId}:tax`,
            account: { kind: 'treasury' },
            currency: 'gold',
            delta: taxGold,
            reason: `商業稅收入（第 ${season} 季）`,
            timestamp,
            externalSource: 'commerce-tax',
        };
        const applied = applyWalletDeltas(state, [tax]);
        if (applied.ok) state = applied.state;
    }

    // ② 發薪：黃金與糧草薪水（糧草由軍糧扣）
    const roster: PayrollRosterEntry[] = people.map((p) => ({
        generalId: p.id,
        salaryGold: goldPayOf(p),
        salaryGrain: grainPayOf(p, config.grainPerRank),
    }));
    const payroll = runSeasonPayroll({
        eventId,
        season,
        timestamp,
        state,
        foodToGrainRate: WALLET_FOOD_TO_GRAIN_RATE,
        food: [],
        marketBatches: [],
        roster,
        params: { unpaidLoyaltyPenalty: config.unpaidLoyaltyPenalty, reliefGiftLoyalty: config.reliefGiftLoyalty },
    });
    if (!payroll.ok) throw new Error(`[SeasonPayrollRule] runSeasonPayroll 拒絕：${payroll.reason}`);

    const unpaidIds = new Set(payroll.unpaid.map((u) => u.generalId));
    const salaryRows = people.map((p) => ({ id: p.id, gold: goldPayOf(p), grain: grainPayOf(p, config.grainPerRank) }));
    const paidGold = salaryRows.filter((r) => !unpaidIds.has(r.id)).reduce((s, r) => s + r.gold, 0);
    const paidGrain = salaryRows.filter((r) => !unpaidIds.has(r.id)).reduce((s, r) => s + r.grain, 0);
    const finalGold = payroll.state.treasury.gold;
    const finalGrain = payroll.state.treasury.grain;

    // ③ 欠薪處置
    const warned: string[] = [];
    const warnedNow: string[] = [];
    const departed: string[] = [];
    const arrears: Record<string, number> = {};
    const unpaid: SeasonPayrollUnpaidEntry[] = [];
    const loyaltyDeltas: { id: string; delta: number }[] = [];
    for (const person of people) {
        if (!unpaidIds.has(person.id)) continue;
        const owed = payroll.unpaid.find((u) => u.generalId === person.id);
        const owedGold = owed?.owedGold ?? 0;
        const owedGrain = owed?.owedGrain ?? 0;
        unpaid.push({ id: person.id, name: person.name, reason: finalGold < owedGold ? 'gold-short' : 'grain-short', owedGold, owedGrain });
        loyaltyDeltas.push({ id: person.id, delta: -config.unpaidLoyaltyPenalty });
        const prevArrears = person.arrears;
        if (person.canDesert && person.loyalty <= config.departLoyaltyThreshold) {
            if (person.warned) {
                // 已警告過一季，仍欠薪且忠誠偏低：依機率下野
                if (input.rollOf(person.id) < config.departChancePercent / 100) {
                    departed.push(person.id);
                    continue;
                }
                warnedNow.push(person.id);
            } else {
                warned.push(person.id);
                warnedNow.push(person.id);
            }
        }
        arrears[person.id] = prevArrears + 1;
    }

    return {
        economy: { treasury: { gold: finalGold, grain: 0 }, personalGold: { ...payroll.state.personalGold } },
        food: finalGrain,
        taxGold,
        paidGold,
        paidGrain,
        unpaid,
        loyaltyDeltas,
        warned,
        warnedNow,
        departed,
        arrears,
    };
}

/** 季末發薪報告（給大廳顯示訊息用；名字已解析）。 */
export interface SeasonPayrollReport {
    season: number;
    taxGold: number;
    paidGold: number;
    paidGrain: number;
    /** 各城上繳（?cityTribute=1；只在當下顯示，不存檔） */
    cityTribute?: { cities: number; besieged: number; food: number; gold: number; soldiers?: number; grainOverflow?: number };
    /** 發薪後府庫黃金餘額。 */
    treasuryGold: number;
    /** 發薪後軍糧（府庫糧草）餘額。 */
    foodLeft: number;
    unpaid: { id: string; name: string; reason: UnpaidReason; owedGold: number; owedGrain: number }[];
    warnedNames: string[];
    departedNames: string[];
    /** 根據地特產加成（糧食與黃金收入的百分比）；沒有加成時不給。文字由 formatSeasonPayrollNotices 以 i18n 組出。 */
    seatBonusNote?: { seat: string; foodPercent: number; goldPercent: number };
    /** 本季武將自動上班的工錢與經驗（只在當下顯示，不存檔） */
    work?: SeasonWorkLine[];
}

/**
 * 季末府庫訊息（大廳換季提示用）。t 為 i18n 查詢（ui.payroll.*）；空報告回傳空陣列。
 */
export function formatSeasonPayrollNotices(
    report: SeasonPayrollReport,
    penalty: number,
    t: (key: string, ...args: string[]) => string,
): string[] {
    const lines: string[] = [];
    if (report.taxGold > 0) lines.push(t('ui.payroll.tax', String(report.taxGold)));
    if (report.paidGold > 0 || report.paidGrain > 0) {
        lines.push(t('ui.payroll.paid', String(report.paidGold), String(report.paidGrain)));
    }
    // 府庫存金與大廳「金」是兩本帳：新字串翻譯管理員補進語系前，缺譯就退回舊句，不顯示鍵名
    const treasury = t('ui.payroll.treasury', String(report.treasuryGold), String(report.foodLeft));
    if (treasury !== 'ui.payroll.treasury') {
        lines.push(treasury);
        const apart = t('ui.payroll.apart');
        if (apart !== 'ui.payroll.apart') lines.push(apart);
    } else {
        lines.push(t('ui.payroll.balance', String(report.treasuryGold), String(report.foodLeft)));
    }
    const note = report.seatBonusNote;
    if (note) {
        const effects = [note.foodPercent > 0 ? t('ui.seatBonus.food', String(note.foodPercent)) : '', note.goldPercent > 0 ? t('ui.seatBonus.gold', String(note.goldPercent)) : ''].filter(Boolean);
        lines.push(t('ui.seatBonus.line', t(`ui.seatBonus.name.${note.seat}`), effects.join(t('ui.seatBonus.sep'))));
    }
    lines.push(...formatSeasonArrearsNotices(report, penalty, t));
    return lines;
}

/** 欠薪、警告、離隊三種提醒（信箱戰報要排最前面）；沒事時回傳空陣列 */
export function formatSeasonArrearsNotices(
    report: SeasonPayrollReport,
    penalty: number,
    t: (key: string, ...args: string[]) => string,
): string[] {
    const lines: string[] = [];
    if (report.unpaid.length > 0) {
        const items = report.unpaid.map((u) => `${u.name}（${t(u.reason === 'gold-short' ? 'ui.payroll.reason.gold' : 'ui.payroll.reason.grain')}）`);
        lines.push(t('ui.payroll.unpaid', items.join('、'), String(penalty)));
    }
    if (report.warnedNames.length > 0) lines.push(t('ui.payroll.warned', report.warnedNames.join('、')));
    if (report.departedNames.length > 0) lines.push(t('ui.payroll.departed', report.departedNames.join('、')));
    return lines;
}

/** 把季末府庫發薪行併進季報的「本季行動」區段（PROG-2-10651）；沒有行時原樣回傳，沒有該區段時新建一段。 */
export function mergePayrollIntoSeasonSections(
    sections: readonly SeasonReportSection[],
    lines: readonly string[],
): SeasonReportSection[] {
    if (lines.length === 0) return [...sections];
    const index = sections.findIndex((s) => s.id === 'actions');
    if (index < 0) return [{ id: 'actions', title: '本季行動', lines: [...lines] }, ...sections];
    return sections.map((s, i) => (i === index ? { ...s, lines: [...s.lines, ...lines] } : s));
}
