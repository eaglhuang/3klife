// @spec-source → 市井大街直屏「這裡有誰」清單（PROG-2-12457 第三批）
/**
 * LifeShopRoster — 點店門前，店裡有哪些武將（名字＋在做什麼）
 *
 * 只吃現有作息資料：武將的場景與已到達狀態。未到達（還在路上）的不列。
 * 開關 SHOP_ROSTER_ENABLED v12 起打開；畫面（Q 頭、面板）另接，不在本檔。
 */
export const SHOP_ROSTER_ENABLED = true;

export interface ShopRosterActor {
    readonly id: string;
    readonly name: string;
    readonly sceneId: string;
    readonly arrived: boolean;
    /** 目前在做的事（已翻成文字）；沒有就 null */
    readonly activity: string | null;
}

export interface ShopRosterEntry {
    readonly id: string;
    readonly name: string;
    readonly activity: string | null;
}

/** 店裡的武將，依名字排序；只列已到達該店的人 */
export function shopRoster(actors: readonly ShopRosterActor[], venueId: string): ShopRosterEntry[] {
    return actors
        .filter((a) => a.arrived && a.sceneId === venueId)
        .map((a) => ({ id: a.id, name: a.name, activity: a.activity }))
        .sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
}

