// 諸侯來訪「先存起來、輪到才顯示」的純邏輯（不碰 cc，可單元測試）；PROG-2-11877（review17 高 1、2、中 4、低 6）
// 規則：
// - 報告先存起來、不設上限；新手首年期間收到的也留著，第 2 年起才顯示（選擇不可消失）。
// - 存放處可由外面給（LordVisitStore），畫面元件重建也還在；顯示過的留在裡面，選完由宿主逐件刪。
// - showPending 重入時共用同一個 Promise，不覆蓋前一個等待者。
// - 面板被別的彈窗擋住、沒有面板可顯示、或沒有事件牽涉玩家時，立刻 resolve，報告留到下一輪（被擋時放回去）。
// - 等玩家處理的期間有安全逾時，逾時就 resolve，不讓換季佇列卡死。

export const LORD_VISIT_WAIT_TIMEOUT_SECONDS = 180;

export interface LordVisitPendingDeps<R> {
    /** 存放處；每次用到才取（讀檔前後可能是不同的局）。沒給就自己存 */
    readonly store?: () => R[];
    /** 新手首年（期間只存不顯示，hasPending 視為沒有） */
    readonly isFirstYear: () => boolean;
    /** 面板現在被其他彈窗擋住 */
    readonly isBlocked: () => boolean;
    /** 沒有可顯示的面板／流程時回 false */
    readonly canPresent: () => boolean;
    /** 把報告交給流程顯示，回傳加入的事件數；0 代表沒有事件牽涉玩家 */
    readonly present: (reports: readonly R[]) => number;
    /** 排一個延遲呼叫，回傳取消函式 */
    readonly schedule: (fn: () => void, seconds: number) => () => void;
}

export class LordVisitPending<R> {
    private readonly _own: R[] = [];
    /** 這個宿主已經交給流程的；重建後的宿主是空的，沒選完的會再交一次 */
    private readonly _presented = new Set<R>();
    private _waiting: Promise<void> | null = null;
    private _resolve: (() => void) | null = null;
    private _cancelTimer: (() => void) | null = null;

    constructor(private readonly _deps: LordVisitPendingDeps<R>) {}

    private get _reports(): R[] {
        return this._deps.store?.() ?? this._own;
    }

    public push(report: R): void {
        this._reports.push(report);
    }

    public get count(): number {
        return this._reports.length;
    }

    /** 是否有還沒顯示的報告（首年視為沒有） */
    public hasPending(): boolean {
        return !this._deps.isFirstYear() && this._reports.some((report) => !this._presented.has(report));
    }

    /** 是否正在等玩家處理 */
    public get waiting(): boolean {
        return this._waiting !== null;
    }

    public showPending(): Promise<void> {
        if (this._waiting) return this._waiting;
        if (!this._deps.canPresent() || !this.hasPending()) return Promise.resolve();
        // 被別的彈窗擋住：立刻結束這一步，報告留著下一輪再顯示
        if (this._deps.isBlocked()) return Promise.resolve();
        const reports = this._reports.filter((report) => !this._presented.has(report));
        for (const report of reports) this._presented.add(report);
        const promise = new Promise<void>((resolve) => { this._resolve = resolve; });
        this._waiting = promise;
        const added = this._deps.present(reports);
        if (added === 0) {
            // 沒有一件牽涉玩家：沒有要選的，不用留
            const store = this._reports;
            for (const report of reports) { const at = store.indexOf(report); if (at >= 0) store.splice(at, 1); }
            this.settle();
            return promise;
        }
        this._cancelTimer = this._deps.schedule(() => this.settle(), LORD_VISIT_WAIT_TIMEOUT_SECONDS);
        return promise;
    }

    /** 面板收起（全部事件處理完）或逾時：結束等待 */
    public settle(): void {
        const resolve = this._resolve;
        this._cancelTimer?.();
        this._cancelTimer = null;
        this._resolve = null;
        this._waiting = null;
        resolve?.();
    }
}
