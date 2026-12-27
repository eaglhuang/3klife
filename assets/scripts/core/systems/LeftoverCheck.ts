// @spec-source → 回大廳後貼圖殘留檢查（資源管理器正式版）
/**
 * LeftoverCheck — 比對「離開大廳前」與「回到大廳後」留著的貼圖（純邏輯，不依賴 cc）。
 * 超過離開前 1.1 倍算不過，列出多出來的貼圖與借用者。
 */
export const LEFTOVER_LIMIT = 1.1;
/** 在大廳時多久重拍一次基準、回大廳後等多久才比（讓歸還與淡出跑完） */
export const LEFTOVER_IDLE_MS = 2000;
export const LEFTOVER_SETTLE_MS = 2000;
/** 回大廳後貼圖總量要連兩次一樣才比；最久等這麼多 */
export const LEFTOVER_MAX_WAIT_MS = 30000;
/** 按下畫面時拍的基準保留多久（讀取慢也不能把新頁的貼圖拍進基準） */
export const LEFTOVER_HOLD_MS = 15000;
/** 過場用的畫面，不算目的地 */
export const LEFTOVER_LOADING = '載入中';

export interface TextureRow {
    readonly key: string;
    readonly label: string;
    readonly bytes: number;
    /** 誰借著；不知道就寫引用數 */
    readonly holders: string;
}

export interface LeftoverReport {
    readonly pass: boolean;
    readonly beforeBytes: number;
    readonly afterBytes: number;
    /** 回來後多出來的，大的在前 */
    readonly leftovers: readonly TextureRow[];
}

const total = (rows: readonly TextureRow[]): number => rows.reduce((sum, row) => sum + row.bytes, 0);
const bySize = (a: TextureRow, b: TextureRow): number => b.bytes - a.bytes;

export function compareTextures(before: readonly TextureRow[], after: readonly TextureRow[]): LeftoverReport {
    const had = new Set(before.map((row) => row.key));
    const beforeBytes = total(before), afterBytes = total(after);
    return {
        pass: afterBytes <= beforeBytes * LEFTOVER_LIMIT,
        beforeBytes,
        afterBytes,
        leftovers: after.filter((row) => !had.has(row.key)).sort(bySize),
    };
}

export function topTextures(rows: readonly TextureRow[], count = 20): TextureRow[] {
    return rows.slice().sort(bySize).slice(0, count);
}

const mb = (bytes: number): string => `${(bytes / 1048576).toFixed(1)}MB`;
export const formatRows = (rows: readonly TextureRow[]): string =>
    rows.map((row, i) => `  ${i + 1}. ${mb(row.bytes)}  ${row.label}  [${row.holders}]`).join('\n');

export function formatLeftover(from: string, report: LeftoverReport): string {
    const head = `[殘留檢查] ${report.pass ? '過' : '不過'}：${from} 回大廳 ${mb(report.beforeBytes)} → ${mb(report.afterBytes)}（上限 ${LEFTOVER_LIMIT} 倍），多出 ${report.leftovers.length} 張`;
    return report.leftovers.length ? `${head}\n${formatRows(report.leftovers.slice(0, 30))}` : head;
}

/** 定時呼叫 tick；away＝現在不在大廳（回傳去哪了），在大廳回 null */
export class LeftoverWatch {
    private _baseline: TextureRow[] | null = null;
    private _shotAt = 0;
    private _from = '';
    private _backAt: number | null = null;
    private _lastShot: { at: number; bytes: number } | null = null;
    private _holdUntil = 0;

    constructor(private readonly _snapshot: () => TextureRow[]) {}

    /** 在大廳按下畫面時呼叫：按鈕動作之前拍基準，之後一段時間不重拍 */
    mark(away: string | null, nowMs: number): void {
        if (away || this._from) return;
        this._baseline = this._snapshot();
        this._shotAt = nowMs;
        this._holdUntil = nowMs + LEFTOVER_HOLD_MS;
    }

    tick(away: string | null, nowMs: number): string | null {
        if (away) {
            if (this._baseline && (!this._from || this._from === LEFTOVER_LOADING)) this._from = away;
            this._backAt = null;
            this._lastShot = null;
            return null;
        }
        if (this._from) {
            this._backAt ??= nowMs;
            if (nowMs - this._backAt < LEFTOVER_SETTLE_MS) return null;
            if (this._lastShot && nowMs - this._lastShot.at < LEFTOVER_SETTLE_MS) return null;
            const after = this._snapshot();
            const bytes = total(after);
            const stable = this._lastShot?.bytes === bytes;
            if (!stable && nowMs - this._backAt < LEFTOVER_MAX_WAIT_MS) {
                this._lastShot = { at: nowMs, bytes };
                return null;
            }
            this._lastShot = null;
            this._holdUntil = 0;
            const text = formatLeftover(this._from, compareTextures(this._baseline!, after));
            this._from = '';
            this._backAt = null;
            this._baseline = after;
            this._shotAt = nowMs;
            return text;
        }
        if (!this._baseline || (nowMs >= this._holdUntil && nowMs - this._shotAt >= LEFTOVER_IDLE_MS)) {
            this._baseline = this._snapshot();
            this._shotAt = nowMs;
        }
        return null;
    }
}
