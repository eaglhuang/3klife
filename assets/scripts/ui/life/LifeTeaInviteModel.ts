// @spec-source → 新手開場規格書 §19（泡茶）；PROG-2-11993 請喝茶
/**
 * LifeTeaInviteModel — 泡完茶後請在場武將喝茶的純邏輯（不依賴 cc）
 *
 * 好感增量 = 茶的評等基本值 × 他對茶的喜好係數（喜好等級沿用送禮反應的 tag_tea 等級，見 GiftReactionService）。
 * 沒有喜好資料時當普通（neutral）。反應台詞走送禮反應台詞檔，找不到就由呼叫端退回通用句。
 * 數值由 data/life/tea-brewing.json 的 invite 段傳入，這裡不寫死。
 */
import type { TeaRating } from '../../core/systems/life/TeaBrewing';

export type TeaInviteLevel = 'loved' | 'liked' | 'neutral' | 'disliked';

export interface TeaInviteConfig {
    tag: string;
    friendship: Record<TeaRating, number>;
    levelMul: Record<TeaInviteLevel, number>;
}

const LEVELS: readonly TeaInviteLevel[] = ['loved', 'liked', 'neutral', 'disliked'];

/** 送禮反應等級字串轉茶的喜好等級；未知或缺值當普通 */
export function teaInviteLevelOf(raw: string | null | undefined): TeaInviteLevel {
    return (LEVELS as readonly string[]).includes(raw ?? '') ? (raw as TeaInviteLevel) : 'neutral';
}

/** 好感增量：基本值 × 喜好係數，四捨五入，不為負 */
export function teaInviteFriendship(rating: TeaRating, level: TeaInviteLevel, cfg: TeaInviteConfig): number {
    const base = cfg.friendship[rating] ?? 0;
    const mul = cfg.levelMul[level] ?? 1;
    return Math.max(0, Math.round(base * mul));
}

export interface TeaInviteDeps {
    levelOf(guestId: string): string | null;
    pickLine(guestId: string, level: TeaInviteLevel): string | null;
    addFriendship(guestId: string, delta: number, reason: string): void;
}

export interface TeaInviteResult {
    delta: number;
    level: TeaInviteLevel;
    /** 反應台詞；找不到回 null，呼叫端改顯示好感數字 */
    line: string | null;
}

export const TEA_INVITE_REASON = 'tea_invite';

/** 結算一次請喝茶：加好感、取反應台詞。好感為 0 時不呼叫 addFriendship。 */
export function applyTeaInvite(deps: TeaInviteDeps, guestId: string, rating: TeaRating, cfg: TeaInviteConfig): TeaInviteResult {
    const level = teaInviteLevelOf(deps.levelOf(guestId));
    const delta = teaInviteFriendship(rating, level, cfg);
    if (delta > 0) deps.addFriendship(guestId, delta, TEA_INVITE_REASON);
    return { delta, level, line: deps.pickLine(guestId, level) };
}
