// @spec-source → 命令上傳與伺服器重演同步協定規格書.md (doc_spec_1609) §6 伺服器時間（PROG-2-11670）
/**
 * ServerClock — 記下伺服器時間差，離線期間以單調時鐘推算伺服器時間。
 * 手機系統時鐘調快、調慢都不影響：只用「收到 serverTime 那刻的單調時間」加上之後經過的單調時間。
 * 伺服器端仍以自己的時間夾制產出（E705），這裡只讓客戶端顯示與排程不被時鐘騙。
 *
 * Unity 對照：像用 Time.realtimeSinceStartup 搭配伺服器下發的時間，而不是 DateTime.Now。
 */

/** 單調時鐘（毫秒）；Cocos／瀏覽器用 performance.now() */
export type MonotonicNow = () => number;

function defaultMonotonic(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

export class ServerClock {
    private offset = 0;
    private _synced = false;

    constructor(private readonly mono: MonotonicNow = defaultMonotonic) {}

    get synced(): boolean {
        return this._synced;
    }

    /** 每個伺服器回應的 serverTime 都丟進來 */
    observe(serverTime: number): void {
        if (!Number.isFinite(serverTime)) return;
        this.offset = serverTime - this.mono();
        this._synced = true;
    }

    /** 推算的伺服器時間；沒同步過時差當 0 */
    now(): number {
        return this.mono() + this.offset;
    }

    /** 從某個伺服器時間點到現在經過多久（不會是負的） */
    elapsedSince(serverTime: number): number {
        return Math.max(0, this.now() - serverTime);
    }
}
