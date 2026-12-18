/**
 * 看其他玩家道場的純模型（不依賴 cc；只走 DojoSnapshotPort，不直連伺服器）。
 *
 * 入口旗標 DOJO_BROWSE_ENABLED 預設關（PM 12/18「先求有」）：開啟前畫面不掛載。
 * 列表：逐間讀快照，失敗的略過（不擋整頁）；詳情：單間讀取，回傳摘要卡要用的欄位。
 */
import type { DojoSnapshot, DojoSnapshotPort } from './DojoSnapshotPort';

export const DOJO_BROWSE_ENABLED = false;
/** 拜訪鈕旗標（預設關）：關閉時摘要卡不畫拜訪鈕；開啟需 port 支援 visitDojo */
export const DOJO_VISIT_ENABLED = false;
/** 大廳武將子選單「道場總覽」入口旗標（預設關）；開啟時武將類變成 7 項，需版面多一個 BtnSub 槽 */
export const DOJO_ENTRY_ENABLED = false;

export interface DojoBrowseRow {
    readonly dojoId: string;
    readonly dojoName: string;
    readonly ownerName: string;
    readonly reputation: number;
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
    return {
        dojoId: snapshot.dojoId,
        dojoName: snapshot.dojoName,
        ownerName: snapshot.ownerName,
        reputation: snapshot.reputation,
        level: snapshot.level,
        studentCount: snapshot.studentCount,
    };
}

export type DojoCardResult =
    | { readonly ok: true; readonly card: DojoCard }
    | { readonly ok: false; readonly reason: 'not-found' | 'unavailable' };

/** 摘要卡欄位（照 UX 圖：館主名稱、傳承弟子、今日可拜訪、世代） */
export interface DojoCard {
    readonly dojoName: string;
    readonly ownerName: string;
    readonly pupilName: string;
    readonly generation: number;
    readonly visitsToday: number;
    readonly visitLimit: number;
    /** 今天還能不能拜訪；拜訪功能未接前由按鈕顯示但不執行 */
    readonly canVisit: boolean;
}

/** 單間道場摘要卡 */
export async function dojoCard(port: DojoSnapshotPort, dojoId: string): Promise<DojoCardResult> {
    const res = await port.fetchSnapshot(dojoId);
    if (!res.ok) return { ok: false, reason: res.reason };
    const s = res.snapshot;
    return {
        ok: true,
        card: {
            dojoName: s.dojoName,
            ownerName: s.ownerName,
            pupilName: s.pupilName,
            generation: s.generation,
            visitsToday: s.visitsToday,
            visitLimit: s.visitLimit,
            canVisit: s.visitsToday < s.visitLimit,
        },
    };
}

export type DojoSummaryResult =
    | { readonly ok: true; readonly lines: readonly string[] }
    | { readonly ok: false; readonly reason: 'not-found' | 'unavailable' };

/** 單間道場摘要：三行（舊版文字摘要，保留給測試與其他呼叫端） */
export async function dojoSummary(port: DojoSnapshotPort, dojoId: string): Promise<DojoSummaryResult> {
    const res = await port.fetchSnapshot(dojoId);
    if (!res.ok) return { ok: false, reason: res.reason };
    const s = res.snapshot;
    return { ok: true, lines: [`道場主：${s.ownerName}`, `道場等級：${s.level}`, `門下弟子：${s.studentCount} 人`] };
}
