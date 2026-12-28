/**
 * TenYearTrialFlow — 十歲歷練的「一趟流程」與獎勵帳本（純邏輯，不依賴 cc、不寫存檔）。
 *
 * - TenYearTrialRun 包住引擎：選路 → 抽籤走步 → 岔路／事件 → 終點 → 結算；每個動作都先檢查階段，重複點擊只會得到 wrong-phase。
 * - 獎勵只在「結算完成」時經 onFinish 送出一次；關閉或中途離開不會送出。
 * - TrialRewardLedger 記錄「每名孩子每場遊戲一趟」與「已送出獎勵」，只存在記憶體（本場遊戲有效，不新增存檔欄位）。
 * - 開關：URL 參數 ?trialPath=1 才啟用，預設關閉。
 */
import {
    createTrial, takeTurn, chooseFork, resolveEvent, resolveEnding,
    TrialActionResult, TrialBranch, TrialState,
} from './TenYearTrialEngine';
import { TenYearTrialConfig, TrialRouteId, TrialStat } from './TenYearTrialConfig';

/** 十歲歷練的入口 URL 參數（預設關閉） */
export const TRIAL_PREVIEW_QUERY = 'trialPath';
/** 觸發年齡（整歲） */
export const TRIAL_AGE = 10;

export function isTenYearTrialPreviewOn(search: string | null | undefined): boolean {
    if (!search) return false;
    try {
        return new URLSearchParams(search).get(TRIAL_PREVIEW_QUERY) === '1';
    } catch {
        return false;
    }
}

export function isTrialAge(age: number): boolean {
    return Number.isInteger(age) && age === TRIAL_AGE;
}

/** 本場遊戲的獎勵結算摘要（純資料；寫入存檔的部分還沒有既有命令，見回報） */
export interface TrialRewardSummary {
    childId: string;
    path: TrialRouteId;
    grade: string;
    routeTitle: boolean;
    attr: Record<TrialRouteId, number>;
    specialties: Record<string, number>;
    treasures: string[];
    flags: string[];
    childStats: Record<TrialStat, number>;
}

/** 記憶體帳本：一名孩子一趟；已送出的獎勵只記一次 */
export class TrialRewardLedger {
    private readonly _claimed = new Set<string>();
    private readonly _granted: TrialRewardSummary[] = [];

    /** 佔用本趟名額；同一孩子第二次回傳 false（不論上一趟是否完成） */
    public claim(childId: string): boolean {
        if (this._claimed.has(childId)) return false;
        this._claimed.add(childId);
        return true;
    }

    public isClaimed(childId: string): boolean {
        return this._claimed.has(childId);
    }

    /** 送出獎勵一次；同一孩子重複送出回傳 false */
    public grant(summary: TrialRewardSummary): boolean {
        if (this._granted.some((g) => g.childId === summary.childId)) return false;
        this._granted.push(summary);
        return true;
    }

    public get grants(): readonly TrialRewardSummary[] {
        return this._granted;
    }

    private readonly _enrollUsed = new Set<string>();

    /** 入學用：已送出獎勵且尚未兌現入學加成的摘要；只看不改 */
    public peekEnrollBonus(childId: string): TrialRewardSummary | null {
        if (this._enrollUsed.has(childId)) return null;
        return this._granted.find((g) => g.childId === childId) ?? null;
    }

    /** 入學落盤成功後才呼叫；同一孩子只回傳 true 一次 */
    public consumeEnrollBonus(childId: string): boolean {
        if (this._enrollUsed.has(childId) || !this._granted.some((g) => g.childId === childId)) return false;
        this._enrollUsed.add(childId);
        return true;
    }
}

export function summarizeTrial(state: TrialState, childId: string): TrialRewardSummary {
    return {
        childId,
        path: state.path,
        grade: state.grade ?? '',
        routeTitle: state.routeTitle !== null,
        attr: { ...state.attr },
        specialties: { ...state.specialties },
        treasures: state.treasures.slice(),
        flags: state.flags.slice(),
        childStats: { ...state.childStats },
    };
}

export interface TrialRunInput {
    path: TrialRouteId;
    seedHex: string;
    childStats: Record<TrialStat, number>;
    birthGiftRoute?: TrialRouteId | null;
    startItems?: Partial<Record<string, number>>;
}

export type TrialRunStart = { ok: true } | { ok: false; reason: string };

export class TenYearTrialRun {
    private _state: TrialState | null = null;
    private _closed = false;
    private _finished = false;
    private _busy = false;
    private readonly _config: TenYearTrialConfig;
    private readonly _childId: string;
    private readonly _ledger: TrialRewardLedger;
    private readonly _onFinish: (summary: TrialRewardSummary) => void;

    constructor(ledger: TrialRewardLedger, config: TenYearTrialConfig, childId: string, onFinish: (summary: TrialRewardSummary) => void) {
        this._ledger = ledger;
        this._config = config;
        this._childId = childId;
        this._onFinish = onFinish;
    }

    public get state(): TrialState | null {
        return this._state;
    }

    public get isClosed(): boolean {
        return this._closed;
    }

    public get isFinished(): boolean {
        return this._finished;
    }

    /** 選路並開始；同一孩子只能開一趟（ledger.claim） */
    public start(input: TrialRunInput): TrialRunStart {
        if (this._closed) return { ok: false, reason: 'closed' };
        if (this._state) return { ok: false, reason: 'already-started' };
        const r = createTrial(this._config, {
            path: input.path,
            seedHex: input.seedHex,
            childStats: input.childStats,
            birthGiftRoute: input.birthGiftRoute ?? null,
            startItems: input.startItems,
        });
        if (r.ok === false) return { ok: false, reason: r.reason };
        if (!this._ledger.claim(this._childId)) return { ok: false, reason: 'already-claimed' };
        this._state = r.state;
        return { ok: true };
    }

    /** 抽籤走一步（可帶控籤符）；只在 roll 階段有效 */
    public roll(opts: { item?: string; fixValue?: number } = {}): TrialActionResult {
        return this._apply((s) => takeTurn(this._config, s, opts));
    }

    public chooseFork(branch: TrialBranch): TrialActionResult {
        return this._apply((s) => chooseFork(this._config, s, branch));
    }

    public chooseEvent(choice: 'steady' | 'gamble'): TrialActionResult {
        return this._apply((s) => resolveEvent(this._config, s, choice));
    }

    public chooseEnding(optionIndex: number): TrialActionResult {
        const r = this._apply((s) => resolveEnding(this._config, s, optionIndex));
        if (r.ok && r.state.phase === 'done') this._finish(r.state);
        return r;
    }

    /** 關閉：中途離開不結算、不送獎勵；名額仍保留（同一孩子本場不再重來） */
    public close(): void {
        this._closed = true;
        this._state = null;
    }

    private _apply(step: (s: TrialState) => TrialActionResult): TrialActionResult {
        const none = { ok: false, reason: 'not-running', state: this._state as TrialState };
        if (this._closed || this._finished || !this._state || this._busy) return none;
        this._busy = true;
        try {
            const r = step(this._state);
            if (r.ok) this._state = r.state;
            return r;
        } finally {
            this._busy = false;
        }
    }

    private _finish(state: TrialState): void {
        if (this._finished || this._closed) return;
        this._finished = true;
        const summary = summarizeTrial(state, this._childId);
        if (this._ledger.grant(summary)) this._onFinish(summary);
    }
}

