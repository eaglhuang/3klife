/**
 * GiftPreferenceHint — 送禮喜好提示（PROG-2-11378，純邏輯，不依賴 cc）
 *
 * - 好感 ≥ hintAt：詳情頁只揭露一項喜好（「好像喜歡○○」）。
 * - 好感 ≥ fullAt：揭露全部喜好與討厭。
 * - 送到喜歡的禮物：回傳 loved 語氣，畫面據此顯示開心反應文字（文字 key 見 GIFT_LOVED_REACTION_KEY）。
 *
 * 門檻在 resources/data/gift-preference-hint.json；本檔只做判斷，不改送禮好感本身（GiftAffection.ts）。
 */

export interface GiftPreferenceHintConfig {
    hintAt: number;
    fullAt: number;
}

export interface GiftPreferenceProfile {
    likes: readonly string[];
    dislikes: readonly string[];
}

export type GiftPreferenceLevel = 0 | 1 | 2;
export type GiftReactionTone = 'loved' | 'neutral' | 'disliked';

export interface GiftPreferenceView {
    level: GiftPreferenceLevel;
    /** level 1 時揭露的單一喜好（只一項）；其餘情況為 null */
    hintLike: string | null;
    /** level 2 才有全部喜好，其餘為空 */
    likes: string[];
    /** level 2 才有全部討厭，其餘為空 */
    dislikes: string[];
}

/** 送到喜歡的禮物時的開心反應文字 key（四語系在 parts/T15.*.json） */
export const GIFT_LOVED_REACTION_KEY = 'life.gift.react.loved';
/** 詳情頁提示句 key（含 {tag} 參數，四語系在 parts/T15.*.json） */
export const GIFT_HINT_LIKE_KEY = 'life.gift.hint.like';

const SCORE_MIN = 0;
const SCORE_MAX = 100;

function clampScore(value: number): number {
    return Number.isFinite(value) ? Math.min(SCORE_MAX, Math.max(SCORE_MIN, value)) : SCORE_MIN;
}

/** 讀取門檻設定：數值夾在 0~100；hintAt 必須小於 fullAt，否則丟錯（資料有誤要早點發現）。 */
export function parseGiftPreferenceHintConfig(raw: unknown): GiftPreferenceHintConfig {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof GiftPreferenceHintConfig, unknown>>;
    const hintAt = clampScore(Number(obj.hintAt));
    const fullAt = clampScore(Number(obj.fullAt));
    if (!(hintAt < fullAt)) throw new Error(`gift-preference-hint：hintAt(${hintAt}) 必須小於 fullAt(${fullAt})`);
    return { hintAt, fullAt };
}

/**
 * 詳情頁要顯示的喜好內容。
 * hasName：只揭露畫面有顯示名稱的標籤（沒有名稱就跳過，避免顯示原始 id）；預設全部視為有名稱。
 */
export function giftPreferenceView(
    profile: GiftPreferenceProfile,
    affection: number,
    cfg: GiftPreferenceHintConfig,
    hasName: (tag: string) => boolean = () => true,
): GiftPreferenceView {
    const score = clampScore(affection);
    if (score >= cfg.fullAt) {
        return { level: 2, hintLike: null, likes: [...profile.likes], dislikes: [...profile.dislikes] };
    }
    if (score >= cfg.hintAt) {
        const hintLike = profile.likes.find((tag) => hasName(tag)) ?? null;
        return { level: 1, hintLike, likes: [], dislikes: [] };
    }
    return { level: 0, hintLike: null, likes: [], dislikes: [] };
}

/** 送這個禮物時的反應語氣：在喜好中為 loved，在討厭中為 disliked，其餘 neutral。 */
export function giftReactionTone(profile: GiftPreferenceProfile, tag: string): GiftReactionTone {
    if (profile.likes.includes(tag)) return 'loved';
    if (profile.dislikes.includes(tag)) return 'disliked';
    return 'neutral';
}
