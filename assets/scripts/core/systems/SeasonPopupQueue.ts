// @spec-source → 新手缺口報告 2026-12-07 第 (1) 點第 2 項（換季彈窗疊在出征子選單上）
/**
 * SeasonPopupQueue — 換季彈窗統一佇列（純邏輯，不依賴 cc）。
 *
 * 換季時最多會連續跳出 8 段彈窗（任務回報、季報、季末小報、決策事件、血統、典禮、吃醋、孩子成長）。
 * 規則：
 * - 一次只顯示一個；其餘排隊，依 SEASON_POPUP_ORDER 固定順序出場（同順序先進先出）。
 * - 純資訊類（SEASON_POPUP_SKIPPABLE 為 true）可由「略過全部」一次清掉；需要玩家選擇的（決策事件、血統、吃醋、孩子成長）永遠保留。
 * - 同一種彈窗在佇列或顯示中時不重複加入。
 *
 * 這裡只管「排隊與出場順序」，不碰季末經濟結算；UI 宿主負責實際開窗、關窗與收起出征子選單。
 *
 * Unity 對照：像一個單執行緒的 Dialog 佇列（Modal Queue），Dequeue 前先看 IsShowing。
 */

/** 換季彈窗種類；順序即出場順序 */
export type SeasonPopupKind =
    | 'mission-stack'
    | 'season-report'
    | 'season-news'
    | 'lord-visit'
    | 'decision-event'
    | 'lineage'
    | 'ceremony'
    | 'jealousy'
    | 'child-growth';

/** 固定出場順序：任務回報卡 → 季報 → 三國小報 → 決策事件 → 血統 → 典禮 → 吃醋 → 孩子成長 */
export const SEASON_POPUP_ORDER: readonly SeasonPopupKind[] = [
    'mission-stack',
    'season-report',
    'season-news',
    'lord-visit',
    'decision-event',
    'lineage',
    'ceremony',
    'jealousy',
    'child-growth',
];

/** 純資訊類可略過；需要玩家選擇的不可略過（規格：需要選擇的事件不可略過） */
export const SEASON_POPUP_SKIPPABLE: Readonly<Record<SeasonPopupKind, boolean>> = {
    'mission-stack': true,
    'season-report': true,
    'season-news': true,
    // 諸侯來訪有選項（三選項），不可略過
    'lord-visit': false,
    'decision-event': false,
    'lineage': false,
    'ceremony': true,
    'jealousy': false,
    'child-growth': false,
};

export interface SeasonPopupEntry {
    readonly kind: SeasonPopupKind;
    readonly skippable: boolean;
    /** 進佇列的先後序號（同種類內用來保持先進先出） */
    readonly seq: number;
}

export interface SeasonPopupSkipResult {
    /** 這次被清掉的排隊中彈窗 */
    readonly dropped: readonly SeasonPopupKind[];
    /** 顯示中的彈窗是否可略過；true 時宿主應收起它並呼叫 done() */
    readonly closeCurrent: boolean;
}

export class SeasonPopupQueue {
    private _pending: SeasonPopupEntry[] = [];
    private _current: SeasonPopupEntry | null = null;
    private _seq = 0;

    /** 目前顯示中的彈窗（沒有則為 null） */
    get current(): SeasonPopupEntry | null {
        return this._current;
    }

    /** 佇列裡（含顯示中）純資訊彈窗的則數；「略過全部」鈕靠它決定要不要露出 */
    skippableCount(): number {
        return (this._current?.skippable ? 1 : 0) + this._pending.filter((entry) => entry.skippable).length;
    }

    /** 排隊中（尚未顯示）的種類，已依出場順序排好 */
    pendingKinds(): readonly SeasonPopupKind[] {
        return this.sortedPending().map((entry) => entry.kind);
    }

    /** 佇列與顯示中都沒有彈窗 */
    isIdle(): boolean {
        return this._current === null && this._pending.length === 0;
    }

    /** 加入一則彈窗；同種類已在排隊或顯示中則忽略並回傳 false */
    enqueue(kind: SeasonPopupKind): boolean {
        if (this._current?.kind === kind || this._pending.some((entry) => entry.kind === kind)) return false;
        this._pending.push({ kind, skippable: SEASON_POPUP_SKIPPABLE[kind], seq: this._seq++ });
        return true;
    }

    /**
     * 取下一則要顯示的彈窗。已有顯示中的彈窗、或佇列為空時回傳 null；
     * 否則把依順序最前面的一則設為顯示中並回傳它。
     */
    next(): SeasonPopupEntry | null {
        if (this._current !== null) return null;
        const [head] = this.sortedPending();
        if (!head) return null;
        this._pending = this._pending.filter((entry) => entry !== head);
        this._current = head;
        return head;
    }

    /** 顯示中的彈窗已收起；之後再呼叫 next() 取下一則。沒有顯示中的彈窗時是空操作。 */
    done(): void {
        this._current = null;
    }

    /**
     * 「略過全部」：清掉排隊中所有可略過的純資訊彈窗（需要選擇的保留）。
     * 顯示中的彈窗若可略過，回傳 closeCurrent=true，宿主收起後呼叫 done()。
     */
    skipAll(): SeasonPopupSkipResult {
        const dropped = this.sortedPending().filter((entry) => entry.skippable);
        this._pending = this._pending.filter((entry) => !entry.skippable);
        return {
            dropped: dropped.map((entry) => entry.kind),
            closeCurrent: this._current?.skippable === true,
        };
    }

    private sortedPending(): SeasonPopupEntry[] {
        const rank = (kind: SeasonPopupKind): number => SEASON_POPUP_ORDER.indexOf(kind);
        return this._pending.slice().sort((a, b) => rank(a.kind) - rank(b.kind) || a.seq - b.seq);
    }
}

/**
 * 換季前段要排進佇列的彈窗：季度戰報與三國小報改進信箱、任務回報併進收入畫面，這裡只剩諸侯來訪（有選項）。
 * 決策事件、血統、典禮、吃醋、孩子成長仍由 LobbyScene 既有同步觸發，不在這裡排。
 */
export function planSeasonFrontPopups(input: { readonly showLordVisit?: boolean }): SeasonPopupKind[] {
    return input.showLordVisit ? ['lord-visit'] : [];
}

/** 「略過全部」要不要露出：佇列（含顯示中）裡純資訊彈窗至少 2 則 */
export function canOfferSkipAll(queue: SeasonPopupQueue): boolean {
    return queue.skippableCount() >= 2;
}

/**
 * 按鈕要不要再拉到最上層：不在宿主最後一個子節點就要拉。
 * 換季彈窗（季報走 UIManager、小報與任務回報疊自己掛）都是按鈕露出之後才掛上或拉到最前面，
 * 不拉的話按鈕被彈窗的全螢幕遮罩蓋住：看得到字、真滑鼠點不到（int-1207 實跑 C5）。
 */
export function skipButtonNeedsRaise(siblingIndex: number, siblingCount: number): boolean {
    return siblingCount > 0 && siblingIndex !== siblingCount - 1;
}

/** 換季自動跳窗上限（含收入畫面）：平常 2、換年 4 */
export const AUTO_POPUP_CAP = 2;
export const YEAR_CHANGE_POPUP_CAP = 4;

export interface AutoPopupStep {
    id: string;
    /** 需要玩家決定 */
    decision: boolean;
    /** 錯過就沒了（優先跳） */
    expires: boolean;
    /** 排到其他窗（含決定窗）之後；換年時守城提示用，選迎戰會離開大廳，先讓總結、典禮與獎勵都跳完 */
    last?: boolean;
    pending(): boolean;
    open(): void;
    isOpen(): boolean;
}

/** 一次只開一個的自動跳窗佇列；超過上限的不開，交給 onOverflow 收進信箱 */
export class AutoPopupRun {
    private readonly _steps: AutoPopupStep[];
    private _current: AutoPopupStep | null = null;

    constructor(
        steps: readonly AutoPopupStep[],
        private readonly _cap: number,
        private _shown: number,
        private readonly _onOverflow: (ids: string[]) => void,
    ) {
        const rank = (s: AutoPopupStep): number => (s.last ? 3 : s.decision ? (s.expires ? 0 : 1) : 2);
        this._steps = [...steps].sort((a, b) => rank(a) - rank(b));
    }

    /** 這個窗還在排隊：其他入口先別開它 */
    public holds(id: string): boolean { return this._steps.some((s) => s.id === id); }

    public get done(): boolean { return this._steps.length === 0 && !this._current?.isOpen(); }

    public pump(blocked: boolean): void {
        if (this._current?.isOpen()) return;
        this._current = null;
        if (blocked) return;
        while (this._steps.length > 0) {
            if (this._shown >= this._cap) {
                const rest = this._steps.splice(0).filter((s) => s.pending()).map((s) => s.id);
                if (rest.length > 0) this._onOverflow(rest);
                return;
            }
            const step = this._steps.shift()!;
            if (!step.pending()) continue;
            step.open();
            if (!step.isOpen()) continue;
            this._current = step;
            this._shown++;
            return;
        }
    }
}
