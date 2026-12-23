/**
 * LordDwellTimer — 主公與武將「停留」計時（純 TS，不依賴 cc；時間來源由外部注入，方便測試）。
 *
 * 規則：
 *   - 同一時間只計一位武將；start 換人時先結算前一位。
 *   - 只算前景：setForeground(false) 立刻暫停累計，setForeground(true) 再續算。
 *   - 單次停留上限 STAY_SEC_CAP 秒；少於 MIN_DWELL_SEC 秒不記。
 *   - stop 時結算一次，呼叫 commit(武將id, 秒)。commit 出錯吞掉，不影響畫面。
 *   - 前景狀態跨次保留：關掉時在背景，下次 start 不會從背景開始累計。
 */
import { STAY_SEC_CAP } from './LordDeedsCodec';

/** 少於這個秒數不記（秒） */
export const MIN_DWELL_SEC = 3;

export interface LordDwellOptions {
    /** 現在時間（毫秒）；測試時注入假時鐘 */
    now: () => number;
    /** 結算一次：武將 id 與停留秒（已套上限、已過下限） */
    commit: (generalId: string, sec: number) => void;
}

export class LordDwellTimer {
    private generalId: string | null = null;
    /** 已累計的毫秒（不含目前這一段） */
    private accMs = 0;
    /** 目前這一段前景開始的時間；null 表示暫停中 */
    private runSince: number | null = null;
    private foreground = true;

    constructor(private readonly opts: LordDwellOptions) {}

    /** 目前在計時的武將 id；沒有則 null */
    public get current(): string | null {
        return this.generalId;
    }

    /** 開始（或換人）。同一人已在計時則不動。 */
    public start(generalId: string): void {
        if (this.generalId === generalId) return;
        this.stop();
        this.generalId = generalId;
        this.accMs = 0;
        this.runSince = this.foreground ? this.opts.now() : null;
    }

    /** 前景／背景切換。背景時立刻停止累計；回前景再續。 */
    public setForeground(on: boolean): void {
        if (on === this.foreground) return;
        this.foreground = on;
        if (this.generalId === null) return;
        const t = this.opts.now();
        if (on) {
            this.runSince = t;
        } else {
            if (this.runSince !== null) this.accMs += Math.max(0, t - this.runSince);
            this.runSince = null;
        }
    }

    /** 停止並結算。沒有在計時則無動作。 */
    public stop(): void {
        if (this.generalId === null) return;
        const id = this.generalId;
        if (this.runSince !== null) this.accMs += Math.max(0, this.opts.now() - this.runSince);
        const sec = Math.min(STAY_SEC_CAP, Math.floor(this.accMs / 1000));
        this.generalId = null;
        this.accMs = 0;
        this.runSince = null;
        if (sec < MIN_DWELL_SEC) return;
        try {
            this.opts.commit(id, sec);
        } catch {
            // 記錄失敗不影響畫面
        }
    }
}
