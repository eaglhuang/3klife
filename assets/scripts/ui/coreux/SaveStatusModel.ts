/**
 * SaveStatusModel — 存檔狀態列純邏輯（PROG-2-12787）
 *
 * 不接 Cocos 節點、不接雲端。雲端判斷由雲端端完成，本檔只把狀態轉成顯示文字與橘點旗標。
 */

/** 正式開關，預設關閉；開啟前需總PM 同意 */
export const SAVE_STATUS_ROW_ENABLED = false;

export type SaveSyncState =
    | { kind: 'synced'; minutesAgo: number }
    | { kind: 'pending' }
    | { kind: 'offline_queued' };

/** 存檔狀態列文字 */
export function saveStatusText(state: SaveSyncState): string {
    switch (state.kind) {
        case 'synced': {
            const minutes = Math.max(0, Math.floor(state.minutesAgo));
            if (minutes === 0) return '已備份到雲端：剛剛';
            return `已備份到雲端：${minutes} 分鐘前`;
        }
        case 'pending':
            return '有新進度，等網路';
        case 'offline_queued':
            return '已排隊，一連上網就送';
    }
}

/** 大廳雲朵是否顯示橘點：待送與已排隊為 true，已備份為 false */
export function saveStatusHasDot(state: SaveSyncState): boolean {
    return state.kind !== 'synced';
}

export const SAVE_STATUS_BUTTON_LABEL = '立即備份';
export const SAVE_STATUS_BACKUP_OFFLINE_HINT = '已排隊，一連上網就送';
/** 設定頁存檔狀態列標題（先寫死，不走 i18n） */
export const SAVE_STATUS_ROW_TITLE = '存檔狀態';

/**
 * 目前存檔同步狀態（UI 接線用的暫代來源）。
 * TODO: 正式版改由 CloudSaveSync 提供；現在固定回傳「已備份：剛剛」。
 */
export function getSaveSyncState(): SaveSyncState {
    return { kind: 'synced', minutesAgo: 0 };
}
