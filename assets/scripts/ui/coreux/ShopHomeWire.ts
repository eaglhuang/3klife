// @spec-source → 商城首頁新版型（PROG-2-12464）
/** ShopHomeWire — 商城首頁新版的獨立開關；預設關、不接線、不碰 LobbyScene。入口 id 對應 LobbyCityHubController 的 shop／warehouse／itemBag／seasonPass。 */
import type { ShopHomeId } from './ShopHomeModel';

export const SHOP_HOME_SWITCH = { enabled: false };

/** 舊大廳選單的 id 對應（轉蛋不在商會總覽內，另有轉蛋頁） */
export const SHOP_HOME_HUB_IDS: readonly ShopHomeId[] = ['shop', 'warehouse', 'itemBag', 'seasonPass'];
