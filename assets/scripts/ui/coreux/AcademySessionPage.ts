// @spec-source → 學府修業主畫面（巡檢-2218）；派工 12/17 傳承組
/**
 * AcademySessionPage — 學府修業主畫面的接線函式（開關預設關）。
 *
 * 開關 ACADEMY_SESSION_COREUX_ON 為 false 時回 null，舊修業畫面照走。
 * 休息／修習交給宿主執行，完成後宿主可再呼叫 page.render() 重畫；暫離會關閉本頁並通知宿主。
 * 接點由 a0ad 統一插入（見 N\大廳接點-1217.md）。
 */
import type { Node } from 'cc';
import { academySessionScreen, type AcademySessionScreen } from './AcademySessionLayout';
import { academySessionPageView, type AcademySessionInput, type SessionTextLookup } from './AcademySessionPageModel';
import { UxPage, type UxPageSize } from './UxPage';

/** 總開關：預設關 */
export const ACADEMY_SESSION_COREUX_ON = false;
/** 學府上課直屏旗標：預設開（第40版無頭驗收通過）；關閉時 LobbyScene 走原 ui-spec 畫面，行為不變 */
export const ACADEMY_SESSION_PORTRAIT_ON = true;

export interface AcademySessionPageHost {
    /** 從現有修業狀態取要顯示的內容 */
    load(): AcademySessionInput;
    /** 譯文查詢（沒有就回 undefined，用中文備援） */
    lookup: SessionTextLookup;
    /**
     * 按「休息」「修習」或頁面上其他按鈕（課程卡 course:<stat>、商店 shop／shop:<節點>、確認 confirm、
     * 事件 eventA／eventB、打斷 interrupt、清談 card:<i>／debate／skip／decline、祈禱 prayerOk）：
     * 宿主執行並更新狀態，之後頁面會重畫（PROG-2-12520）
     */
    onAct(action: string): void;
    /** 按「暫離（進度保留）」：關閉本頁 */
    onLeave(): void;
    onClosed?: () => void;
    bringToFront?: (node: Node) => void;
}

export function openAcademySessionPage(parent: Node, host: AcademySessionPageHost, enabled: boolean = ACADEMY_SESSION_COREUX_ON): UxPage | null {
    if (!enabled) return null;
    const screen = ({ width, height, insets }: UxPageSize): AcademySessionScreen =>
        academySessionScreen(width, height, academySessionPageView(host.load(), host.lookup), insets);
    const page: UxPage = new UxPage(parent, 'AcademySessionPage', screen, (action) => {
        if (action === 'leave') {
            page.hide();
            page.node.destroy();
            host.onLeave();
            host.onClosed?.();
            return;
        }
        if (action === 'rest' || action === 'train') {
            const view = academySessionPageView(host.load(), host.lookup);
            const enabledNow = action === 'rest' ? view.rest.enabled : view.train.enabled;
            if (!enabledNow) return;
        }
        host.onAct(action);
        page.render();
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
