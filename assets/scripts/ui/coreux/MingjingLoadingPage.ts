// @spec-source → 命鏡載入畫面 UX 圖（巡檢-2318 下半）；派工 12/17 傳承組
/**
 * MingjingLoadingPage — 命鏡載入畫面的接線函式（開關預設關）。
 *
 * 開關 MINGJING_LOADING_COREUX_ON 為 false 時回 null，舊載入畫面照走。
 * 這個畫面只顯示，沒有按鈕；宿主每次進度變動後呼叫 page.render() 重畫，載入完成後呼叫 close()。
 */
import type { Node } from 'cc';
import { mingjingLoadingView, type MingjingLoadingInput, type MingjingLoadingLookup } from './MingjingLoadingPageModel';
import { mingjingLoadingScreen, type MingjingLoadingScreen } from './MingjingLoadingLayout';
import { UxPage, type UxPageSize } from './UxPage';

/** 總開關：預設關 */
export const MINGJING_LOADING_COREUX_ON = false;

export interface MingjingLoadingPageHost {
    /** 取目前進度與提示（每次重畫都會重取） */
    load(): MingjingLoadingInput;
    /** 譯文查詢（查不到回 undefined，用中文備援） */
    lookup: MingjingLoadingLookup;
    onClosed?: () => void;
    bringToFront?: (node: Node) => void;
}

export interface MingjingLoadingPageHandle {
    page: UxPage;
    /** 載入完成：關閉本頁並通知宿主 */
    close(): void;
}

export function openMingjingLoadingPage(parent: Node, host: MingjingLoadingPageHost, enabled: boolean = MINGJING_LOADING_COREUX_ON): MingjingLoadingPageHandle | null {
    if (!enabled) return null;
    const screen = ({ width, height, insets }: UxPageSize): MingjingLoadingScreen =>
        mingjingLoadingScreen(width, height, mingjingLoadingView(host.load(), host.lookup), insets);
    const page: UxPage = new UxPage(parent, 'MingjingLoadingPage', screen, () => undefined);
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    const close = (): void => {
        page.hide();
        page.node.destroy();
        host.onClosed?.();
    };
    return { page, close };
}
