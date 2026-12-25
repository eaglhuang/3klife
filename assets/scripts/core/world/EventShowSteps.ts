/**
 * EventShowSteps — 大地圖事件演出的步驟順序（純函式，無引擎依賴）
 *
 * 規格：規格-大地圖事件演出-1225.md「每件事的步驟」。
 * - 沒有對手或沒有行軍的事件跳過該步，不補假資料。
 * - 一次只有一個焦點：每一步結束才換下一步。
 * - 點一下或自動計時（清場 0.6 秒、其餘 2.5 秒）前進；跳過直接到結束。
 */

export type EventShowStepId = 'clear' | 'push' | 'firstActor' | 'march' | 'opponent' | 'result' | 'panel';

export interface EventShowInput {
    /** 事件有對手（有第二方大立繪可出場） */
    hasOpponent: boolean;
    /** 事件有行軍路線（起點到目的地） */
    hasMarch: boolean;
}

/** 清場步（頂欄、按鈕、城標等淡出）停半拍的時間 */
export const EVENT_SHOW_CLEAR_MS = 600;
/** 其餘步驟自動前進的時間 */
export const EVENT_SHOW_STEP_MS = 2500;

export interface EventShowState {
    readonly steps: readonly EventShowStepId[];
    readonly index: number;
    readonly elapsedMs: number;
}

/** 依事件有無對手／行軍，排出步驟順序 */
export function buildEventShowSteps(input: EventShowInput): EventShowStepId[] {
    const steps: EventShowStepId[] = ['clear', 'push', 'firstActor'];
    if (input.hasMarch) steps.push('march');
    if (input.hasOpponent) steps.push('opponent');
    steps.push('result', 'panel');
    return steps;
}

export function createEventShowState(input: EventShowInput): EventShowState {
    return { steps: buildEventShowSteps(input), index: 0, elapsedMs: 0 };
}

/** 目前這一步；已結束回傳 null */
export function currentEventShowStep(s: EventShowState): EventShowStepId | null {
    return s.index < s.steps.length ? s.steps[s.index] : null;
}

export function isEventShowDone(s: EventShowState): boolean {
    return s.index >= s.steps.length;
}

export function eventShowStepMs(id: EventShowStepId): number {
    return id === 'clear' ? EVENT_SHOW_CLEAR_MS : EVENT_SHOW_STEP_MS;
}

function advance(s: EventShowState): EventShowState {
    if (isEventShowDone(s)) return s;
    return { ...s, index: s.index + 1, elapsedMs: 0 };
}

/** 點一下：前進一步（已結束則不變） */
export function tapEventShow(s: EventShowState): EventShowState {
    return advance(s);
}

/** 時間推進：超過本步時長就前進一步（一次只前進一步，多餘時間捨棄） */
export function tickEventShow(s: EventShowState, dtMs: number): EventShowState {
    const id = currentEventShowStep(s);
    if (id === null) return s;
    const elapsed = s.elapsedMs + Math.max(0, dtMs);
    if (elapsed >= eventShowStepMs(id)) return advance(s);
    return { ...s, elapsedMs: elapsed };
}

/** 清場淡出：清場開始後經過 elapsedMs，頂欄／按鈕／城標等的不透明度（1＝全顯，0＝全淡出；超過清場時長就停在 0） */
export function eventShowClearAlpha(elapsedMs: number): number {
    if (!(elapsedMs > 0)) return 1;
    return Math.max(0, 1 - elapsedMs / EVENT_SHOW_CLEAR_MS);
}

/** 跳過：直接到結束，之後任何時間推進或點擊都不再改變狀態 */
export function skipEventShow(s: EventShowState): EventShowState {
    if (isEventShowDone(s)) return s;
    return { ...s, index: s.steps.length, elapsedMs: 0 };
}

/**
 * 把一件演出事件的資料對應成步驟輸入。
 * - 有起點與終點才有行軍（沒有箭頭的事件跳過行軍步）。
 * - 對手由呼叫端明確傳入；目前演出資料沒有對手欄位，預設 false，不補假資料。
 */
export function eventShowInputFor(item: { from: string | null; to: string | null }, hasOpponent = false): EventShowInput {
    return { hasOpponent, hasMarch: !!(item.from && item.to) };
}
