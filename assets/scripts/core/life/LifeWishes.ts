/**
 * LifeWishes — 人生心願（線5）純邏輯，不依賴 cc。
 *
 * - 心願不存檔：由 generalId＋屬性＋固定種子確定性推導（deriveWish）。
 * - 達成判定只讀現有狀態：技能等級、配對好感（isWishDone）。
 * - 唯一要存檔的是「已領」集合（lifeWishClaimed，武將 id 陣列）；舊檔缺值＝沒領。
 * 設定見 resources/data/life-wishes.json（schema life-wishes.v1）。
 */
import lifeWishesData from '../../../resources/data/life-wishes.json';

export type LifeWishKind = 'learnSkill' | 'befriend';

export interface LifeWish {
    kind: LifeWishKind;
    /** learnSkill：技能 id；befriend：武將 id */
    targetId: string;
    /** learnSkill：目標等級；befriend：目標好感（0~100） */
    targetValue: number;
    icon: string;
    rewardKey: string;
}

export interface LifeWishReward {
    rewardKey: string;
    gold: number;
    grain: number;
}

export interface LifeWishesConfig {
    schema: string;
    seed: string;
    icons: { learnSkill: string; befriend: string; achieved: string };
    kinds: Record<LifeWishKind, { targetValues: number[] }>;
    preferredKindByTopStat: Record<string, LifeWishKind>;
    rewards: Record<LifeWishKind, LifeWishReward>;
}

export const LIFE_WISHES_CONFIG: LifeWishesConfig = lifeWishesData as LifeWishesConfig;

/** FNV-1a 32 位雜湊（確定性，跨平台一致） */
export function lifeWishHash(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** 屬性最高者（同分取先出現者）；沒有屬性回 undefined */
function topStatOf(stats: Readonly<Record<string, number>>): string | undefined {
    let best: string | undefined;
    let bestVal = -Infinity;
    for (const k of Object.keys(stats)) {
        const v = stats[k];
        if (typeof v === 'number' && Number.isFinite(v) && v > bestVal) { best = k; bestVal = v; }
    }
    return best;
}

/**
 * 推導武將心願。同一組輸入永遠得到同一結果。
 * 類型：屬性最高者若在偏好表內就用該類型，否則由雜湊決定；缺某一類候選時改用另一類；兩類都沒候選回 null。
 * friendIds 會排除自己。
 */
export function deriveWish(
    generalId: string,
    stats: Readonly<Record<string, number>>,
    seed: string,
    pool: { skillIds: readonly string[]; friendIds: readonly string[] },
    cfg: LifeWishesConfig = LIFE_WISHES_CONFIG,
): LifeWish | null {
    if (!generalId) return null;
    const skills = [...pool.skillIds];
    const friends = pool.friendIds.filter((id) => id && id !== generalId);
    if (skills.length === 0 && friends.length === 0) return null;

    const h = lifeWishHash(`${seed}:${generalId}`);
    const top = topStatOf(stats);
    const preferred = top !== undefined ? cfg.preferredKindByTopStat[top] : undefined;
    let kind: LifeWishKind = preferred ?? (h % 2 === 0 ? 'learnSkill' : 'befriend');
    if (kind === 'learnSkill' && skills.length === 0) kind = 'befriend';
    if (kind === 'befriend' && friends.length === 0) kind = 'learnSkill';

    const values = cfg.kinds[kind].targetValues;
    const targetValue = values[(h >>> 8) % values.length];
    const targetId = kind === 'learnSkill'
        ? skills[(h >>> 4) % skills.length]
        : friends[(h >>> 4) % friends.length];

    return {
        kind,
        targetId,
        targetValue,
        icon: cfg.icons[kind],
        rewardKey: cfg.rewards[kind].rewardKey,
    };
}

/** 達成判定所需的唯讀狀態（由呼叫端提供） */
export interface LifeWishState {
    /** 本武將某技能目前等級 */
    skillLevel(skillId: string): number;
    /** 本武將與某人的配對好感 */
    affinity(friendId: string): number;
}

export function isWishDone(wish: LifeWish, state: LifeWishState): boolean {
    if (wish.kind === 'learnSkill') return state.skillLevel(wish.targetId) >= wish.targetValue;
    return state.affinity(wish.targetId) >= wish.targetValue;
}

/** 心願獎勵（依類型） */
export function lifeWishRewardOf(kind: LifeWishKind, cfg: LifeWishesConfig = LIFE_WISHES_CONFIG): LifeWishReward {
    return { ...cfg.rewards[kind] };
}

/** 讀檔正規化：非陣列／非字串丟棄，重複只留第一次，回傳新陣列。缺值＝空（沒領）。 */
export function normalizeLifeWishClaimed(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const v of raw) {
        if (typeof v !== 'string' || v.length === 0 || seen.has(v)) continue;
        seen.add(v);
        out.push(v);
    }
    return out;
}

export function isLifeWishClaimed(claimed: readonly string[], generalId: string): boolean {
    return claimed.includes(generalId);
}

/** 記下已領（不改動輸入）；已在內則回傳原內容的新複本 */
export function withLifeWishClaimed(claimed: readonly string[], generalId: string): string[] {
    return isLifeWishClaimed(claimed, generalId) ? [...claimed] : [...claimed, generalId];
}
