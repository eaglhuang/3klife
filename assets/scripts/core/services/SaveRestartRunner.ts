// @spec-source → PROG-2-12361 標題／大廳設定「重新開始／還原上一局」
/**
 * 執行重新開始／還原：先關遊戲的自動存檔（大廳裡遊戲還在跑，避免清檔或換檔後被舊的記憶體狀態寫回），
 * 成功就保持關閉（接著會重新載入），失敗才重新打開。純邏輯，不依賴 cc。
 */
import type { PlayerSaveService, SaveRestartResult } from './PlayerSaveService';

export interface AutoSaveSwitch {
    setAutoSave(enabled: boolean): void;
}

export async function runRestartJob(kind: 'restart' | 'restore', service: PlayerSaveService, session: AutoSaveSwitch): Promise<SaveRestartResult> {
    session.setAutoSave(false);
    let result: SaveRestartResult;
    try {
        result = kind === 'restart' ? await service.restartWithBackup() : await service.restoreFromRestartBackup();
    } catch {
        result = { ok: false, reason: kind === 'restart' ? 'BACKUP_FAILED' : 'RESTORE_FAILED' };
    }
    if (result.ok === false) session.setAutoSave(true);
    return result;
}
