/**
 * AcademyReplacementNoticeHost — 學府先生空位告示的宿主控制（純邏輯，不依賴 cc）。
 *
 * 職責：
 * - 宿主節點由 mount 注入（正式版為程式建節點，見 AcademyReplacementNoticeMount）；建立失敗就不跳、不排隊、不佔名額。
 * - 告示走大廳彈窗佇列（enqueue 注入，正式版為 LobbyEventModals），一次一則，不跟別的視窗搶。
 * - 收起（hide／佇列取消／例外）一律關宿主並結束排隊 Promise，名額才會歸還。
 */
import type { AcademyReplacementNoticeView as NoticeViewData, NoticeButton } from './AcademyReplacementNoticeModel';

/** 宿主節點名（場景下若已有同名節點就直接沿用，沒有就程式建） */
export const ACADEMY_REPLACEMENT_NOTICE_HOST_NAME = 'AcademyReplacementNoticeHost';

/** 宿主的顯示面：render 上畫面、hide 收起、isActive 看是否顯示中 */
export interface AcademyNoticeSurface {
    render(view: NoticeViewData, press: (button: NoticeButton) => void): void;
    hide(): void;
    isActive(): boolean;
}

/** 排進大廳彈窗佇列的一則（形狀同 EventModalJob） */
export interface AcademyNoticeQueueJob {
    /** 輪到時上畫面；resolve 代表這則已收起、名額歸還 */
    present(): Promise<void>;
    isShowing(): boolean;
    /** 佇列判定失效（停滯、例外、換場）時呼叫；必須隨時可安全呼叫 */
    cancel(): void;
}

export interface AcademyReplacementNoticeHostDeps {
    /** 取得或建立宿主；建立失敗請拋錯 */
    mount(): AcademyNoticeSurface;
    /** 排進大廳彈窗佇列；回傳的 Promise 在這則結束（收起或被取消）時 resolve */
    enqueue(job: AcademyNoticeQueueJob): Promise<void>;
    onError?(error: unknown): void;
}

export class AcademyReplacementNoticeHost {
    private _surface: AcademyNoticeSurface | null = null;
    private _view: NoticeViewData | null = null;
    private _press: ((button: NoticeButton) => void) | null = null;
    /** 已排隊或顯示中（佔著一個佇列名額） */
    private _queued = false;
    /** 目前這則 present 的 resolve；收起時呼叫，讓佇列歸還名額 */
    private _settle: (() => void) | null = null;

    constructor(private readonly _deps: AcademyReplacementNoticeHostDeps) {}

    /** 是否佔著佇列名額（排隊中或顯示中） */
    get holding(): boolean {
        return this._queued;
    }

    /** 跳告示一張；已在排隊或顯示中就只更新內容，不重複排隊 */
    show(view: NoticeViewData, press: (button: NoticeButton) => void): void {
        this._view = view;
        this._press = press;
        if (this._queued) {
            if (this._surface?.isActive()) this._renderSafely(view, press);
            return;
        }

        // 先建宿主：建不了就不跳、不排隊、不佔名額
        let surface: AcademyNoticeSurface;
        try {
            surface = this._deps.mount();
        } catch (error) {
            this._view = null;
            this._press = null;
            this._report(error);
            return;
        }
        this._surface = surface;
        this._queued = true;

        let done: Promise<void>;
        try {
            done = this._deps.enqueue({
                present: () => new Promise<void>((settle) => {
                    this._settle = settle;
                    // 排隊期間已收起：輪到時直接放掉名額，不上畫面
                    if (!this._view || !this._press) { settle(); return; }
                    // 畫面例外：自己回報、收起、放掉名額（不靠佇列層的錯誤處理）
                    try {
                        surface.render(this._view, this._press);
                    } catch (error) {
                        this._report(error);
                        this._close();
                    }
                }),
                isShowing: () => surface.isActive(),
                cancel: () => this._close(),
            });
        } catch (error) {
            this._report(error);
            this._close();
            this._queued = false;
            return;
        }
        void done.then(
            () => { this._queued = false; this._surface = null; },
            (error) => { this._report(error); this._queued = false; this._surface = null; },
        );
    }

    /** 收起告示並歸還佇列名額（可重複呼叫） */
    hide(): void {
        this._close();
    }

    private _close(): void {
        this._view = null;
        this._press = null;
        try {
            this._surface?.hide();
        } catch (error) {
            this._report(error);
        }
        const settle = this._settle;
        this._settle = null;
        settle?.();
    }

    private _renderSafely(view: NoticeViewData, press: (button: NoticeButton) => void): void {
        try {
            this._surface?.render(view, press);
        } catch (error) {
            this._report(error);
            this._close();
        }
    }

    private _report(error: unknown): void {
        this._deps.onError?.(error);
    }
}
