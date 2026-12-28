/**
 * SaveBackupListModel — 備份頁列表的純邏輯（PROG-2-12787 畫面骨架）。
 * 不 import cc、不接 IO；開關 BACKUP_RETENTION_ENABLED 關閉時此檔不影響畫面。
 *
 * TODO 暫代清單（正式版前必須處理，總PM 規定：不動存檔底層）：
 * 1. loadBackupEntries() 目前回傳空陣列；正式版由「手動備份 API」提供資料。目前無此 API。
 * 2. 手動備份 API 未接：SaveRecoveryNotice 的「新增手動備份」只做滿額判斷，未實際寫入。
 * 3. 列表資料來源未定：自動備份清單來源（存檔層／雲端）尚未決定，暫以空陣列代替。
 * 4. 新增文字（備份頁說明、列表空白、未開放提示等）尚未進 i18n 四語檔，目前用內建繁中備援。
 */
import { BACKUP_RETENTION_MAX, type BackupEntry, type BackupKind } from '../../core/storage/BackupRetention';

/** 備份頁頂部說明，數字取自 BACKUP_RETENTION_MAX。 */
export const BACKUP_PAGE_NOTE = `最多保留 ${BACKUP_RETENTION_MAX} 份`;

export type BackupRow = {
    id: string;
    /** 存檔時間（本地時間，格式 YYYY-MM-DD HH:mm）。 */
    label: string;
    /** 「自動」或「手動」。 */
    kindText: string;
};

const KIND_TEXT: Readonly<Record<BackupKind, string>> = {
    auto: '自動',
    manual: '手動',
};

function pad(n: number): string {
    return String(n).padStart(2, '0');
}

/** 把毫秒時間轉成本地時間的 YYYY-MM-DD HH:mm。 */
export function formatBackupLabel(savedAtMs: number): string {
    const d = new Date(savedAtMs);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 備份列表列資料：依 savedAtMs 由新到舊排序。
 * 不變更輸入陣列。
 */
export function buildBackupRows(entries: BackupEntry[]): BackupRow[] {
    return entries
        .slice()
        .sort((a, b) => b.savedAtMs - a.savedAtMs)
        .map((e) => ({
            id: e.id,
            label: formatBackupLabel(e.savedAtMs),
            kindText: KIND_TEXT[e.kind],
        }));
}

/** 手動已滿時的選擇提示（數字取自 BACKUP_RETENTION_MAX）。 */
export function backupFullChoiceText(): string {
    return `已滿 ${BACKUP_RETENTION_MAX} 份，請選一份換掉`;
}

/**
 * 取得備份列表資料。
 * TODO：正式版由手動備份 API 提供；目前無此 API，回傳空陣列。
 */
export function loadBackupEntries(): BackupEntry[] {
    return [];
}
