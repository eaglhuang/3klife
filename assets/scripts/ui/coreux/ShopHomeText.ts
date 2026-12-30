// @spec-source → 商城首頁新版型（PROG-2-12464），設計圖 ux-v5 ux_new_c_shop
/** ShopHomeText — 商城首頁的繁中備援文字；ui.shopHome.* 與 i18n-requests/PROG-2-12464.json 同值（測試比對）。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const SHOP_HOME_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.shopHome.title': '商會總覽',
    'ui.shopHome.shop': '商店',
    'ui.shopHome.warehouse': '倉庫',
    'ui.shopHome.bag': '背包',
    'ui.shopHome.pass': '通行證',
} as const);

export type ShopHomeTextKey = keyof typeof SHOP_HOME_TEXT;
export type ShopHomeT = UxT<ShopHomeTextKey>;
export function shopHomeText(lookup?: UxLookup): ShopHomeT { return uxText(SHOP_HOME_TEXT, lookup); }
