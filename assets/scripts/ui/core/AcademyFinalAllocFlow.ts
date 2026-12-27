/**
 * AcademyFinalAllocFlow.ts — 期末加點畫面的操作流程（PROG-2-12508，純邏輯，不碰 cc）
 *
 * ＋／－／+10／推薦分配／長按連加／重來／確定；點沒分完按確定先進「提醒」狀態，再按一次「仍要確定」才結束。
 * 畫面元件（AcademyFinalAllocOverlay）只負責畫 view() 與把點擊轉給這裡。
 */
import {
    FINAL_ALLOC_STAT_KEYS,
    adjustFinalAlloc,
    canAddPoint,
    resetFinalAlloc,
    type AcademyFinalAllocState,
    type AcademyOugiResult,
} from '../../core/systems/nurture/AcademyFinalAllocation';
import type { AcademyStatKey, AcademyStats } from '../../core/systems/nurture/AcademyTypes';
import { buildAcademyFinalAllocViewState, type AcademyFinalAllocViewState } from './AcademyFinalAllocView';

export const ACADEMY_FINAL_ALLOC_WIRE_I18N_KEYS: readonly string[] = [
    'ui.academy.finalalloc.warn_unspent',
    'ui.academy.finalalloc.warn_yes',
    'ui.academy.finalalloc.warn_no',
];

export type AcademyFinalAllocConfirmOutcome = 'warn' | 'done';

export class AcademyFinalAllocFlow {
    private _state: AcademyFinalAllocState;
    private _warning = false;
    private _done = false;

    constructor(
        private readonly _stats: AcademyStats,
        initial: AcademyFinalAllocState,
        private readonly _ougi: AcademyOugiResult,
    ) {
        this._state = initial;
    }

    public get state(): AcademyFinalAllocState { return this._state; }
    public get warning(): boolean { return this._warning; }
    public get done(): boolean { return this._done; }

    public view(): AcademyFinalAllocViewState {
        return buildAcademyFinalAllocViewState(this._stats, this._state, this._ougi);
    }

    public add(key: AcademyStatKey, delta: number): void {
        if (this._done) return;
        this._warning = false;
        this._state = adjustFinalAlloc(this._state, key, delta);
    }

    public reset(): void {
        if (this._done) return;
        this._warning = false;
        this._state = resetFinalAlloc(this._state);
    }

    /**
     * 推薦分配＝平均分：只填還沒分的點（玩家已點的保留），一次 1 點給「目前分到最少」的那項
     *（同分照 武→統→智→政→魅），滿 30 的跳過。只呼叫既有的加點操作，不改公式。
     */
    public recommend(): void {
        if (this._done) return;
        this._warning = false;
        for (;;) {
            const open = FINAL_ALLOC_STAT_KEYS.filter((k) => canAddPoint(this._state, k));
            if (open.length === 0) return;
            const key = open.reduce((best, k) => (this._state.alloc[k] < this._state.alloc[best] ? k : best), open[0]);
            this._state = adjustFinalAlloc(this._state, key, 1);
        }
    }

    /** 按確定：沒分完先回 warn；提醒中再按（仍要確定）才 done */
    public confirm(): AcademyFinalAllocConfirmOutcome {
        if (this._done) return 'done';
        if (this.view().warnUnspent && !this._warning) {
            this._warning = true;
            return 'warn';
        }
        this._done = true;
        return 'done';
    }

    /** 提醒中選「繼續分配」 */
    public cancelWarning(): void {
        this._warning = false;
    }
}

type HoldSet = (fn: () => void, ms: number) => unknown;

/**
 * 長按連加：按住超過 delay 後每 every 毫秒做一次 step，放開（stop）或 step 回 false（加不動了）就停。
 * 連加過的那一次放開不再算單擊（consumeClick 回 true）。
 */
export class AcademyHoldRepeater {
    private _timer: unknown = null;
    private _fired = false;

    constructor(
        private readonly _set: HoldSet = (fn, ms) => setTimeout(fn, ms),
        private readonly _clear: (id: unknown) => void = (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
        private readonly _delay = 400,
        private readonly _every = 90,
    ) {}

    public start(step: () => boolean): void {
        this.stop();
        this._fired = false;
        const tick = (): void => {
            this._fired = true;
            this._timer = step() ? this._set(tick, this._every) : null;
        };
        this._timer = this._set(tick, this._delay);
    }

    public stop(): void {
        if (this._timer !== null) this._clear(this._timer);
        this._timer = null;
    }

    public consumeClick(): boolean {
        const fired = this._fired;
        this._fired = false;
        return fired;
    }
}

/** {name} 參數代入 */
export function fillParams(text: string, params: Readonly<Record<string, string | number>>): string {
    return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}
