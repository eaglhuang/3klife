// @spec-source → 商城首頁新版型（PROG-2-12464）
/** ShopHomeWire — 商城首頁新版的獨立開關；預設關、不接線、不碰 LobbyScene。入口 id 對應 LobbyCityHubController 的 shop／warehouse／itemBag／seasonPass。 */
import type { ShopHomeId } from './ShopHomeModel';

export const SHOP_HOME_SWITCH = { enabled: false };

/** 舊大廳選單的 id 對應（轉蛋不在商會總覽內，另有轉蛋頁） */
export const SHOP_HOME_HUB_IDS: readonly ShopHomeId[] = ['shop', 'warehouse', 'itemBag', 'seasonPass'];

/** 宿主（LobbyScene）要給的東西：四個入口各自打開舊畫面 */
export interface ShopHomeHost {
    /** shop／warehouse／itemBag／seasonPass 對應 LobbyScene 現有的 onClickShopMain／_openWarehouse／openItemBag／_openSeasonPass */
    openers: Record<ShopHomeId, () => void>;
    lookup?: import('./UxText').UxLookup;
    bringToFront?: (node: import('cc').Node) => void;
    /** 回大廳；不給就只關商城首頁 */
    onBack?: () => void;
    input?: import('./ShopHomeModel').ShopHomeInput;
}

/**
 * 大廳「商城」鈕的新入口。開關關著回 false（宿主走舊路）；開著就開商城首頁並回 true。
 * 點入口時先關首頁再呼叫舊開啟函式，舊畫面關閉後回大廳（不回首頁，與舊流程一致）。
 */
export function openShopHome(parent: import('cc').Node, host: ShopHomeHost): boolean {
    if (!SHOP_HOME_SWITCH.enabled) return false;
    // 延後載入，避免純邏輯測試把 Page（cc）拖進 tsc 圖
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { ShopHomePage } = require('./ShopHomePage') as { ShopHomePage: new (p: import('cc').Node, h: { onOpen(id: ShopHomeId): void; onBack(): void }, l?: import('./UxText').UxLookup) => { node: import('cc').Node; open(i: import('./ShopHomeModel').ShopHomeInput): void; close(): void } };
    const page = new ShopHomePage(parent, {
        onOpen: (id) => { page.close(); page.node.destroy(); host.openers[id](); },
        onBack: () => { page.close(); page.node.destroy(); host.onBack?.(); },
    }, host.lookup);
    page.open(host.input ?? {});
    host.bringToFront?.(page.node);
    return true;
}
