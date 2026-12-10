// @spec-source → Q版武將作息表與喜好查看規格書 §13 男武將收禮好感的用途（12/09 使用者裁決，PROG-2-11453）；卡號 PROG-2-11543
/**
 * AffinityEffects — 男武將收禮好感的四種用途（純邏輯，不依賴 cc）
 *
 * 好感（friendship）沿用 FriendshipService 的友誼值（-100～100）。數值全在
 * resources/data/relationship/affinity-effects-tuning.json（暫定）。
 *
 * 四種用途：
 * 1. 忠誠上升：好感達門檻，忠誠加成（有每季上限；鎖定忠誠不加）。
 * 2. 解鎖專屬對話與事件：輸出本次新解鎖的清單（鍵為 generalId:unlockId）。
 * 3. 戰場士氣加成：只給數值函式，不改戰場檔（戰場專家接線）。
 * 4. 私塾／結拜資格判斷。
 *
 * 範圍：只適用男武將（gender === '男'），其他性別一律回傳無效果。
 * 女武將沿用既有結緣流程，不在本模組範圍。
 *
 * Unity 對照：像一張查表曲線（好感當 X 軸），每個用途各取一欄輸出，存檔與扣款由呼叫端負責。
 */
import type { GeneralLoyalty } from '../../models/GeneralUnit';
import { LOYALTY_MAX } from '../GeneralLoyalty';
import tuningJson from '../../../../resources/data/relationship/affinity-effects-tuning.json';

interface LoyaltyTier { minFriendship: number; loyaltyGain: number }
interface UnlockItem { id: string; kind: 'dialogue' | 'event'; minFriendship: number; i18nKey: string }
interface MoraleTier { minFriendship: number; morale: number }

export interface AffinityTuning {
    status: string;
    scopeGender: string;
    friendshipRange: { min: number; max: number };
    loyalty: { seasonalCap: number; tiers: LoyaltyTier[] };
    unlocks: { items: UnlockItem[] };
    morale: { cap: number; tiers: MoraleTier[] };
    eligibility: { privateSchoolMinFriendship: number; swornBrotherMinFriendship: number };
}

const TUNING = tuningJson as AffinityTuning;

export const AFFINITY_SCOPE_GENDER: string = TUNING.scopeGender;

/** 只適用男武將；其他性別（含未知）一律無效果 */
export function isAffinityScope(gender: string | undefined): boolean {
    return gender === AFFINITY_SCOPE_GENDER;
}

function clampFriendship(value: number): number {
    const { min, max } = TUNING.friendshipRange;
    if (!Number.isFinite(value)) return 0;
    return Math.min(max, Math.max(min, value));
}

/** 取「好感已達門檻」中門檻最高的那一段；沒有則 undefined */
function highestTier<T extends { minFriendship: number }>(tiers: readonly T[], friendship: number): T | undefined {
    let best: T | undefined;
    for (const tier of tiers) {
        if (friendship >= tier.minFriendship && (!best || tier.minFriendship >= best.minFriendship)) best = tier;
    }
    return best;
}

export interface AffinityLoyaltyInput {
    gender: string | undefined;
    friendship: number;
    loyalty: Readonly<GeneralLoyalty>;
    /** 本季已經由好感加過的忠誠量（呼叫端每季重置） */
    gainedThisSeason: number;
}

export interface AffinityLoyaltyResult {
    /** 本次實際加的忠誠量（0 表示無效果） */
    gain: number;
    /** 加完後的忠誠值（不改輸入） */
    newValue: number;
}

/** 用途一：好感轉忠誠加成。鎖定忠誠（轉蛋）、非男武將、未達門檻、本季已滿上限，都回 gain 0。 */
export function affinityLoyaltyGain(input: AffinityLoyaltyInput): AffinityLoyaltyResult {
    const current = input.loyalty.value;
    if (!isAffinityScope(input.gender) || input.loyalty.isLocked) return { gain: 0, newValue: current };
    const tier = highestTier(TUNING.loyalty.tiers, clampFriendship(input.friendship));
    if (!tier) return { gain: 0, newValue: current };
    const seasonRoom = Math.max(0, TUNING.loyalty.seasonalCap - Math.max(0, input.gainedThisSeason));
    const gain = Math.max(0, Math.min(tier.loyaltyGain, seasonRoom, LOYALTY_MAX - current));
    return { gain, newValue: current + gain };
}

export interface AffinityUnlock {
    /** 解鎖鍵：generalId:unlockId */
    key: string;
    generalId: string;
    unlockId: string;
    kind: 'dialogue' | 'event';
    i18nKey: string;
}

export interface AffinityUnlockInput {
    gender: string | undefined;
    generalId: string;
    friendship: number;
    /** 已解鎖的解鎖鍵清單（存檔內容） */
    alreadyUnlocked: readonly string[];
}

/** 用途二：本次新解鎖的對話／事件清單（已解鎖者不重複輸出）。 */
export function affinityNewUnlocks(input: AffinityUnlockInput): AffinityUnlock[] {
    if (!isAffinityScope(input.gender) || !input.generalId) return [];
    const friendship = clampFriendship(input.friendship);
    const done = new Set(input.alreadyUnlocked);
    const out: AffinityUnlock[] = [];
    for (const item of TUNING.unlocks.items) {
        if (friendship < item.minFriendship) continue;
        const key = `${input.generalId}:${item.id}`;
        if (done.has(key)) continue;
        out.push({ key, generalId: input.generalId, unlockId: item.id, kind: item.kind, i18nKey: item.i18nKey });
    }
    return out;
}

export interface AffinityMoraleInput {
    gender: string | undefined;
    friendship: number;
}

/** 用途三：戰場士氣小幅加成（整數士氣點，封頂 morale.cap）。非男武將或未達門檻回 0。 */
export function affinityMoraleBonus(input: AffinityMoraleInput): number {
    if (!isAffinityScope(input.gender)) return 0;
    const tier = highestTier(TUNING.morale.tiers, clampFriendship(input.friendship));
    if (!tier) return 0;
    return Math.min(TUNING.morale.cap, tier.morale);
}

export interface AffinityEligibility {
    privateSchool: boolean;
    swornBrother: boolean;
}

export interface AffinityEligibilityInput {
    gender: string | undefined;
    friendship: number;
}

/** 用途四：是否有資格邀請上私塾、結拜。非男武將兩項皆 false。 */
export function affinityEligibility(input: AffinityEligibilityInput): AffinityEligibility {
    if (!isAffinityScope(input.gender)) return { privateSchool: false, swornBrother: false };
    const friendship = clampFriendship(input.friendship);
    const { privateSchoolMinFriendship, swornBrotherMinFriendship } = TUNING.eligibility;
    return {
        privateSchool: friendship >= privateSchoolMinFriendship,
        swornBrother: friendship >= swornBrotherMinFriendship,
    };
}
