// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3 期末技能加點（PM 暫定 12/07）
/**
 * AcademySeasonEndViewModel — 期末加點畫面的 view-model（純資料，不依賴 cc，不接 UI）。
 *
 * 每一列的價格與可買判斷都直接沿用 purchaseTacticFromKnowledge（AcademyGraduationPurchase.ts）的計價：
 * 累計計價 → 提示折扣 → 季折扣 → 單季上限 → 扣點（餘額讀 readKnowledgeLedger）。本檔不自行重寫計價公式。
 * 奧義（secretIds）不可用學識點買，列為 blockedReason='secret'、價格 0。
 * 已學會（learnedIds）列為 blockedReason='learned'、價格 0。
 * 計價異常（invalid-amount）只標記該列為 blockedReason='invalid'，不丟錯、不影響其他列。
 * 傳入的 ledger 不會被修改；rows 依傳入 candidates 的順序輸出，不排序。
 */
import { knowsTactic } from '../InspiredTacticMap';
import { purchaseTacticFromKnowledge } from './AcademyGraduationPurchase';
import { readKnowledgeLedger } from './AcademyKnowledgeLedger';
import {
    ACADEMY_SKILL_POINT_CONFIG,
    type AcademySkillPointLedger,
    type AcademySkillTier,
} from './AcademySkillPointLedger';

/** 期末加點的候選戰法（hintLevel 0 表示未提示，不給折扣）。 */
export interface SeasonEndCandidate {
    readonly id: string;
    readonly tier: AcademySkillTier;
    readonly hintLevel: number;
    /** 本季折扣百分比（選填，預設 0；由 AcademySkillBuyEntry 依主修屬性算出，實扣價共用 applySeasonDiscount）。 */
    readonly seasonDiscountPct?: number;
}

export interface SeasonEndInput {
    /** 學識點帳本；統一帳本（AcademyKnowledgeLedger）或舊三欄帳本皆可，內部一律經 readKnowledgeLedger 讀成統一帳本。 */
    readonly ledger: AcademySkillPointLedger;
    /** 本季已買的次數（同季所有戰法共用，驅動累計計價）。 */
    readonly purchasesThisSeason: number;
    /** 本季已花費的學識點（驅動單季上限）。 */
    readonly spentThisSeason: number;
    readonly candidates: readonly SeasonEndCandidate[];
    /**
     * 奧義戰法 id：不可用學識點購買。
     * 呼叫端責任：必須由呼叫端從 academy-tactic-tiers.json 的 secretTacticIds 傳入；本 view-model 不讀 JSON，保持純邏輯。
     */
    readonly secretIds: readonly string[];
    /** 已學會的戰法 id（選填，預設空）：列為 blockedReason='learned'，不可再買。 */
    readonly learnedIds?: ReadonlySet<string> | readonly string[];
}

/**
 * 列不可買的原因。'none' 表示可買。
 * 判定順序：secret（奧義）→ learned（已學會）→ purchaseTactic 的 season-cap → insufficient；
 * invalid 為計價異常，只影響該列。
 */
export type SeasonEndBlockedReason = 'none' | 'insufficient' | 'season-cap' | 'secret' | 'learned' | 'invalid';

export interface SeasonEndRow {
    readonly id: string;
    readonly tier: AcademySkillTier;
    /** 本次實際學費（已含累計計價與提示折扣）；奧義為 0。 */
    readonly price: number;
    readonly affordable: boolean;
    readonly blockedReason: SeasonEndBlockedReason;
}

export interface SeasonEndViewModel {
    /** 目前可用學識點。 */
    readonly balance: number;
    /** 單季花費上限（來自 academy-skill-points.json 的 perSeasonSpendCap）。 */
    readonly seasonCap: number;
    /** 本季已花費。 */
    readonly seasonSpent: number;
    /** 本季剩餘可花額度（不為負數）。 */
    readonly seasonRemaining: number;
    readonly rows: readonly SeasonEndRow[];
}

/**
 * 組出期末加點畫面的資料。價格與判斷全部交給 purchaseTactic；奧義與已學會先行排除，不進計價。
 */
export function buildSeasonEndViewModel(input: SeasonEndInput): SeasonEndViewModel {
    // 奧義表由呼叫端傳入（見 SeasonEndInput.secretIds 註解），此處不讀 JSON。
    const secret = new Set<string>(input.secretIds);
    const learned = new Set<string>(input.learnedIds ?? []);
    const seasonCap = ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap;
    const ledger = readKnowledgeLedger(input.ledger);

    const rows: SeasonEndRow[] = input.candidates.map((candidate): SeasonEndRow => {
        if (secret.has(candidate.id)) {
            return { id: candidate.id, tier: candidate.tier, price: 0, affordable: false, blockedReason: 'secret' };
        }
        if (knowsTactic(learned, candidate.id)) {
            return { id: candidate.id, tier: candidate.tier, price: 0, affordable: false, blockedReason: 'learned' };
        }
        // 只試算不入帳：以統一帳本跑一次購買判定，取得價格與可買原因，不採用回傳的新帳本。
        const result = purchaseTacticFromKnowledge(ledger, candidate.id, candidate.tier, {
            purchasesThisSeason: input.purchasesThisSeason,
            spentThisSeason: input.spentThisSeason,
            hintLevel: candidate.hintLevel,
            seasonDiscountPct: candidate.seasonDiscountPct,
        });
        if (result.ok) {
            return { id: candidate.id, tier: candidate.tier, price: result.price, affordable: true, blockedReason: 'none' };
        }
        if (result.reason === 'invalid-amount') {
            // 計價異常只標記該列，不丟錯、不誤標成餘額不足，其他列照常產生。
            return { id: candidate.id, tier: candidate.tier, price: 0, affordable: false, blockedReason: 'invalid' };
        }
        return {
            id: candidate.id,
            tier: candidate.tier,
            price: result.price,
            affordable: false,
            blockedReason: result.reason,
        };
    });

    return {
        balance: ledger.balance,
        seasonCap,
        seasonSpent: input.spentThisSeason,
        seasonRemaining: Math.max(0, seasonCap - input.spentThisSeason),
        rows,
    };
}
