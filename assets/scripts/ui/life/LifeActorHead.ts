// @spec-source → 武將生活系統；PROG-2-11913
/**
 * LifeActorHead — 生活圈走道 Q 頭的頭像來源與點擊台詞（純邏輯，無 Cocos 依賴）
 *
 * 頭像候選：Q 頭 → 立繪頭像；兩者都缺就由畫面層沿用通用 Q 頭（彩色方塊臉），不略過該角色。
 * 點擊台詞：以角色 id 與點擊次數挑 i18n 鍵，不寫死文字。
 */

export const ACTOR_CHAT_LINE_COUNT = 4;

/** 頭像貼圖候選路徑（優先序由前到後；resources 路徑，不含副檔名） */
export function actorHeadPaths(realId: string): string[] {
    // 武將 id 用連字號（zhang-he），圖檔名用底線（zhang_he_avatar）
    const file = realId.replace(/-/g, '_');
    return [
        `sprites/generals/qhead/${file}_qhead/texture`,
        `sprites/generals/avatars/${file}_avatar/texture`,
    ];
}

/** 取第一個存在的候選；全缺回 null（呼叫端改用通用 Q 頭） */
export function pickActorHeadPath(realId: string, exists: (path: string) => boolean): string | null {
    for (const p of actorHeadPaths(realId)) if (exists(p)) return p;
    return null;
}

/** 左側頭像欄（方形）用：立繪頭像優先，沒有才用 Q 頭 */
export function pickPortraitPath(realId: string, exists: (path: string) => boolean): string | null {
    for (const p of actorHeadPaths(realId).reverse()) if (exists(p)) return p;
    return null;
}

/** 點 Q 頭跳的台詞鍵：同一人連點會輪流換句 */
export function actorChatKey(actorId: string, tapCount: number): string {
    let h = 0;
    for (let i = 0; i < actorId.length; i++) h = (h * 31 + actorId.charCodeAt(i)) >>> 0;
    return `life.street.chat.${(h + tapCount) % ACTOR_CHAT_LINE_COUNT}`;
}
