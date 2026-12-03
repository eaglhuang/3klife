/**
 * SeasonPayrollSettlement — 季末薪水改走府庫的轉接層（PROG-2-10651，provisional）
 *
 * 府庫黃金（economy.treasury.gold）與轉蛋金是兩種錢，薪水只扣府庫黃金；
 * 糧草薪水直接扣軍糧（MilitaryReserve.food），這裡把軍糧當作 economy.treasury.grain 讀寫同一本帳，
 * 不另開糧草帳、也不重複扣軍糧消耗。
 *
 * 每季順序：① 商業稅入府庫（外部注入，externalSource: commerce-tax）→ ② runSeasonPayroll 發黃金與糧草薪水
 * → ③ 欠薪處置：扣少量忠誠；忠誠 ≤ 門檻且仍欠薪時，第一季只警告，之後每季依機率下野（轉蛋名將與主將不離開）。
 *
 * 本模組是純函式：不讀寫存檔、不改名冊，回傳結果由 GameSession 套用。
 * 所有數值 provisional（見 assets/resources/data/season-payroll.provisional.json，缺欄位即拒絕）。
 */
import { applyWalletDeltas } from './EconomyWalletModel';
import type { WalletDelta } from './EconomyWalletModel';
import { runSeasonPayroll, type PayrollRosterEntry } from './SeasonPayrollRule';
import { salaryOfRank } from '../systems/GeneralSalary';
import type { EconomySaveSlice } from '../shared-base/SharedBaseTypes';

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
export interface PayrollPerson {
    id: string;
    name: string;
    rank: number;
    /** 轉蛋名將或主將為 false：不會下野。 */
    canDesert: boolean;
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
        salaryGold: salaryOfRank(p.rank),
        salaryGrain: Math.max(0, Math.floor(p.rank)) * config.grainPerRank,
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
    if (!payroll.ok) throw new Error(`[SeasonPayrollSettlement] runSeasonPayroll 拒絕：${payroll.reason}`);

    const unpaidIds = new Set(payroll.unpaid.map((u) => u.generalId));
    const salaryRows = people.map((p) => ({ id: p.id, gold: salaryOfRank(p.rank), grain: Math.max(0, Math.floor(p.rank)) * config.grainPerRank }));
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
    /** 發薪後府庫黃金餘額。 */
    treasuryGold: number;
    /** 發薪後軍糧（府庫糧草）餘額。 */
    foodLeft: number;
    unpaid: { id: string; name: string; reason: UnpaidReason; owedGold: number; owedGrain: number }[];
    warnedNames: string[];
    departedNames: string[];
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
    lines.push(t('ui.payroll.balance', String(report.treasuryGold), String(report.foodLeft)));
    if (report.unpaid.length > 0) {
        const items = report.unpaid.map((u) => `${u.name}（${t(u.reason === 'gold-short' ? 'ui.payroll.reason.gold' : 'ui.payroll.reason.grain')}）`);
        lines.push(t('ui.payroll.unpaid', items.join('、'), String(penalty)));
    }
    if (report.warnedNames.length > 0) lines.push(t('ui.payroll.warned', report.warnedNames.join('、')));
    if (report.departedNames.length > 0) lines.push(t('ui.payroll.departed', report.departedNames.join('、')));
    return lines;
}
