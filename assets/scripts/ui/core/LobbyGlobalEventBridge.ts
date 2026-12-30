// @spec-source → PROG-2-11249（稽核：ShowToast 戰場外無監聽、UiBackRequested 零引用）
/**
 * LobbyGlobalEventBridge — 大廳／一般 UI 層的全域事件接線（不依賴 cc，可單元測試）
 *
 * - ShowToast：戰場內由 BattleUIBridge 接；戰場外（武將頁等）原本沒人聽，這裡轉成既有的 SHOW_TOAST，交給 ToastMessage 顯示。
 * - UiBackRequested：返回鍵（手機返回、ESC）發出；由大廳關最上層彈窗，沒有彈窗時不做事。
 */
import { EVENT_NAMES } from '../../core/config/Constants';

export interface GlobalEventPort {
    on<T = any>(eventName: string, handler: (payload: T) => void): () => void;
    emit<T = any>(eventName: string, payload?: T): void;
}

export interface ShowToastPayload {
    text: string;
    duration?: number;
}

/** 大廳提示條的事件名（與 ToastMessage.start 監聽的 SHOW_TOAST 相同） */
export const LOBBY_TOAST_EVENT = 'SHOW_TOAST';

/** 把 ShowToast 轉交給大廳的 ToastMessage；空白字串不顯示。回傳取消監聽函式。 */
export function bindLobbyShowToast(port: GlobalEventPort): () => void {
    return port.on<ShowToastPayload>(EVENT_NAMES.ShowToast, (payload) => {
        const message = payload?.text ?? '';
        if (message.trim() === '') return;
        port.emit(LOBBY_TOAST_EVENT, { message, duration: payload.duration });
    });
}

/** 返回鍵按下時發出 UiBackRequested（由處理端決定關哪一層）。 */
export function requestUiBack(port: GlobalEventPort): void {
    port.emit(EVENT_NAMES.UiBackRequested);
}

/**
 * 處理 UiBackRequested：closeTopPanel 回傳是否真的關掉了一層。
 * 回傳取消監聽函式。
 */
export function bindUiBackRequested(port: GlobalEventPort, closeTopPanel: () => boolean): () => void {
    return port.on(EVENT_NAMES.UiBackRequested, () => {
        closeTopPanel();
    });
}
