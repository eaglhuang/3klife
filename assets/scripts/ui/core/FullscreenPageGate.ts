/**
 * 全畫面頁（學府入學／修業）開啟時，大廳浮層與日報、季報要讓位，關閉後再回來。
 * 節點名單與判斷獨立成純函式，不依賴 cc，方便單元測試。
 *
 * 事故（12/09 整合截圖）：修業畫面開著時，首年目標面板與榮譽牆仍蓋在上方；
 * 從 qa 直入或修業入口進入時，三國日報與季報又先蓋住畫面。
 */

/** 會蓋住大廳、需要整頁顯示的宿主（學府入學、修業、內政、出征編制）；名稱與 LobbyScene 掛載時的節點名一致 */
export const FULLSCREEN_PAGE_NODE_NAMES: ReadonlySet<string> = new Set([
    'AcademyEnrollHost',
    'AcademySessionHost',
    'DomesticHost',
    'SortieSetupHost',
]);

/** 全畫面頁開啟時要暫時隱藏的大廳浮層（首年目標面板、榮譽牆全頁與入口；入口名同 LobbyEntryButtons 的 HONOR_WALL_ENTRY_NODE_NAME） */
export const LOBBY_OVERLAY_NODE_NAMES: readonly string[] = [
    'Year1GoalsHost',
    'HonorWallHost',
    'HonorWallEntry',
];

export interface NamedActiveNode {
    readonly name: string;
    readonly activeInHierarchy: boolean;
}

/** 任一全畫面頁節點在畫面上顯示中，就視為全畫面頁開啟 */
export function isFullscreenPageOpen(children: ReadonlyArray<NamedActiveNode>): boolean {
    return children.some((child) => FULLSCREEN_PAGE_NODE_NAMES.has(child.name) && child.activeInHierarchy);
}

/** 節點名是否為需要監看的全畫面頁宿主 */
export function isFullscreenPageNode(name: string): boolean {
    return FULLSCREEN_PAGE_NODE_NAMES.has(name);
}
