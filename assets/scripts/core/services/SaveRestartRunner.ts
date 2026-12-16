// @spec-source → PROG-2-12361 標題／大廳設定「重新開始／還原上一局」
/**
 * 執行重新開始／還原：先關遊戲的自動存檔（大廳裡遊戲還在跑，避免清檔或換檔後被舊的記憶體狀態寫回），
 * 再走共通 API 的 save.restart／save.restore 命令；成功就保持關閉（接著會重新載入），失敗才重新打開。純邏輯，不依賴 cc。
 */
import type { SaveRestartFailure, SaveRestartResult } from './PlayerSaveService';
import type { SaveRestartResultDto } from '../../shared/api/ApiCommands';
import { isApiFail, type ApiResult } from '../../shared/api/ApiProtocol';

export interface AutoSaveSwitch {
    setAutoSave(enabled: boolean): void;
}

export interface RestartCmdPort {
    cmd<T = unknown>(name: 'save.restart' | 'save.restore', args?: unknown): Promise<ApiResult<T>>;
}

/**
 * 換存檔後重新載入：網頁整頁重載（game.restart 會讓已快取的圖片失效，標題立繪變空白）；
 * 沒有 location 的原生平台才用引擎重啟。
 */
export function reloadApp(page: { reload?: () => void } | null | undefined, engineRestart: () => void): void {
    try {
        if (page?.reload) page.reload();
        else engineRestart();
    } catch { /* 預覽環境無法重啟時，玩家手動重新整理即可 */ }
}

const KNOWN_REASONS: readonly SaveRestartFailure[] = ['NO_SAVE', 'BACKUP_FAILED', 'CLEAR_FAILED', 'NO_BACKUP', 'BACKUP_INVALID', 'RESTORE_FAILED'];

export async function runRestartJob(kind: 'restart' | 'restore', api: RestartCmdPort, session: AutoSaveSwitch): Promise<SaveRestartResult> {
    session.setAutoSave(false);
    let result: SaveRestartResult;
    try {
        const res = await api.cmd<SaveRestartResultDto>(kind === 'restart' ? 'save.restart' : 'save.restore', {});
        if (!isApiFail(res)) {
            result = { ok: true };
        } else {
            const message = res.message;
            const reason = KNOWN_REASONS.find((r) => r === message);
            result = { ok: false, reason: reason ?? (kind === 'restart' ? 'BACKUP_FAILED' : 'RESTORE_FAILED') };
        }
    } catch {
        result = { ok: false, reason: kind === 'restart' ? 'BACKUP_FAILED' : 'RESTORE_FAILED' };
    }
    if (result.ok === false) session.setAutoSave(true);
    return result;
}
