/**
 * StreetWishBadge — 市井大街武將頭上「心願達成、尚未領取」圖示的判斷（純邏輯，不依賴 cc）
 *
 * 職責：由武將屬性、候選武將、已領清單、達成狀態讀取器，判斷該武將是否要顯示 ★ 圖示（可領取）。
 * 不負責：領取獎勵（GameSession.claimLifeWish）、畫圖與泡泡（StreetQHeadProto）。
 * 心願推導與達成判定沿用 core/life/LifeWishes.ts，與 claimLifeWish 同一套規則，兩邊不會對不上。
 */
import { LIFE_WISHES_CONFIG, deriveWish, isLifeWishClaimed, isWishDone } from '../../core/life/LifeWishes';
import type { LifeWish, LifeWishState, LifeWishesConfig } from '../../core/life/LifeWishes';

/** 心願計算用到的屬性鍵（與 GameSession.claimLifeWish 的 stats 一致） */
export const WISH_STAT_KEYS = ['str', 'int', 'lea', 'pol', 'cha'] as const;

/** 由武將資料取心願用屬性；缺值補 0 */
export function wishStatsOf(g: { str?: number; int?: number; lea?: number; pol?: number; cha?: number }): Record<string, number> {
    const out: Record<string, number> = {};
    for (const k of WISH_STAT_KEYS) out[k] = g[k] ?? 0;
    return out;
}

export interface WishBadgeInput {
    generalId: string;
    stats: Readonly<Record<string, number>>;
    /** 可結交的武將候選（排除自己由 deriveWish 處理） */
    friendIds: readonly string[];
    /** 生活技能 id 清單（與 GameSession 用的 DEFAULT_LIFE_SKILLS 相同） */
    skillIds: readonly string[];
    /** 已領取的武將 id（session.lifeWishClaimed） */
    claimed: readonly string[];
    state: LifeWishState;
    cfg?: LifeWishesConfig;
}

/** 該武將今天的心願（確定性；沒有候選回 null） */
export function wishOfBadge(input: WishBadgeInput): LifeWish | null {
    const cfg = input.cfg ?? LIFE_WISHES_CONFIG;
    return deriveWish(input.generalId, input.stats, cfg.seed, { skillIds: input.skillIds, friendIds: input.friendIds }, cfg);
}

/** 心願已達成且尚未領取 → 顯示圖示（可點擊領取） */
export function isWishBadgeVisible(input: WishBadgeInput): boolean {
    if (!input.generalId) return false;
    if (isLifeWishClaimed(input.claimed, input.generalId)) return false;
    const wish = wishOfBadge(input);
    return wish !== null && isWishDone(wish, input.state);
}

/** 圖示字元（沿用 life-wishes.json 的 achieved 欄位） */
export function wishBadgeIcon(cfg: LifeWishesConfig = LIFE_WISHES_CONFIG): string {
    return cfg.icons.achieved;
}
