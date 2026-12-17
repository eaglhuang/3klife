// @spec-source → 天下大地圖點城說明卡（WorldMapPanel._showCard）直屏接點（PROG-2-12300 流亡君主字樣）
/**
 * CityCardEntry — 點城後改開說明卡新頁的入口（不碰 WorldMapPanel）。
 * 開關預設關：關著回傳 null，呼叫端照舊走 WorldMapPanel 的舊卡。
 * 開著時用 UxPage 承接，只有「返回」一個出口，關掉後通知呼叫端。
 * 資料只由呼叫端整理好傳進來（城名、持有、州、流亡君主、紀錄），這裡不新增任何事實。
 */
import type { Node } from 'cc';
import { cityCardOf, type CityCardInput, type CityCardLabels } from './CityCardModel';
import { cityCardScreen } from './CityCardLayout';
import { UxPage } from './UxPage';

/** 開關預設值：關。之後由設定或版本旗標決定。 */
export const CITY_CARD_NEW_DEFAULT = false;

export function cityCardEntryOn(enabled?: boolean): boolean {
    return enabled ?? CITY_CARD_NEW_DEFAULT;
}

export interface CityCardEntryHost {
    input: CityCardInput;
    labels: CityCardLabels;
    /** 開關；不給就用 CITY_CARD_NEW_DEFAULT */
    enabled?: boolean;
    /** 說明卡收起後一定呼叫 */
    onClosed?: () => void;
    bringToFront?: (node: Node) => void;
}

/** 開新城池說明卡；回傳 null 表示沒開（開關關），呼叫端改走舊卡。 */
export function openCityCardPage(parent: Node, host: CityCardEntryHost): UxPage | null {
    if (!cityCardEntryOn(host.enabled)) return null;
    const view = cityCardOf(host.input, host.labels);
    const page = new UxPage(parent, 'CityCardPage', ({ width, height, insets }) => cityCardScreen(width, height, view, host.labels.back, insets), (action) => {
        if (action !== 'back') return;
        page.hide();
        page.node.destroy();
        host.onClosed?.();
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
