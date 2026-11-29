// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §4A 家學奧義、§8 夫妻名將傳承師加成、§9 相性表（PROG-2-10420）
/**
 * LineageCompatAndArtModel — 傳承相性、夫妻名將傳承師加成與家學奧義純邏輯（純邏輯，不依賴 cc）
 */

export type CompatSymbol = '◎' | '○' | '△' | '×';

export interface CompatBonus {
    inheritRateBonus: number;
    pityMinCount: number;
    rareAwakenBonus: number;
    heirloomUnlocked: boolean;
}

const COMPAT_BASE_TABLE: Readonly<Record<CompatSymbol, { rate: number; pity: number }>> = {
    '◎': { rate: 0.12, pity: 2 },
    '○': { rate: 0.06, pity: 1 },
    '△': { rate: 0, pity: 1 },
    '×': { rate: -0.05, pity: 0 },
};

/**
 * 計算傳承相性與夫妻名將傳承師加成：
 * - 夫妻名將（非生父母）擔任傳承師：繼承率 +0.10、保底 3 個、稀有覺醒 +0.10、解鎖家傳。
 * - 生父母擔任傳承師不適用夫妻加成。
 */
export function evaluateMentorPairBonus(params: {
    compat: CompatSymbol;
    areMentorsMarried: boolean;
    eitherMentorIsBioParent: boolean;
}): CompatBonus {
    const base = COMPAT_BASE_TABLE[params.compat];
    const spouseBonusApplies = params.areMentorsMarried && !params.eitherMentorIsBioParent;

    return {
        inheritRateBonus: Number((base.rate + (spouseBonusApplies ? 0.1 : 0)).toFixed(4)),
        pityMinCount: spouseBonusApplies ? Math.max(base.pity, 3) : base.pity,
        rareAwakenBonus: spouseBonusApplies ? 0.1 : 0,
        heirloomUnlocked: spouseBonusApplies,
    };
}

export interface FamilyArtGrant {
    artId: string;
    tier: 1;
    fromParentId: string;
}

/**
 * 決定孩子出生時的家學奧義：
 * - 親生子從父母奧義中擇一習得（固定 1 階低階，不經因子、不經儀式）。
 * - 孤兒與再育體無家學奧義。
 */
export function resolveBirthFamilyArt(params: {
    origin: 'biological' | 'orphan' | 'reborn';
    fatherArtId?: string | null;
    motherArtId?: string | null;
    fatherId?: string | null;
    motherId?: string | null;
    preferSide?: 'father' | 'mother';
}): FamilyArtGrant | null {
    if (params.origin !== 'biological') return null;

    const preferMother = params.preferSide === 'mother';
    const firstArt = preferMother ? params.motherArtId : params.fatherArtId;
    const firstParent = preferMother ? params.motherId : params.fatherId;
    if (firstArt && firstParent) {
        return { artId: firstArt, tier: 1, fromParentId: firstParent };
    }

    const secondArt = preferMother ? params.fatherArtId : params.motherArtId;
    const secondParent = preferMother ? params.fatherId : params.motherId;
    if (secondArt && secondParent) {
        return { artId: secondArt, tier: 1, fromParentId: secondParent };
    }

    return null;
}
