/**
 * 報表彈窗（三國季報、三國日報、季報面板）必須壓在大廳所有圖層之上。
 * 節點名單獨列在這裡，不依賴 cc，方便單元測試。
 *
 * 事故（PROG-2-11309）：報表只在開窗當下 bringNodeToFront 一次；之後大廳動態 parent 進來的
 * 節點（例如 _mountPreviewScreenHost 新建的宿主、_ensureOathRitualUi 等）會排在報表上方，把報表蓋住。
 */
export const TOPMOST_POPUP_NODE_NAMES: ReadonlySet<string> = new Set([
    'DailyReportHost',
    'SeasonChronicleHost',
    'SeasonReportComposite',
]);

export function isTopmostPopupNode(name: string): boolean {
    return TOPMOST_POPUP_NODE_NAMES.has(name);
}
