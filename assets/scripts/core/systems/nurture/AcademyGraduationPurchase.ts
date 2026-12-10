// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3.1、§3.3、§5 裁定 2、3、5（PM 裁定 12/07 暫定，傳承專家代裁）
/**
 * AcademyGraduationPurchase — 學府結業戰法規劃與學識點購買（純邏輯，不依賴 cc）。
 *
 * PM 裁定 12/07（暫定，使用者可翻案）：
 * - 結業保留「自動學一個 tier1（small）戰法」，不花點。
 * - 進階戰法與更高檔位，用學識點購買。
 * - 奧義不在學府結業取得，也不能用點數買；教學來源只走傳承師／道場。
 * - 購買用累計計價（越買越貴）加單季上限，不做一次直購到頂。
 * - 提示折扣依提示級數；未提示不給折扣。
 *
 * 本檔不寫存檔、不接 UI；只回傳規劃結果與扣點結果。檔位與奧義表在 academy-tactic-tiers.json。
 */
import tacticTiersJson from '../../../../resources/data/academy-tactic-tiers.json';
import {
    SEASON_DISCOUNT_MAX_PCT,
    applySeasonDiscount,
    cumulativeLearnPrice,
    quoteTacticPrice,
    spendPoints,
    withinSeasonCap,
    type AcademySkillPointLedger,
    type AcademySkillTier,
} from './AcademySkillPointLedger';
import {
    spendKnowledge,
    type AcademyKnowledgeLedger,
} from './AcademyKnowledgeLedger';

/** 戰法檔位表（academy-tactic-tiers.json）的型別。 */
export interface AcademyTacticTierTable {
    schemaVersion: number;
    tiers: Record<string, AcademySkillTier>;
    secretTacticIds: string[];
}

export const ACADEMY_TACTIC_TIER_TABLE = tacticTiersJson as unknown as AcademyTacticTierTable;

/** 結業自動學的檔位：tier1 即 small。 */
export const GRADUATION_AUTO_TIER: AcademySkillTier = 'small';

export interface GraduationPurchaseOffer {
    readonly id: string;
    readonly tier: AcademySkillTier;
    /** 首次購買（Lv1、同季尚未買過）的學費，未扣提示折扣 */
    readonly price: number;
}

export interface GraduationPlan {
    /** 免費自動學的 tier1 戰法（最多一個；沒有可學的 tier1 時為 null） */
    readonly autoLearned: string | null;
    /** 可用學識點購買的戰法（非奧義、有檔位、尚未學會） */
    readonly purchasable: readonly GraduationPurchaseOffer[];
    /** 奧義：不在學府結業取得，也不提供購買 */
    readonly excludedSecret: readonly string[];
    /** 沒有檔位資料：暫不提供，等 PM 補表 */
    readonly unclassified: readonly string[];
}

/**
 * 規劃結業可取得的戰法。
 * poolIds 為可取得的戰法 id（依來源順序）；learned 為已學會的戰法。重複 id 只算一次。
 * 規則：奧義先排除；無檔位者排除；tier1 中第一個未學的免費自動學；其餘未學者列為可購買。
 */
export function planGraduationTactics(
    poolIds: readonly string[],
    learned: ReadonlySet<string>,
    table: AcademyTacticTierTable = ACADEMY_TACTIC_TIER_TABLE,
): GraduationPlan {
    const secret = new Set(table.secretTacticIds);
    const seen = new Set<string>();
    let autoLearned: string | null = null;
    const purchasable: GraduationPurchaseOffer[] = [];
    const excludedSecret: string[] = [];
    const unclassified: string[] = [];

    for (const id of poolIds) {
        if (seen.has(id) || learned.has(id)) continue;
        seen.add(id);
        if (secret.has(id)) {
            excludedSecret.push(id);
            continue;
        }
        const tier = table.tiers[id];
        if (!tier) {
            unclassified.push(id);
            continue;
        }
        if (autoLearned === null && tier === GRADUATION_AUTO_TIER) {
            autoLearned = id;
            continue;
        }
        purchasable.push({ id, tier, price: cumulativeLearnPrice(tier, 1, 0) });
    }
    return { autoLearned, purchasable, excludedSecret, unclassified };
}

export type AcademyTacticPurchaseResult =
    | { ok: true; ledger: AcademySkillPointLedger; price: number }
    | { ok: false; ledger: AcademySkillPointLedger; price: number; reason: 'insufficient' | 'season-cap' | 'invalid-amount' };

export { SEASON_DISCOUNT_MAX_PCT, applySeasonDiscount };

/**
 * 以學識點購買一個戰法（Lv1）。價格順序：累計計價（同季已買次數）→ 提示折扣 → 季折扣（選填，預設 0）→ 單季上限 → 扣點。
 * 任一關卡不過時回 ok:false，帳本不變。hintLevel 0 表示未提示，不給折扣；不傳 seasonDiscountPct 時行為與舊版相同。
 */
export function purchaseTactic(
    ledger: AcademySkillPointLedger,
    tier: AcademySkillTier,
    options: { purchasesThisSeason: number; spentThisSeason: number; hintLevel?: number; seasonDiscountPct?: number },
): AcademyTacticPurchaseResult {
    const price = quoteTacticPrice(tier, options);
    if (!withinSeasonCap(options.spentThisSeason, price)) {
        return { ok: false, ledger, price, reason: 'season-cap' };
    }
    const paid = spendPoints(ledger, price);
    if (!paid.ok) {
        return { ok: false, ledger, price, reason: paid.reason };
    }
    return { ok: true, ledger: paid.ledger, price };
}

/** 買戰法失敗的原因鍵：insufficient 餘額不足、season-cap 單季上限、invalid-amount 計價異常、secret 奧義不可買、learned 已學會不可重買。 */
export type TacticPurchaseFailReason = 'insufficient' | 'season-cap' | 'invalid-amount' | 'secret' | 'learned';

export type TacticKnowledgePurchaseResult =
    | { ok: true; ledger: AcademyKnowledgeLedger; price: number }
    | { ok: false; ledger: AcademyKnowledgeLedger; price: number; reason: TacticPurchaseFailReason };

/**
 * 判定戰法是否因身分不可買：奧義（靜態表 secretTacticIds 與呼叫端傳入的名單取聯集，不依呼叫端漏傳）或已學會。
 * 回傳 null 表示可進入計價。
 */
export function tacticBlockReason(
    tacticId: string,
    options: { learnedIds?: ReadonlySet<string> | readonly string[]; secretIds?: readonly string[] } = {},
): 'secret' | 'learned' | null {
    const secret = new Set<string>([...ACADEMY_TACTIC_TIER_TABLE.secretTacticIds, ...(options.secretIds ?? [])]);
    if (secret.has(tacticId)) return 'secret';
    const learned = new Set<string>(options.learnedIds ?? []);
    if (learned.has(tacticId)) return 'learned';
    return null;
}

/**
 * 以統一學識點帳本購買一個戰法（Lv1）：先擋奧義與已學會（不扣點、帳本原物件不變），
 * 再計價同 purchaseTactic（累計 → 提示折扣 → 季折扣 → 單季上限），餘額檢查與扣點走 spendKnowledge（用途 tactic，明細記 tacticId）。
 */
export function purchaseTacticFromKnowledge(
    ledger: AcademyKnowledgeLedger,
    tacticId: string,
    tier: AcademySkillTier,
    options: {
        purchasesThisSeason: number;
        spentThisSeason: number;
        hintLevel?: number;
        seasonDiscountPct?: number;
        turn?: number;
        /** 已學會的戰法 id（選填）：列入即回 learned。 */
        learnedIds?: ReadonlySet<string> | readonly string[];
        /** 奧義 id（選填，與靜態表取聯集）。 */
        secretIds?: readonly string[];
    },
): TacticKnowledgePurchaseResult {
    const blocked = tacticBlockReason(tacticId, options);
    if (blocked) {
        return { ok: false, ledger, price: 0, reason: blocked };
    }
    const price = quoteTacticPrice(tier, options);
    if (!withinSeasonCap(options.spentThisSeason, price)) {
        return { ok: false, ledger, price, reason: 'season-cap' };
    }
    const paid = spendKnowledge(ledger, 'tactic', price, { refId: tacticId, turn: options.turn });
    if (!paid.ok) {
        return { ok: false, ledger, price, reason: paid.reason === 'insufficient' ? 'insufficient' : 'invalid-amount' };
    }
    return { ok: true, ledger: paid.ledger, price };
}
