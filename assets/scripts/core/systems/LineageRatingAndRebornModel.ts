// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §5 再育體、§6.3 雲遊名師、§10 傳承評級、§14 ratingTiers（PROG-2-10435）
/**
 * LineageRatingAndRebornModel — 傳承評級（S/A/B）、再育體與雲遊名師純邏輯（純邏輯，不依賴 cc）
 */

export type LineageRatingTier = 'S' | 'A' | 'B' | 'C';

export const RATING_TIERS = {
    S: 30,
    A: 20,
    B: 10,
} as const;

export const REBORN_DEFAULTS = {
    initialAge: 14,
    basePotentialRatio: 0.7,
} as const;

export const WANDERING_MASTER_DEFAULTS = {
    minStars: 3,
    feeSilver: 0,
    oncePerAccount: true,
} as const;

/** 計算傳承評級：因子總星數 + 名將天賦加分 + 家學奧義加分。 */
export function evaluateLineageRating(params: {
    factorStarSum: number;
    hasFamedTalent: boolean;
    hasFamilyArt: boolean;
}): { score: number; tier: LineageRatingTier } {
    const score =
        Math.max(0, Math.floor(params.factorStarSum)) +
        (params.hasFamedTalent ? 6 : 0) +
        (params.hasFamilyArt ? 4 : 0);

    let tier: LineageRatingTier = 'C';
    if (score >= RATING_TIERS.S) tier = 'S';
    else if (score >= RATING_TIERS.A) tier = 'A';
    else if (score >= RATING_TIERS.B) tier = 'B';

    return { score, tier };
}

export interface RebornBodyState {
    generalId: string;
    surname: string;
    age: number;
    basePotentialRatio: number;
    famedTalentId: string;
    hasFamilyArt: false;
    ritualDone: false;
    isRebornBody: true;
}

/** 建立已故名將的「再育體」：14 歲起、0.70 基礎資質、自帶名將天賦、無家學奧義。 */
export function createRebornBody(params: {
    generalId: string;
    surname: string;
    famedTalentId: string;
}): RebornBodyState {
    return {
        generalId: params.generalId,
        surname: params.surname,
        age: REBORN_DEFAULTS.initialAge,
        basePotentialRatio: REBORN_DEFAULTS.basePotentialRatio,
        famedTalentId: params.famedTalentId,
        hasFamilyArt: false,
        ritualDone: false,
        isRebornBody: true,
    };
}

/** 觸發開局「雲遊名師」免費傳承師（全帳號限一次）。 */
export function claimWanderingMaster(alreadyClaimed: boolean):
    | { ok: true; feeSilver: 0; minStars: number; claimedNext: true }
    | { ok: false; reason: 'ALREADY_CLAIMED' } {
    if (alreadyClaimed && WANDERING_MASTER_DEFAULTS.oncePerAccount) {
        return { ok: false, reason: 'ALREADY_CLAIMED' };
    }
    return {
        ok: true,
        feeSilver: WANDERING_MASTER_DEFAULTS.feeSilver,
        minStars: WANDERING_MASTER_DEFAULTS.minStars,
        claimedNext: true,
    };
}
