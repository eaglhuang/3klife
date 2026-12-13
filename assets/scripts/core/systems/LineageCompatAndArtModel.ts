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
    /** 持有此奧義的父母 id（雙方皆有時為兩人） */
    fromParentIds: string[];
}

export interface BirthFamilyArtParams {
    origin: 'biological' | 'orphan' | 'reborn';
    fatherId?: string | null;
    motherId?: string | null;
    /** 父方奧義池（已會的奧義 id）；空池時改用 defaultArtOf 補一個 */
    fatherPool?: readonly string[];
    /** 母方奧義池；空池時改用 defaultArtOf 補一個 */
    motherPool?: readonly string[];
    /** 空池補位：依武將 id 回傳確定性的 1 階基礎家學奧義 id（由呼叫端注入，規格 §4A.2） */
    defaultArtOf?: (generalId: string) => string;
    /** 雙方皆持有同一奧義時的權重倍率，預設 2.0（規格 §4A.2） */
    sharedMul?: number;
    /** 回傳 [0,1) 的亂數來源；呼叫端應以 孩子 id＋父母 id＋incarnation 派生種子，確保存讀檔不重抽 */
    rng: () => number;
}

export const DEFAULT_SHARED_ART_MUL = 2.0;

/**
 * 決定親生子出生時的家學奧義（規格 §4A.2）：
 * - 父池、母池各自奧義權重 1，合併為候選；雙方皆有的同一奧義權重 ×sharedMul。
 * - 空池以 defaultArtOf 補一個（確定性）。
 * - 權重抽 1 個，品階一律 1 階。
 * - 孤兒與再育體無家學奧義，回傳 null。
 */
export function resolveBirthFamilyArt(params: BirthFamilyArtParams): FamilyArtGrant | null {
    if (params.origin !== 'biological') return null;

    const sharedMul = params.sharedMul ?? DEFAULT_SHARED_ART_MUL;
    const fatherSide = sideArts(params.fatherId, params.fatherPool, params.defaultArtOf);
    const motherSide = sideArts(params.motherId, params.motherPool, params.defaultArtOf);

    // 合併候選：依父池順序、再母池新增的順序，保證確定性。
    const candidates: { artId: string; weight: number; fromParentIds: string[] }[] = [];
    const indexByArt = new Map<string, number>();
    for (const side of [fatherSide, motherSide]) {
        for (const art of side.arts) {
            const existing = indexByArt.get(art);
            if (existing === undefined) {
                indexByArt.set(art, candidates.length);
                candidates.push({ artId: art, weight: 1, fromParentIds: side.parentId ? [side.parentId] : [] });
            } else {
                candidates[existing].weight = sharedMul;
                if (side.parentId) candidates[existing].fromParentIds.push(side.parentId);
            }
        }
    }
    if (candidates.length === 0) return null;

    const total = candidates.reduce((sum, c) => sum + c.weight, 0);
    const roll = Math.min(Math.max(params.rng(), 0), 1 - Number.EPSILON) * total;
    let acc = 0;
    for (const c of candidates) {
        acc += c.weight;
        if (roll < acc) {
            return { artId: c.artId, tier: 1, fromParentIds: [...c.fromParentIds] };
        }
    }
    const last = candidates[candidates.length - 1];
    return { artId: last.artId, tier: 1, fromParentIds: [...last.fromParentIds] };
}

function sideArts(
    parentId: string | null | undefined,
    pool: readonly string[] | undefined,
    defaultArtOf: ((generalId: string) => string) | undefined,
): { parentId: string; arts: string[] } {
    const id = parentId ?? '';
    const unique = Array.from(new Set((pool ?? []).filter((a) => a)));
    if (unique.length > 0 || !id || !defaultArtOf) {
        return { parentId: id, arts: unique };
    }
    return { parentId: id, arts: [defaultArtOf(id)] };
}
