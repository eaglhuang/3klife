// @spec-source → 生活技能升級作品 §送人（doc_spec_1499 送禮段）：基本值依階 giftFriendship、對口 ×giftLikeTagMul、愛好 ×giftHobbyMul、厭惡只給一半
/**
 * GiftWorkAffection — 生活作品送人的好感增量（純邏輯，不依賴 cc）
 *
 * 規則（規格 §送人）：
 * - 基本值：作品品質對應的 giftFriendship（粗製 2／良品 4／精品 7／極品 12）。
 * - 對口：收禮者 life-profile 的 likes 含作品任一 tag，×likeTagMul（2）。
 * - 愛好：收禮者對作品任一製作技能是 hobby（life-skills-profile），再 ×hobbyMul（2）。對口與愛好可疊，最多 ×4。
 * - 厭惡：收禮者 dislikes 含作品任一 tag，不加成，只給基本值的一半（向下取整）。
 *
 * 暫定（規格沒寫清楚，待 PM 確認）：厭惡時不再套愛好加成；作品 tag 由製作技能的分類 tag 合併而來。
 *
 * Unity 對照：像一張查表 ScriptableObject（禮物權重表），收禮者與作品各給一組欄位，算一次增量即可。
 */
import { resolveGiftTaste } from '../life/GeneralPrefsWire';
import type { GeneralPrefsTable } from '../life/GeneralPrefs';
import worksData from '../../../resources/data/life-skill-works.json';
import lifeProfileData from '../../../resources/data/life-profile.json';
import lifeSkillsProfileData from '../../../resources/data/life-skills-profile.json';

export const GIFT_WORK_QUALITY_ORDER = ['rough', 'good', 'fine', 'heirloom'] as const;
export type GiftWorkQuality = (typeof GIFT_WORK_QUALITY_ORDER)[number];
export type GiftWorkLevel = 'loved' | 'liked' | 'neutral' | 'disliked';

export interface GiftWorkRules {
    readonly friendship: readonly number[];
    readonly likeTagMul: number;
    readonly hobbyMul: number;
}

/** 收禮者偏好：likes／dislikes 為 tag_* 標籤；hobby 為 true 時表示作品的製作技能有愛好。 */
export interface GiftReceiverTaste {
    readonly likes: readonly string[];
    readonly dislikes: readonly string[];
    readonly hobby: boolean;
}

export interface GiftWorkDelta {
    readonly delta: number;
    readonly level: GiftWorkLevel;
    readonly tags: readonly string[];
}

interface SkillTagSource {
    readonly skills: Readonly<Record<string, { tags?: readonly string[] }>>;
    readonly giftFriendship: readonly number[];
    readonly giftLikeTagMul: number;
    readonly giftHobbyMul: number;
}

/** 預設規則取自 life-skill-works.json（與數值表同一份）。 */
export const DEFAULT_GIFT_WORK_RULES: GiftWorkRules = {
    friendship: (worksData as unknown as SkillTagSource).giftFriendship,
    likeTagMul: (worksData as unknown as SkillTagSource).giftLikeTagMul,
    hobbyMul: (worksData as unknown as SkillTagSource).giftHobbyMul,
};

/** 作品的送禮 tag：製作技能在 life-skill-works.json 的分類 tag 合併去重（順序保留）。 */
export function giftTagsOfSkills(skillIds: readonly string[], skills: SkillTagSource['skills'] = (worksData as unknown as SkillTagSource).skills): string[] {
    const out: string[] = [];
    for (const id of skillIds) {
        for (const tag of skills[id]?.tags ?? []) if (!out.includes(tag)) out.push(tag);
    }
    return out;
}

/** 品質字串轉階索引（0～3）；未知品質當粗製。 */
export function giftQualityIndex(quality: string): number {
    const i = (GIFT_WORK_QUALITY_ORDER as readonly string[]).indexOf(quality);
    return i < 0 ? 0 : i;
}

/** 收禮者口味：likes／dislikes 讀 life-profile.json，hobby 讀 life-skills-profile.json（作品任一製作技能為愛好即 true）。 */
export function giftTasteOf(generalId: string, makerSkillIds: readonly string[], prefs?: GeneralPrefsTable | null): GiftReceiverTaste {
    // life-profile 用生活層 id（zhang_fei），正式名冊 id 是 zhang-fei；life-skills-profile 用正式 id
    const profile = (lifeProfileData as unknown as { generals: Record<string, { likes?: string[]; dislikes?: string[] }> }).generals[generalId.replace(/-/g, '_')];
    const hobbies = (lifeSkillsProfileData as unknown as { generals: Record<string, { hobby?: string[] }> }).generals[generalId]?.hobby ?? [];
    const taste = resolveGiftTaste(prefs, generalId, { likes: profile?.likes ?? [], dislikes: profile?.dislikes ?? [] });
    return {
        likes: taste.likes,
        dislikes: taste.dislikes,
        hobby: makerSkillIds.some((s) => hobbies.includes(s)),
    };
}

/** 算一件作品送給某位武將的好感增量與喜好等級。 */
export function giftWorkDelta(
    quality: string,
    tags: readonly string[],
    taste: GiftReceiverTaste,
    rules: GiftWorkRules = DEFAULT_GIFT_WORK_RULES,
): GiftWorkDelta {
    const base = rules.friendship[giftQualityIndex(quality)] ?? 0;
    const disliked = tags.some((t) => taste.dislikes.includes(t));
    if (disliked) return { delta: Math.floor(base / 2), level: 'disliked', tags: [...tags] };
    const liked = tags.some((t) => taste.likes.includes(t));
    let mul = 1;
    if (liked) mul *= rules.likeTagMul;
    if (taste.hobby) mul *= rules.hobbyMul;
    const level: GiftWorkLevel = liked && taste.hobby ? 'loved' : liked ? 'liked' : 'neutral';
    return { delta: base * mul, level, tags: [...tags] };
}
