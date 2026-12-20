/**
 * LifeVenueFigureArt — 店內全身小人圖路徑與缺圖退回（純函式，不依賴 cc；PROG-2-12532）
 *
 * 小人圖用現有 Q 版全身圖：resources 路徑 sprites/generals/chibi/<id 以底線>_chibi（例：guan-yu → guan_yu_chibi）。
 * 武將自己沒有圖時，不拿共用替身頂（避免全店長一樣），回 null 讓呼叫端畫現況小圓點；
 * 共用替身 generic_chibi 只在呼叫端明確要求時才用。
 */
export const CHIBI_DIR = 'sprites/generals/chibi';
export const GENERIC_CHIBI_PATH = `${CHIBI_DIR}/generic_chibi`;

/** 武將 id（guan-yu）→ Q 版全身圖路徑（不含副檔名，不保證存在） */
export function chibiPathOf(generalId: string): string {
    return `${CHIBI_DIR}/${generalId.replace(/-/g, '_')}_chibi`;
}

/**
 * 挑店內小人圖：自己的 Q 版圖存在就用；否則 allowGeneric 時用共用替身，再不然回 null（畫小圓點）。
 * exists 由呼叫端提供（resources 查得到才算）。
 */
export function pickVenueFigurePath(generalId: string, exists: (path: string) => boolean, allowGeneric = false): string | null {
    const own = chibiPathOf(generalId);
    if (exists(own)) return own;
    if (allowGeneric && exists(GENERIC_CHIBI_PATH)) return GENERIC_CHIBI_PATH;
    return null;
}

/** 缺圖清單：names 中沒有對應 Q 版圖檔的武將 id（haveFiles 為 chibi 目錄現有檔名，不含副檔名） */
export function missingChibiIds(generalIds: readonly string[], haveFiles: readonly string[]): string[] {
    const have = new Set(haveFiles);
    return generalIds.filter((id) => !have.has(`${id.replace(/-/g, '_')}_chibi`));
}
