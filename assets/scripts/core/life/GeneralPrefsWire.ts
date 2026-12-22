/**
 * GeneralPrefsWire.ts — 武將喜好表（general-prefs）接到送禮、請喝茶、作息的純邏輯
 *
 * 規則：先查 general-prefs，查不到（沒這位武將）才退回呼叫端給的 life-profile 資料。
 * 不負責：表格驗證與讀取（GeneralPrefs.ts）、送禮好感本體（GiftAffection.ts）、挑場景（LifeSceneChooser.ts）。
 */
import { getGeneralPrefs, type GeneralChronotype, type GeneralPrefsTable } from './GeneralPrefs';

export interface GiftTasteLists {
    likes: readonly string[];
    dislikes: readonly string[];
}

/** 武將 id 兩種寫法（zhang-fei／zhang_fei）都接受，表內用底線。 */
function prefsKey(generalId: string): string {
    return generalId.replace(/-/g, '_');
}

/** 送禮喜好：prefs 有這位武將就用它，否則用 life-profile 的 likes／dislikes。 */
export function resolveGiftTaste(
    table: GeneralPrefsTable | null | undefined,
    generalId: string,
    fallback: GiftTasteLists,
): GiftTasteLists {
    const p = table ? getGeneralPrefs(table, prefsKey(generalId)) : null;
    return p ? { likes: p.likes, dislikes: p.dislikes } : fallback;
}

/** 請喝茶時喜歡茶（likes 含 tag_tea）的好感倍率；討厭茶只給一半。 */
export const TEA_LIKE_MUL = 2;
export const TEA_DISLIKE_MUL = 0.5;
const TEA_TAG = 'tag_tea';

export type TeaTaste = 'like' | 'dislike' | 'neutral';

/** 對方對茶的態度；查不到武將視為 neutral（一般好感）。 */
export function teaTasteOf(table: GeneralPrefsTable | null | undefined, generalId: string): TeaTaste {
    const p = table ? getGeneralPrefs(table, prefsKey(generalId)) : null;
    if (!p) return 'neutral';
    if (p.likes.includes(TEA_TAG)) return 'like';
    if (p.dislikes.includes(TEA_TAG)) return 'dislike';
    return 'neutral';
}

/** 請喝茶的好感增量：基本值依喜好倍率，向下取整、不小於 0。 */
export function teaInviteAffection(table: GeneralPrefsTable | null | undefined, generalId: string, base: number): number {
    const mul = { like: TEA_LIKE_MUL, dislike: TEA_DISLIKE_MUL, neutral: 1 }[teaTasteOf(table, generalId)];
    return Math.max(0, Math.floor(base * mul));
}

/** 作息在挑場景時的有效類型：early 早出晚歸、night 晚出；normal 或查不到照 life-profile（day／night）。 */
export type EffectiveChronotype = 'early' | 'day' | 'night';

export function effectiveChronotype(
    table: GeneralPrefsTable | null | undefined,
    generalId: string,
    profileChronotype: 'day' | 'night',
): EffectiveChronotype {
    const p = table ? getGeneralPrefs(table, prefsKey(generalId)) : null;
    const c: GeneralChronotype | null = p ? p.chronotype : null;
    if (c === 'early') return 'early';
    if (c === 'night') return 'night';
    return profileChronotype;
}

/**
 * 精力結算用的作息（drainMulBySlot 只有 day／night 兩張表）：有效作息是 night 才算晚出，early 與 day 都算日間。
 * 與 effectiveChronotype 同一來源，丟到店家、挑場所、精力結算三處判斷一致。
 */
export function energyChronotypeOf(
    table: GeneralPrefsTable | null | undefined,
    generalId: string,
    profileChronotype: 'day' | 'night',
): 'day' | 'night' {
    return effectiveChronotype(table, generalId, profileChronotype) === 'night' ? 'night' : 'day';
}

/** 早出晚歸：早上（時段 1、2）加重，傍晚到晚上照常不縮（晚歸）。 */
export const EARLY_SLOT_FIT: Readonly<Record<string, number>> = {
    '1': 1.3, '2': 1.15, '3': 1, '4': 1, '5': 1.05, '6': 1, '7': 1,
};
