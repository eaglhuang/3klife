// @spec-source → 武將生活系統；PROG-2-11913
/**
 * LifeActorHead — 生活圈走道 Q 頭的頭像來源與點擊台詞（純邏輯，無 Cocos 依賴）
 *
 * 頭像候選：Q 頭 → 立繪頭像 → Q 版全身圖裁臉；都缺就由畫面層沿用通用 Q 頭（彩色方塊臉），不略過該角色。
 * 點擊台詞：以角色 id 與點擊次數挑 i18n 鍵，不寫死文字。
 */

import { avatarPlaceholderPath } from '../../core/systems/GeneralArtPaths';

export const ACTOR_CHAT_LINE_COUNT = 4;

/** 頭像貼圖候選路徑（優先序由前到後；resources 路徑，不含副檔名） */
export function actorHeadPaths(realId: string): string[] {
    // 武將 id 用連字號（zhang-he），圖檔名用底線（zhang_he_avatar）
    const file = realId.replace(/-/g, '_');
    return [
        `sprites/generals/qhead/${file}_qhead/texture`,
        `sprites/generals/avatars/${file}_avatar/texture`,
        `sprites/generals/chibi/${file}_chibi/texture`,
    ];
}

const isChibi = (path: string): boolean => path.indexOf('/chibi/') >= 0;

/** Q 版全身圖的臉在哪：上緣置中的正方形（左上角原點）；不是全身圖回 null（整張用） */
export function faceCropOf(path: string, w: number, h: number): { x: number; y: number; size: number } | null {
    if (!isChibi(path)) return null;
    const size = Math.round(Math.min(w, h * 0.48));
    return { x: Math.floor((w - size) / 2), y: 0, size };
}

/** 取第一個存在的候選；全缺回 null（呼叫端改用通用 Q 頭） */
export function pickActorHeadPath(realId: string, exists: (path: string) => boolean): string | null {
    for (const p of actorHeadPaths(realId)) if (exists(p)) return p;
    return null;
}

/** 大頭退路：候選都缺時用頭像圓框（未知頭像，依性別男女版），回傳的圖一定存在 */
export function bigHeadFallbackPath(realId: string, exists: (path: string) => boolean, female = false): string {
    return pickActorHeadPath(realId, exists) ?? avatarPlaceholderPath(female ? '女' : '男');
}

/**
 * 大街大頭圖路徑（依視角）：只有直屏大頭視角（portrait）才退頭像圓框；
 * 橫向維持改前行為：沒有大頭圖回 null，呼叫端照舊用 Q 版全身圖。
 */
export function bigHeadStreetPath(realId: string, exists: (path: string) => boolean, portrait: boolean, female = false): string | null {
    if (portrait) return bigHeadFallbackPath(realId, exists, female);
    return pickActorHeadPath(realId, exists);
}

/** 左側頭像欄（方形）用：立繪頭像優先，沒有才用 Q 頭 */
export function pickPortraitPath(realId: string, exists: (path: string) => boolean): string | null {
    const paths = actorHeadPaths(realId);
    for (const p of [paths[1], paths[0], paths[2]]) if (exists(p)) return p;
    return null;
}

/** 孩子的父／母（取自血脈圖；一般武將為 null，不借臉） */
export interface ActorParents { readonly father: string | null; readonly mother: string | null }

/** 頭像來源：path 為 null 時由畫面層用通用圖；borrowed＝借了父母的臉；sourceId＝借來的那位 id */
export interface HeadPick { readonly path: string | null; readonly borrowed: boolean; readonly sourceId: string | null }

/**
 * 頭像候選順序：本人頭像 → 孩子的父 → 孩子的母 → 本人全身圖裁臉 → null（通用頭像）。
 * 只有傳入父母資料（孩子）才會借；借來時名字仍是孩子自己的。女兒只借母親。
 */
export function pickHeadWithParents(realId: string, parents: ActorParents | null, exists: (path: string) => boolean, female = false): HeadPick {
    const own = pickPortraitPath(realId, exists);
    if (own && !isChibi(own)) return { path: own, borrowed: false, sourceId: null };
    for (const pid of [female ? null : parents?.father ?? null, parents?.mother ?? null]) {
        if (!pid) continue;
        const p = pickPortraitPath(pid, exists);
        if (p && !isChibi(p)) return { path: p, borrowed: true, sourceId: pid };
    }
    return { path: own, borrowed: false, sourceId: null };
}

/** 點 Q 頭跳的台詞鍵：同一人連點會輪流換句 */
export function actorChatKey(actorId: string, tapCount: number): string {
    let h = 0;
    for (let i = 0; i < actorId.length; i++) h = (h * 31 + actorId.charCodeAt(i)) >>> 0;
    return `life.street.chat.${(h + tapCount) % ACTOR_CHAT_LINE_COUNT}`;
}
