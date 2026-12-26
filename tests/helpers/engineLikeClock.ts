/**
 * 假時鐘：scheduleOnce 依延遲排隊，advance 依時間順序執行。
 * 照引擎行為（Cocos Scheduler.schedule）：同一個函式仍在排程中（含正在執行）時再排，不會新增第二次。
 */
export class EngineLikeClock {
    public now = 0;
    private queue: Array<{ at: number; fn: () => void }> = [];
    private running: (() => void) | null = null;
    public readonly scene = {
        isValid: true,
        scheduleOnce: (fn: () => void, delay = 0): void => {
            if (fn === this.running || this.queue.some((t) => t.fn === fn)) return;
            this.queue.push({ at: this.now + delay, fn });
        },
        /** 取消後（含正在執行中的自己）可以重新排 */
        unschedule: (fn: () => void): void => {
            this.queue = this.queue.filter((t) => t.fn !== fn);
            if (this.running === fn) this.running = null;
        },
    };
    public advance(seconds: number): void {
        const end = this.now + seconds;
        for (;;) {
            this.queue.sort((a, b) => a.at - b.at);
            const next = this.queue[0];
            if (!next || next.at > end) break;
            this.queue.shift();
            this.now = next.at;
            this.running = next.fn;
            try { next.fn(); } finally { this.running = null; }
        }
        this.now = end;
    }
}
