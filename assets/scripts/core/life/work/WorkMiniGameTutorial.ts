/**
 * WorkMiniGameTutorial — 打工小遊戲「第一次玩」示範的時序純邏輯（不依賴 cc、不碰存檔）。
 *
 * 示範總長 10 秒，分兩段各 5 秒：前段示範「成功」、後段示範「失敗」。
 * 每段在 WORK_TUTORIAL_TAP_MS 時手指點下，點下後才出現判定圖示。
 * 示範期間遊戲時間不前進（畫面不計時、不計分）；任意點擊可直接跳過（skipWorkTutorial）。
 *
 * 旗標：看過的紀錄走 sys.localStorage，鍵由 workTutorialStorageKey(kind) 決定；
 * 這裡只提供讀寫的純函式（讀寫函式由呼叫端注入），不加遊戲存檔欄位。
 * 同一組輸入永遠得到同一組輸出，方便測試。
 */

export type WorkTutorialKind = 'smithy' | 'fishing' | 'herb' | 'tea';
export type WorkTutorialSide = 'success' | 'fail';

/** 每段（成功、失敗）長度 */
export const WORK_TUTORIAL_HALF_MS = 5000;
/** 示範總長（兩段） */
export const WORK_TUTORIAL_TOTAL_MS = WORK_TUTORIAL_HALF_MS * 2;
/** 每段內手指點下的時刻（段內毫秒） */
export const WORK_TUTORIAL_TAP_MS = 2500;

export interface WorkTutorialState {
    /** 示範已經過的毫秒（0 ～ 總長） */
    readonly elapsedMs: number;
    /** 示範是否已結束（播完或跳過） */
    readonly ended: boolean;
}

export interface WorkTutorialFrame {
    /** 示範是否仍在播（未結束） */
    readonly running: boolean;
    /** 目前播哪一段；已結束為 null */
    readonly side: WorkTutorialSide | null;
    /** 段內進度 0～1 */
    readonly t: number;
    /** 這一段手指是否已點下 */
    readonly tapped: boolean;
    /** 點下後經過的毫秒（未點下為 -1），畫漣漪用 */
    readonly tapAgeMs: number;
}

export function createWorkTutorialState(): WorkTutorialState {
    return { elapsedMs: 0, ended: false };
}

/** 推進示範（dtMs 為毫秒；負值當 0）。已結束則原樣回傳。 */
export function stepWorkTutorial(state: WorkTutorialState, dtMs: number): WorkTutorialState {
    if (state.ended) return state;
    const elapsedMs = state.elapsedMs + Math.max(0, dtMs);
    if (elapsedMs >= WORK_TUTORIAL_TOTAL_MS) return { elapsedMs: WORK_TUTORIAL_TOTAL_MS, ended: true };
    return { elapsedMs, ended: false };
}

/** 跳過：直接視為播完 */
export function skipWorkTutorial(_state: WorkTutorialState): WorkTutorialState {
    return { elapsedMs: WORK_TUTORIAL_TOTAL_MS, ended: true };
}

/** 依目前時刻算畫面要顯示的內容 */
export function workTutorialFrame(state: WorkTutorialState): WorkTutorialFrame {
    if (state.ended) return { running: false, side: null, t: 1, tapped: false, tapAgeMs: -1 };
    const side: WorkTutorialSide = state.elapsedMs < WORK_TUTORIAL_HALF_MS ? 'success' : 'fail';
    const local = state.elapsedMs - (side === 'fail' ? WORK_TUTORIAL_HALF_MS : 0);
    const tapped = local >= WORK_TUTORIAL_TAP_MS;
    return {
        running: true,
        side,
        t: local / WORK_TUTORIAL_HALF_MS,
        tapped,
        tapAgeMs: tapped ? local - WORK_TUTORIAL_TAP_MS : -1,
    };
}

/** sys.localStorage 的鍵：每種小遊戲各一把 */
export function workTutorialStorageKey(kind: WorkTutorialKind): string {
    return `work_mini_tutorial_seen_${kind}`;
}

/** 讀旗標：只有存過 '1' 才算看過（讀取函式由呼叫端注入，例如 sys.localStorage.getItem） */
export function isWorkTutorialSeen(read: (key: string) => string | null, kind: WorkTutorialKind): boolean {
    try {
        return read(workTutorialStorageKey(kind)) === '1';
    } catch {
        return false;
    }
}

/** 寫旗標（寫入失敗靜默略過，只是下次還會再示範） */
export function markWorkTutorialSeen(write: (key: string, value: string) => void, kind: WorkTutorialKind): void {
    try {
        write(workTutorialStorageKey(kind), '1');
    } catch {
        /* 寫入失敗不影響遊戲 */
    }
}
