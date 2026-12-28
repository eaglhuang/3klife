/**
 * 備份保留純邏輯（PROG-2-12787）：挑要刪的備份、低空間警告、備份頁說明文字。
 * 不接 IO、不接雲端；全部為純函式，不變更輸入。
 *
 * 規則（總PM）：
 * - 自動備份最多保留 BACKUP_RETENTION_MAX 份；滿了才刪最舊的自動備份。
 * - 手動備份永不自動刪除。
 * - 要新增手動備份而手動已滿：不刪任何檔，回傳 needsUserChoice 讓玩家自己選。
 * - protectedId（正在玩的存檔）永不列入刪除，即使超出名額。
 */

/** 正式開關，預設關閉（未上線前不啟用備份保留）。 */
export const BACKUP_RETENTION_ENABLED = false;

/** 每種備份（自動／手動）各自的名額上限。 */
export const BACKUP_RETENTION_MAX = 3;

/** 低空間警告的預設餘裕：5 MB。 */
const DEFAULT_LOW_STORAGE_MARGIN_BYTES = 5 * 1024 * 1024;

export type BackupKind = 'auto' | 'manual';

export type BackupEntry = {
    id: string;
    savedAtMs: number;
    sizeBytes: number;
    kind: BackupKind;
};

/**
 * 挑出要刪的自動備份 id（由舊到新排列）。
 * 只看 kind === 'auto'；依 savedAtMs 由新到舊保留最新 max 份，其餘刪除；
 * protectedId 不列入刪除。
 */
export function pickBackupsToRemove(
    entries: BackupEntry[],
    protectedId: string | null,
    max = BACKUP_RETENTION_MAX,
): string[] {
    const keep = Number.isFinite(max) ? Math.max(0, Math.floor(max)) : BACKUP_RETENTION_MAX;
    const newestFirst = entries
        .filter((e) => e.kind === 'auto')
        .slice()
        .sort((a, b) => b.savedAtMs - a.savedAtMs);
    const overflowOldestFirst = newestFirst.slice(keep).reverse();
    return overflowOldestFirst
        .filter((e) => e.id !== protectedId)
        .map((e) => e.id);
}

export type NewBackupPlan = {
    /** 新增前要刪的自動備份 id（由舊到新）。 */
    removeIds: string[];
    /** true 表示手動已滿、需玩家選擇；此時不刪任何檔。 */
    needsUserChoice: boolean;
};

/**
 * 規劃新增一份備份時的動作（純計算，不刪檔）。
 * - 新增手動：手動已滿 → needsUserChoice；否則不刪。
 * - 新增自動：先刪到「既有自動 max-1 份」，加上新的一份後剛好 max 份。
 */
export function planNewBackup(
    entries: BackupEntry[],
    incomingKind: BackupKind,
    protectedId: string | null,
    max = BACKUP_RETENTION_MAX,
): NewBackupPlan {
    if (incomingKind === 'manual') {
        const manualCount = entries.filter((e) => e.kind === 'manual').length;
        return { removeIds: [], needsUserChoice: manualCount >= max };
    }
    return {
        removeIds: pickBackupsToRemove(entries, protectedId, max - 1),
        needsUserChoice: false,
    };
}

/**
 * 空間不足警告：剩餘空間扣掉要寫入的量後，若低於餘裕則回傳 true。
 * 任一數值非有限數字（NaN、Infinity）一律視為 true（保守警告）。
 */
export function lowStorageWarning(
    freeBytes: number,
    incomingBytes: number,
    marginBytes = DEFAULT_LOW_STORAGE_MARGIN_BYTES,
): boolean {
    if (!Number.isFinite(freeBytes) || !Number.isFinite(incomingBytes) || !Number.isFinite(marginBytes)) {
        return true;
    }
    return freeBytes - incomingBytes < marginBytes;
}

/** 備份頁說明文字，數字取自 BACKUP_RETENTION_MAX。 */
export function backupPageNote(): string {
    return `最多保留 ${BACKUP_RETENTION_MAX} 份`;
}
