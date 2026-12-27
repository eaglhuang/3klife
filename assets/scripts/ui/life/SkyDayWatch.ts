/**
 * SkyDayWatch — 「天氣的日期換了就重畫一次」的時機（純 TS，不依賴 cc）
 *
 * 不每幀檢查：排一次性的計時到下一個換日點，另外在回到畫面時對一次。
 * 換日點有兩個：裝置的午夜（雷雨擲籤、節慶用）與 UTC+8 午夜（全遊戲共用的天氣日），取先到的。
 * check 自己比對日期與天氣，沒變就不重畫。
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const WORLD_OFFSET_MS = 8 * 60 * 60 * 1000;

export function msToNextSkyDay(nowMs: number): number {
    const local = new Date(nowMs);
    const nextLocal = new Date(local.getFullYear(), local.getMonth(), local.getDate() + 1).getTime();
    const nextWorld = (Math.floor((nowMs + WORLD_OFFSET_MS) / DAY_MS) + 1) * DAY_MS - WORLD_OFFSET_MS;
    return Math.min(nextLocal, nextWorld) - nowMs + 1000; // 多等一秒，避免計時器早到
}

export interface SkyDayWatchHooks {
    /** 回到畫面（App 回前景、疊層關掉）時呼叫 handler；回傳取消訂閱 */
    readonly returns: ReadonlyArray<(handler: () => void) => () => void>;
    readonly now?: () => number;
    readonly setTimer?: (handler: () => void, ms: number) => unknown;
    readonly clearTimer?: (timer: unknown) => void;
}

export function watchSkyDay(check: () => void, hooks: SkyDayWatchHooks): () => void {
    const now = hooks.now ?? Date.now;
    const setTimer = hooks.setTimer ?? ((handler: () => void, ms: number): unknown => setTimeout(handler, ms));
    const clearTimer = hooks.clearTimer ?? ((timer: unknown): void => clearTimeout(timer as ReturnType<typeof setTimeout>));
    let timer: unknown = null;
    const arm = (): void => {
        timer = setTimer(() => { check(); arm(); }, msToNextSkyDay(now()));
    };
    const offs = hooks.returns.map((on) => on(check));
    arm();
    return () => {
        clearTimer(timer);
        offs.forEach((off) => off());
    };
}
