/**
 * AcademyFinalAllocFlow.ts — 期末加點畫面的操作流程（PROG-2-12508，純邏輯，不碰 cc）
 *
 * ＋／－／重來／確定；點沒分完按確定先進「提醒」狀態，再按一次「仍要確定」才結束。
 * 畫面元件（AcademyFinalAllocOverlay）只負責畫 view() 與把點擊轉給這裡。
 */
import {
    adjustFinalAlloc,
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

/** {name} 參數代入 */
export function fillParams(text: string, params: Readonly<Record<string, string | number>>): string {
    return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}
