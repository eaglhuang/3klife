// @spec-source → 市井大街店門前「這裡有誰」清單（PROG-2-12457 第三批）
/**
 * LifeShopKeeperText — 店主字牌與「店主在忙什麼」的中文備援（放在 cocos/ 以符合「ui/life 不寫死中文」規則）。
 * 正式文字走 i18n（life.shop_roster.keeper_busy.<venueId>），缺譯時讀取端顯示這裡的備援。
 */
/** 字牌用店名第一個字（茶館→茶、藥鋪→藥、鐵匠鋪→鐵）；店名空的回「店」 */
export function shopKeeperSurname(shopName: string): string {
    return Array.from(shopName.trim())[0] ?? '店';
}

/** 店主在忙什麼：每店一句中文備援，正式台詞由中台產；沒列的店用通用句 */
export const SHOP_KEEPER_BUSY: Readonly<Record<string, string>> = {
    mkt_teahouse: '店主：正在續水、擦茶壺',
    mkt_pharmacy: '店主：正在搗藥、整理藥櫃',
    mkt_smithy: '店主：正在打鐵、看爐火',
    mkt_tavern: '店主：正在擦酒罈、招呼客人',
    mkt_bookshop: '店主：正在整理書架、抄書',
    mkt_grocery: '店主：正在盤點米糧、秤貨',
};
export const SHOP_KEEPER_BUSY_DEFAULT = '店主：正在忙手上的活';

/** 這間店店主在忙的那句中文備援；i18n key 為 life.shop_roster.keeper_busy.<venueId> */
export function shopKeeperBusyFallback(venueId: string): string {
    return SHOP_KEEPER_BUSY[venueId] ?? SHOP_KEEPER_BUSY_DEFAULT;
}
