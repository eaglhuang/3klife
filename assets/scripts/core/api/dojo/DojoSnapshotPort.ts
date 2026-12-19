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

/** 本機假資料 adapter：固定幾間道場，供畫面與測試使用 */
export class LocalFakeDojoSnapshotAdapter implements DojoSnapshotPort {
    constructor(private readonly table: Readonly<Record<string, Omit<DojoSnapshot, 'dojoId' | 'capturedAtMs'>>>, private readonly nowMs: () => number = () => 0) {}

    async fetchSnapshot(dojoId: string): Promise<DojoSnapshotResult> {
        const row = Object.prototype.hasOwnProperty.call(this.table, dojoId) ? this.table[dojoId] : undefined;
        if (!row) return { ok: false, reason: 'not-found' };
        return { ok: true, snapshot: { dojoId, capturedAtMs: this.nowMs(), ...row } };
    }
}
