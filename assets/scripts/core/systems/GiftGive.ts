/**
 * GiftGive — 送禮（PROG-2-11409，純邏輯，不依賴 cc）
 *
 * 流程：從背包扣一件成品 → 依成品的送禮標籤挑出「對這位武將最有利」的一個標籤
 * （喜歡優先、其次一般、最後討厭）→ 依語氣加好感 → 回傳反應文字。
 *
 * 好感的實際寫入由呼叫端（GameSession）負責；這裡只算結果，方便測試。
 * 數值在 resources/data/gift-preference-hint.json（lovedGain／neutralGain／dislikedGain）。
 */
import { consumeItem, type PlayerInventory } from './PlayerInventory';
import { giftReactionTone, type GiftPreferenceProfile, type GiftReactionTone } from './GiftPreferenceHint';
import { GIFT_AFFECTION_MAX, GIFT_AFFECTION_MIN } from './GiftAffection';

export interface GiftGains {
    lovedGain: number;
    neutralGain: number;
    dislikedGain: number;
}

export type GiveGiftStatus = 'ok' | 'no-item' | 'not-gift-item';

export interface GiveGiftResult {
    status: GiveGiftStatus;
    /** 扣掉物品後的背包；status 非 ok 時等於傳入的背包 */
    inventory: PlayerInventory;
    /** 挑中的送禮標籤；無則為 null */
    tag: string | null;
    tone: GiftReactionTone | null;
    /** 本次加的好感（尚未夾上限，寫入時由 applyGiftAffection 夾 0~100） */
    gain: number;
    /** 反應文字（GiftReactionService 取句；取不到為 null，由畫面退回通用文字） */
    text: string | null;
}

export interface GiveGiftInput {
    generalId: string;
    itemId: string;
    itemTags: readonly string[];
    inventory: PlayerInventory;
    profile: GiftPreferenceProfile;
    gains: GiftGains;
    /** 依武將、標籤、語氣取反應句；回傳 null 表示沒有句子 */
    react?: (generalId: string, tag: string, tone: GiftReactionTone) => string | null;
}

const TONE_ORDER: readonly GiftReactionTone[] = ['loved', 'neutral', 'disliked'];

/** 讀取加好感數值：缺欄位或非數字就用預設；夾在 0~100 的整數。 */
export function parseGiftGains(raw: unknown): GiftGains {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const read = (key: string, fallback: number): number => {
        const n = Number(obj[key]);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(GIFT_AFFECTION_MAX, Math.max(GIFT_AFFECTION_MIN, Math.floor(n)));
    };
    return {
        lovedGain: read('lovedGain', 12),
        neutralGain: read('neutralGain', 6),
        dislikedGain: read('dislikedGain', 2),
    };
}

/** 從成品的標籤挑一個送禮標籤：喜歡 > 一般 > 討厭；同級取第一個。標籤為空回 null。 */
export function pickGiftTag(itemTags: readonly string[], profile: GiftPreferenceProfile): { tag: string; tone: GiftReactionTone } | null {
    if (itemTags.length === 0) return null;
    let best: { tag: string; tone: GiftReactionTone } | null = null;
    for (const tag of itemTags) {
        const tone = giftReactionTone(profile, tag);
        if (!best || TONE_ORDER.indexOf(tone) < TONE_ORDER.indexOf(best.tone)) best = { tag, tone };
    }
    return best;
}

/** 好感增量：依語氣對應 gains 的三個數值。 */
export function giftGainOf(tone: GiftReactionTone, gains: GiftGains): number {
    if (tone === 'loved') return gains.lovedGain;
    if (tone === 'disliked') return gains.dislikedGain;
    return gains.neutralGain;
}

/** 送禮一次：扣物品、挑標籤、算好感增量、取反應文字。不寫入任何狀態。 */
export function resolveGiveGift(input: GiveGiftInput): GiveGiftResult {
    const unchanged = (status: GiveGiftStatus): GiveGiftResult => ({
        status, inventory: input.inventory, tag: null, tone: null, gain: 0, text: null,
    });
    const picked = pickGiftTag(input.itemTags, input.profile);
    if (!picked) return unchanged('not-gift-item');
    const next = consumeItem(input.inventory, input.itemId, 1);
    if (next === null) return unchanged('no-item');
    const gain = giftGainOf(picked.tone, input.gains);
    const text = input.react ? input.react(input.generalId, picked.tag, picked.tone) : null;
    return { status: 'ok', inventory: next, tag: picked.tag, tone: picked.tone, gain, text };
}

/** 畫面用：武將喜好資料（缺資料時給空喜好）。 */
export function profileOrEmpty(profile: Partial<GiftPreferenceProfile> | undefined): GiftPreferenceProfile {
    return { likes: profile?.likes ?? [], dislikes: profile?.dislikes ?? [] };
}
