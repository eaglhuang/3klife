/**
 * AcademySessionTrainFx — 學府修業頁「訓練結算」動畫的狀態（純邏輯，不依賴 cc，可直接單元測試）。
 *
 * - 每個增加的維度依序（每個隔 TRAIN_FX_STAGGER_MS）浮出一個「+N」：往上飄 TRAIN_FX_RISE_PX 並淡出。
 * - 數字條（課程卡的大數字）同時從「增加前」逐步加到真實值；動畫外一律是真實值。
 * - 訓練失敗（本次沒有任何增加）不排加號動畫，只留失敗狀態字。
 * - start() 會作廢舊的一代（連點、換頁、休息、離頁都走這裡）；回呼用 isCurrent(gen) 判斷是否還有效，
 *   舊回呼不會再改狀態，也不會留下殘影。
 * 驅動（cc tween）在 AcademySessionPage.ts；這裡只回答「某個時間點長什麼樣」。
 */

/** 相鄰兩個維度浮出的間隔（毫秒） */
export const TRAIN_FX_STAGGER_MS = 120;
/** 單一「+N」從出現到淡完的時間（毫秒） */
export const TRAIN_FX_RISE_MS = 900;
/** 往上飄的距離（設計座標 px） */
export const TRAIN_FX_RISE_PX = 28;

export interface TrainFxDelta { readonly stat: string; readonly amount: number }

export interface TrainFxChipState {
    readonly stat: string;
    /** 已往上飄的距離（px，0 為原位） */
    readonly rise: number;
    /** 透明度 0～1 */
    readonly alpha: number;
}

/** 全部「+N」都淡完所需的毫秒數；沒有增加就是 0 */
export function trainFxTotalMs(count: number): number {
    return count <= 0 ? 0 : (count - 1) * TRAIN_FX_STAGGER_MS + TRAIN_FX_RISE_MS;
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
    const u = 1 - t;
    return 1 - u * u * u;
}

export class SessionTrainFx {
    private _deltas: TrainFxDelta[] = [];
    private _failed = false;
    private _running = false;
    private _elapsed = 0;
    private _gen = 0;

    /** 目前這一代的編號；每次 start／cancel 都會加一 */
    get generation(): number { return this._gen; }
    /** 動畫是否還在跑（失敗與沒有增加時為 false） */
    get running(): boolean { return this._running; }
    /** 本次訓練是否失敗（畫面要顯示失敗狀態，不顯示加號） */
    get failed(): boolean { return this._failed; }
    /** 本次實際增加的維度（只含 amount > 0） */
    get deltas(): readonly TrainFxDelta[] { return this._deltas; }
    get totalMs(): number { return trainFxTotalMs(this._deltas.length); }

    /**
     * 開始一次結算動畫，回傳這一代的編號。舊的動畫立即作廢。
     * failed 為真時清空增量、只留失敗狀態；增量全為 0 且沒有失敗時也不會跑動畫。
     */
    start(deltas: readonly TrainFxDelta[], failed: boolean): number {
        this._gen++;
        this._elapsed = 0;
        this._failed = failed;
        this._deltas = failed ? [] : deltas.filter((d) => d.amount > 0).map((d) => ({ stat: d.stat, amount: d.amount }));
        this._running = this._deltas.length > 0;
        return this._gen;
    }

    /** 取消：作廢這一代，清掉所有增量與失敗狀態（離頁、休息、換頁時呼叫） */
    cancel(): void {
        this._gen++;
        this._deltas = [];
        this._failed = false;
        this._running = false;
        this._elapsed = 0;
    }

    /** 回呼是否仍屬於目前這一代且動畫還在跑；舊回呼收到 false 就不要再動畫面 */
    isCurrent(gen: number): boolean {
        return gen === this._gen && this._running;
    }

    /** 推進到自開始後的某個毫秒數；超過總長就結束（running 變 false，靜態加號列留著） */
    tick(elapsedMs: number): void {
        if (!this._running) return;
        this._elapsed = Math.max(0, elapsedMs);
        if (this._elapsed >= this.totalMs) {
            this._elapsed = this.totalMs;
            this._running = false;
        }
    }

    /** 第 i 個增量的浮出狀態；還沒到時間或已淡完回傳 null */
    chipState(i: number): TrainFxChipState | null {
        const d = this._deltas[i];
        if (!this._running || !d) return null;
        const t = (this._elapsed - i * TRAIN_FX_STAGGER_MS) / TRAIN_FX_RISE_MS;
        if (t < 0 || t >= 1) return null;
        const e = easeOutCubic(t);
        return { stat: d.stat, rise: e * TRAIN_FX_RISE_PX, alpha: 1 - e };
    }

    /** 數字條：動畫中從「增加前」逐步加到 after；動畫外（含失敗、已結束）回傳 after */
    valueOf(stat: string, after: number): number {
        const i = this._deltas.findIndex((d) => d.stat === stat);
        if (!this._running || i < 0) return after;
        const t = clamp01((this._elapsed - i * TRAIN_FX_STAGGER_MS) / TRAIN_FX_RISE_MS);
        return Math.round(after - this._deltas[i].amount * (1 - easeOutCubic(t)));
    }
}

/** 本次訓練的判語來源：只看引擎寫入的真實結果（不從增量推斷） */
export type TrainVerdict = 'failed' | 'capped' | null;

export interface TrainResultSnapshot {
    /** 第幾回合（引擎 lastTrainFx.turn） */
    turn: number;
    failed: boolean;
}

/**
 * 判斷「剛按下修習後」的結果是不是這一次的：
 * - now 為 null（沒有結果）→ 不是本回合，沒有判語；
 * - before 有值且回合相同 → 是按下前就存在的舊結果（例如讀檔重進、休息後殘留），不採用；
 * - 其餘為本次訓練結果：失敗 → 'failed'；成功但增量為 0（五維已滿或上限）→ 'capped'（中性字，不寫失敗）。
 * current 表示 now 是否屬於本次按下的修習；只有 current 時 failed 才會被帶進動畫。
 */
export function resolveTrainResult(
    before: TrainResultSnapshot | null,
    now: TrainResultSnapshot | null,
    gainCount: number,
): { current: boolean; failed: boolean; verdict: TrainVerdict } {
    const current = now !== null && (before === null || now.turn !== before.turn);
    if (!current || now === null) return { current: false, failed: false, verdict: null };
    if (now.failed) return { current, failed: true, verdict: 'failed' };
    return { current, failed: false, verdict: gainCount === 0 ? 'capped' : null };
}

