/**
 * V66ResTapReceiver.ts — 大廳頂欄資源點擊事件的接收端（v66，只加接收，無 cc 相依供測試）。
 *
 * 事件來源是 UI 製作組的 V66TopResTap.ts（分支 feat/ui-atlas-v66-1230），尚未合入本分支；
 * 事件名照其定義在此重寫一份。合入後應改為 import 同一組常數，避免字串飄移。
 *
 * 開關：worldTableOn()（與糧倉入口同一把）。關著時收到事件也不動作，行為與改動前相同。
 * 金（GOLD）、銀兩（SILVER）本輪只留 TODO，等天下總表做好再接。
 */
import { worldTableOn } from '../../core/world/CityStartOwners';

export const V66_RES_TAP_GRAIN = 'V66_RES_TAP_GRAIN';
export const V66_RES_TAP_GOLD = 'V66_RES_TAP_GOLD';
export const V66_RES_TAP_SILVER = 'V66_RES_TAP_SILVER';

/** 事件匯流排的最小形狀（services().event 符合此形狀） */
export interface V66ResTapBus {
    on(name: string, fn: (payload: { kind?: string }) => void): () => void;
}

export interface V66ResTapHandlers {
    /** 開糧倉畫面（既有入口：WorldMapEntry.openGranaryFromTopbar） */
    openGranary: () => void;
}

/** 掛上三個事件的接收；回傳取消監聽函式陣列。enabled 預設為 worldTableOn。 */
export function bindV66ResTapReceiver(
    bus: V66ResTapBus,
    handlers: V66ResTapHandlers,
    enabled: () => boolean = worldTableOn,
): Array<() => void> {
    return [
        bus.on(V66_RES_TAP_GRAIN, () => {
            if (enabled()) handlers.openGranary();
        }),
        // TODO(天下總表)：點金、點銀兩的反應本輪不接，等總表做好再掛：
        // bus.on(V66_RES_TAP_GOLD, () => { if (enabled()) ... }),
        // bus.on(V66_RES_TAP_SILVER, () => { if (enabled()) ... }),
    ];
}
