/**
 * 換季彈窗佇列（PROG-2-10744，使用者 2026-12-05 裁決）。
 *
 * 換季後跳出的多層彈窗（季報、季末小報、三國季報、事件、血統、吃醋、孩子成長等）一次只顯示一張：
 * 前一張收起（呼叫 done）才開下一張，不重複、不遺失、不重疊。
 *
 * - open() 回傳 false 代表這張沒有內容可開，佇列直接略過，不卡住後面的彈窗。
 * - 有選擇的彈窗（kind: 'choice'）同樣只靠 done 收尾；佇列不提供略過單張的入口，
 *   done(id) 只對「正在顯示的那張」生效，其他 id 呼叫無效。
 * - 同一個 id 已在排隊或正在顯示時忽略，避免同一張被疊開兩次。
 * 純邏輯，不碰節點與 cc API，可直接在 headless 測試跑。
 */

export type SeasonPopupKind = 'read' | 'choice';

/** 換季佇列各層的 id（排隊順序即 afterNews 內 enqueue 的順序） */
export const SEASON_POPUP_IDS = Object.freeze({
    chronicle: 'season-chronicle',
    event: 'season-event',
    lineage: 'season-lineage',
    yearEndCeremony: 'season-year-end-ceremony',
    jealousy: 'season-jealousy',
    childGrowth: 'season-child-growth',
});

export interface SeasonPopupItem {
    readonly id: string;
    /** read：純閱讀，關閉鍵為「知道了」；choice：有選擇按鈕，需抉擇後才會收起 */
    readonly kind: SeasonPopupKind;
    /** 開窗；回傳 false 表示無內容可開，佇列略過 */
    readonly open: () => boolean;
}

export class SeasonPopupQueue {
    private readonly _waiting: SeasonPopupItem[] = [];
    private _current: SeasonPopupItem | null = null;
    private _pumping = false;
    /** 自上次閒置後是否開過彈窗；用來讓 onIdle 只在「由忙轉閒」時觸發一次 */
    private _busySinceIdle = false;

    /**
     * @param _onIdle 佇列由忙轉為完全閒置時呼叫一次（宿主用來確認沒有殘留的遮擋節點）。
     *                不變式：閒置時不應有任何啟用中的換季彈窗；宿主在此收掉所有窗體的節點。
     */
    constructor(private readonly _onIdle?: () => void) {}

    /** 排入一張彈窗；閒置時立刻開。回傳 false 代表 id 重複被忽略 */
    public enqueue(item: SeasonPopupItem): boolean {
        if (this._current?.id === item.id || this._waiting.some((w) => w.id === item.id)) return false;
        this._waiting.push(item);
        this._pump();
        return true;
    }

    /** 目前這張收起時呼叫；只對正在顯示的 id 生效，回傳是否真的放行了一張 */
    public done(id: string): boolean {
        if (this._current?.id !== id) return false;
        this._current = null;
        this._pump();
        return true;
    }

    public currentId(): string | null {
        return this._current?.id ?? null;
    }

    public currentKind(): SeasonPopupKind | null {
        return this._current?.kind ?? null;
    }

    public waitingIds(): string[] {
        return this._waiting.map((w) => w.id);
    }

    public isIdle(): boolean {
        return this._current === null && this._waiting.length === 0;
    }

    private _pump(): void {
        // open() 內若同步呼叫 done()，會回到這裡；由外層迴圈接手，不重入
        if (this._pumping) return;
        this._pumping = true;
        try {
            while (this._current === null && this._waiting.length > 0) {
                const next = this._waiting.shift() as SeasonPopupItem;
                this._current = next;
                this._busySinceIdle = true;
                if (!next.open() && this._current === next) this._current = null;
            }
        } catch (error) {
            // 開窗出錯時放掉這一張，後面的彈窗照常排；錯誤仍往外拋給呼叫端記錄
            this._current = null;
            throw error;
        } finally {
            this._pumping = false;
        }
        if (this.isIdle() && this._busySinceIdle) {
            this._busySinceIdle = false;
            this._onIdle?.();
        }
    }
}
