// @spec-source → 天下大勢季度演出（world-stage-1208 contract）；勢力圖換季演出，接 HallMapSeasonTurn 之後的畫面層
/**
 * WorldStageController — 季度演出的事件佇列（純邏輯，不依賴 cc）。
 *
 * - 事件依序播放，每件停留 1.5～2.5 秒（由 id 決定，同一件事每次時長一致）。
 * - skip()：跳過目前這件，立刻接下一件；skipAll()：整段結束，不再發任何事件。
 * - 時間由外部 update(dtMs) 推進，控制器本身不用 setTimeout，方便單元測試。
 *
 * 型別只取需要的欄位（結構型別相容 WorldStageTypes.ts 的 WorldStageEvent），
 * 等 A 的引擎合併後直接用同一份事件即可。
 *
 * Unity 對照：像一支只管排隊與計時的 Sequencer，演出內容由 Presenter 決定。
 */

/** 演出只需要的事件欄位（WorldStageEvent 的子集）。 */
export interface WorldStageShowEvent {
    readonly id: string;
    readonly kind: string;
    readonly actorFactionId: string;
    readonly targetFactionId?: string;
    readonly regionId?: string;
    readonly headlineKey: string;
}

export const WORLD_STAGE_MIN_EVENT_MS = 1500;
export const WORLD_STAGE_MAX_EVENT_MS = 2500;

/** 同一個 id 永遠得到同一個時長（1500～2500 毫秒），不靠亂數，方便重播與測試。 */
export function worldStageEventDurationMs(eventId: string): number {
    let h = 0;
    for (let i = 0; i < eventId.length; i++) h = (h * 31 + eventId.charCodeAt(i)) >>> 0;
    const span = WORLD_STAGE_MAX_EVENT_MS - WORLD_STAGE_MIN_EVENT_MS;
    return WORLD_STAGE_MIN_EVENT_MS + (h % (span + 1));
}

export interface WorldStageListener<E extends { readonly id: string }> {
    /** 一件事開始播放（index 從 0 起算）。 */
    onEventStart?(event: E, index: number, total: number): void;
    /** 一件事結束（自然結束或被跳過）。 */
    onEventEnd?(event: E, index: number): void;
    /** 整段演出結束（播完、或 skipAll）。只會呼叫一次。 */
    onFinish?(skipped: boolean): void;
}

export type WorldStageStatus = 'idle' | 'playing' | 'done';

export interface WorldStageControllerOptions<E extends { readonly id: string }> {
    /** 每件事停留毫秒數；預設 worldStageEventDurationMs（1500～2500）。 */
    readonly durationMs?: (event: E, index: number) => number;
}

export class WorldStageController<E extends { readonly id: string } = WorldStageShowEvent> {
    private _queue: E[] = [];
    private readonly _durationMs: (event: E, index: number) => number;
    private _index = 0;
    private _elapsedMs = 0;
    private _status: WorldStageStatus = 'idle';
    private readonly _listeners: WorldStageListener<E>[] = [];

    constructor(options: WorldStageControllerOptions<E> = {}) {
        this._durationMs = options.durationMs ?? ((ev) => worldStageEventDurationMs(ev.id));
    }

    /** 載入一季的事件並開始播放；空佇列直接結束。重複呼叫會先結束前一段（不發 onFinish）。 */
    public load(events: readonly E[]): void {
        this._queue = events.slice();
        this._index = 0;
        this._elapsedMs = 0;
        if (this._queue.length === 0) {
            this._status = 'done';
            this._emitFinish(false);
            return;
        }
        this._status = 'playing';
        this._emitStart();
    }

    public subscribe(listener: WorldStageListener<E>): () => void {
        this._listeners.push(listener);
        return () => {
            const i = this._listeners.indexOf(listener);
            if (i >= 0) this._listeners.splice(i, 1);
        };
    }

    /** 推進時間；一次可能跨過多件事（例如掉幀時 dt 很大）。 */
    public update(dtMs: number): void {
        if (this._status !== 'playing' || dtMs <= 0) return;
        this._elapsedMs += dtMs;
        while (this._status === 'playing') {
            const cur = this._queue[this._index];
            const dur = this._durationMs(cur, this._index);
            if (this._elapsedMs < dur) break;
            this._elapsedMs -= dur;
            this._finishCurrent();
        }
    }

    /** 跳過目前這件，立刻接下一件；最後一件跳過等於結束。 */
    public skip(): void {
        if (this._status !== 'playing') return;
        this._elapsedMs = 0; // 跳過後新的一件要重新計時
        this._finishCurrent();
    }

    /** 全部略過：目前這件與之後的都不播，直接結束。 */
    public skipAll(): void {
        if (this._status !== 'playing') return;
        const cur = this._queue[this._index];
        this._status = 'done';
        this._listeners.forEach((l) => l.onEventEnd?.(cur, this._index));
        this._emitFinish(true);
    }

    public get status(): WorldStageStatus {
        return this._status;
    }

    public get index(): number {
        return this._index;
    }

    public get total(): number {
        return this._queue.length;
    }

    /** 目前播放中的事件；不在播放時回 null。 */
    public current(): E | null {
        return this._status === 'playing' ? this._queue[this._index] : null;
    }

    /** 還沒播的事件數（不含目前這件）。 */
    public remaining(): number {
        return this._status === 'playing' ? this._queue.length - this._index - 1 : 0;
    }

    private _finishCurrent(): void {
        const cur = this._queue[this._index];
        this._listeners.forEach((l) => l.onEventEnd?.(cur, this._index));
        this._index++;
        if (this._index >= this._queue.length) {
            this._status = 'done';
            this._emitFinish(false);
            return;
        }
        this._emitStart();
    }

    private _emitStart(): void {
        const cur = this._queue[this._index];
        this._listeners.forEach((l) => l.onEventStart?.(cur, this._index, this._queue.length));
    }

    private _emitFinish(skipped: boolean): void {
        this._listeners.forEach((l) => l.onFinish?.(skipped));
    }
}
