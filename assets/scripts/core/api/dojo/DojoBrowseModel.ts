/**
 * 看其他玩家道場的純模型（不依賴 cc；只走 DojoSnapshotPort，不直連伺服器）。
 *
 * 入口旗標 DOJO_BROWSE_ENABLED 預設關（PM 12/18「先求有」）：開啟前畫面不掛載。
 * 列表：逐間讀快照，失敗的略過（不擋整頁）；詳情：單間讀取，回傳可直接排版的摘要行。
 */
import type { DojoSnapshot, DojoSnapshotPort } from './DojoSnapshotPort';

export const DOJO_BROWSE_ENABLED = false;

export interface DojoBrowseRow {
    readonly dojoId: string;
    readonly ownerName: string;
    readonly level: number;
    readonly studentCount: number;
}

/** 逐間讀快照組列表；找不到或服務不可用的道場略過，保留輸入順序 */
export async function listDojoRows(port: DojoSnapshotPort, dojoIds: readonly string[]): Promise<DojoBrowseRow[]> {
    const rows: DojoBrowseRow[] = [];
    for (const dojoId of dojoIds) {
        const res = await port.fetchSnapshot(dojoId);
        if (res.ok) rows.push(toRow(res.snapshot));
    }
    return rows;
}

function toRow(snapshot: DojoSnapshot): DojoBrowseRow {
    return { dojoId: snapshot.dojoId, ownerName: snapshot.ownerName, level: snapshot.level, studentCount: snapshot.studentCount };
}

export type DojoSummaryResult =
    | { readonly ok: true; readonly lines: readonly string[] }
    | { readonly ok: false; readonly reason: 'not-found' | 'unavailable' };

/** 單間道場摘要：三行，供詳情面板直接排版 */
export async function dojoSummary(port: DojoSnapshotPort, dojoId: string): Promise<DojoSummaryResult> {
    const res = await port.fetchSnapshot(dojoId);
    if (!res.ok) return { ok: false, reason: res.reason };
    const s = res.snapshot;
    return { ok: true, lines: [`道場主：${s.ownerName}`, `道場等級：${s.level}`, `門下弟子：${s.studentCount} 人`] };
}
