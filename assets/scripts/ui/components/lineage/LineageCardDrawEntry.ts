/**
 * 傳承頁「抽傳承卡」小入口的純決策（不碰節點，好測）。
 * 入口只在呼叫端有給開啟函式時才出現；按下後由呼叫端開共用轉蛋並定位到 lineage-card 池。
 * 池未定時轉蛋端會顯示 gacha.lineage.undecided 提示，不扣費、不抽、不計保底。
 */
export const LINEAGE_CARD_DRAW_LABEL_KEY = 'lineage.gacha.drawCard';

export interface LineageCardDrawEntry {
    visible: boolean;
    label: string;
}

/** 有開啟函式才顯示入口；沒有就整顆隱藏（不留空按鈕）。 */
export function lineageCardDrawEntry(onDraw: (() => void) | undefined, translate: (key: string) => string): LineageCardDrawEntry {
    return { visible: typeof onDraw === 'function', label: translate(LINEAGE_CARD_DRAW_LABEL_KEY) };
}
