/**
 * 非同步道場快照 port（純介面＋本機假資料 adapter，不依賴 cc）。
 *
 * 目的：讀取「他人道場」的快照（非同步、可能失敗或逾時）。伺服器第一版只留介面（PM 12/18 裁定），
 * 正式網路實作之後再接；目前一律用 LocalFakeDojoSnapshotAdapter。
 *
 * 呼叫端只能依賴 DojoSnapshotPort，不得直接依賴假資料實作。
 */

export interface DojoSnapshot {
    readonly dojoId: string;
    /** 道場名（列表與摘要卡標題） */
    readonly dojoName: string;
    readonly ownerName: string;
    /** 傳承弟子名（摘要卡） */
    readonly pupilName: string;
    /** 聲望（列表右側） */
    readonly reputation: number;
    /** 第幾代（摘要卡） */
    readonly generation: number;
    /** 今日已拜訪次數與上限（摘要卡；拜訪功能尚未接，僅顯示） */
    readonly visitsToday: number;
    readonly visitLimit: number;
    /** 道場等級（整數，≥ 0） */
    readonly level: number;
    /** 門下弟子數（整數，≥ 0） */
    readonly studentCount: number;
    /** 快照產生時間（毫秒，Unix epoch） */
    readonly capturedAtMs: number;
}

export type DojoSnapshotResult =
    | { readonly ok: true; readonly snapshot: DojoSnapshot }
    | { readonly ok: false; readonly reason: 'not-found' | 'unavailable' };

export interface DojoSnapshotPort {
    /** 讀取他人道場快照；找不到或服務不可用時回失敗結果，不丟例外 */
    fetchSnapshot(dojoId: string): Promise<DojoSnapshotResult>;
}

/** 拜訪結果：成功回今日最新次數；次數用完或找不到道場回失敗，不丟例外 */
export type DojoVisitResult =
    | { readonly ok: true; readonly visitsToday: number; readonly visitLimit: number }
    | { readonly ok: false; readonly reason: 'limit-reached' | 'not-found' | 'unavailable' };

/** 拜訪 port（與讀取分開；只有支援拜訪的 adapter 實作，畫面用 isDojoVisitPort 判斷） */
export interface DojoVisitPort {
    visitDojo(dojoId: string): Promise<DojoVisitResult>;
}

export function isDojoVisitPort(port: unknown): port is DojoVisitPort {
    return !!port && typeof (port as { visitDojo?: unknown }).visitDojo === 'function';
}

/** 拜訪次數存檔：dojoId → 今日已拜訪次數（只存有拜訪過的道場） */
export type DojoVisitCounts = Readonly<Record<string, number>>;

/** 拜訪次數的讀寫介面（由呼叫端接到存檔；未傳入時只存在記憶體） */
export interface DojoVisitStore {
    read(): DojoVisitCounts;
    write(dojoId: string, count: number): void;
}

/** 讀回存檔的拜訪次數：只留非負整數，其他值（舊檔、壞資料）一律丟掉 */
export function normalizeDojoVisitCounts(raw: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [dojoId, value] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof value === 'number' && Number.isInteger(value) && value >= 0) out[dojoId] = value;
    }
    return out;
}

/**
 * 本機假資料 adapter：固定幾間道場，供畫面與測試使用。
 * 今日拜訪次數以 store 為準（有接存檔就讀寫存檔）；沒傳 store 時只存在這個 adapter 的記憶體裡。
 */
export class LocalFakeDojoSnapshotAdapter implements DojoSnapshotPort, DojoVisitPort {
    private readonly visits: Map<string, number>;

    constructor(
        private readonly table: Readonly<Record<string, Omit<DojoSnapshot, 'dojoId' | 'capturedAtMs'>>>,
        private readonly nowMs: () => number = () => 0,
        private readonly store?: DojoVisitStore,
    ) {
        this.visits = new Map(Object.entries(normalizeDojoVisitCounts(store?.read())));
    }

    async fetchSnapshot(dojoId: string): Promise<DojoSnapshotResult> {
        const row = this.rowOf(dojoId);
        if (!row) return { ok: false, reason: 'not-found' };
        return { ok: true, snapshot: { dojoId, capturedAtMs: this.nowMs(), ...row, visitsToday: this.visitsOf(dojoId, row) } };
    }

    async visitDojo(dojoId: string): Promise<DojoVisitResult> {
        const row = this.rowOf(dojoId);
        if (!row) return { ok: false, reason: 'not-found' };
        const used = this.visitsOf(dojoId, row);
        if (used >= row.visitLimit) return { ok: false, reason: 'limit-reached' };
        this.visits.set(dojoId, used + 1);
        this.store?.write(dojoId, used + 1);
        return { ok: true, visitsToday: used + 1, visitLimit: row.visitLimit };
    }

    private rowOf(dojoId: string): Omit<DojoSnapshot, 'dojoId' | 'capturedAtMs'> | undefined {
        return Object.prototype.hasOwnProperty.call(this.table, dojoId) ? this.table[dojoId] : undefined;
    }

    private visitsOf(dojoId: string, row: Omit<DojoSnapshot, 'dojoId' | 'capturedAtMs'>): number {
        return this.visits.get(dojoId) ?? row.visitsToday;
    }
}
