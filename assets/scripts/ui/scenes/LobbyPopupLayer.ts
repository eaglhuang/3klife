// 大廳彈窗層序（PROG-2-11137）：純函式，不碰 cc。
// 背景掛載、戰後取回停放節點時，大廳殿內（LobbyHallHost）常比彈窗晚掛而蓋在彈窗上，
// 玩家看不到季報、日報、紅顏來信等彈窗。這裡算出「哪些彈窗要抬到殿內之上」，由 LobbyScene 照順序抬。

/** 必須壓在大廳殿內之上的彈窗宿主，由下到上的相對層序（後面的在上面）。 */
export const LOBBY_POPUP_HOST_ORDER: readonly string[] = [
    'Year1GoalsHost',
    'RedFaceShowcaseHost',
    'SeasonChronicleHost',
    'DailyReportHost',
    'OpeningOfferHost',
];

export const LOBBY_HALL_HOST_NAME = 'LobbyHallHost';

export interface LobbyLayerChild {
    readonly name: string;
    readonly active: boolean;
}

/**
 * 依目前子節點順序（由下到上），回傳要抬到最上層的彈窗宿主名單（依原本相對順序，新的在最後）。
 * 只抬「啟用中」而且「排在殿內之下」的彈窗；殿內不存在或沒有彈窗被蓋住就回空陣列。
 * 若被蓋的彈窗只有一部分，仍依目前相對順序整批抬，避免彈窗彼此順序被打亂。
 */
export function planPopupsAboveHall(children: readonly LobbyLayerChild[], popupNames: readonly string[] = LOBBY_POPUP_HOST_ORDER): string[] {
    const hallIndex = children.findIndex((c) => c.name === LOBBY_HALL_HOST_NAME);
    if (hallIndex < 0) return [];
    const popups = new Set(popupNames);
    const covered = children.some((c, i) => i < hallIndex && c.active && popups.has(c.name));
    if (!covered) return [];
    return children.filter((c) => c.active && popups.has(c.name)).map((c) => c.name);
}
