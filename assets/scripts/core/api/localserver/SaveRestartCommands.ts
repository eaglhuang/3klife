// @spec-source → PROG-2-12361 重新開始／還原上一局；共用框架總綱規格書 (doc_spec_1182) §5.7 存檔即 API
/**
 * SaveRestartCommands — 重新開始／還原上一局（save.restartInfo／save.restart／save.restore）在本機 adapter 的處理器。
 *
 * 備份驗證、清除、對調的規則都在宿主（單機＝PlayerSaveService），這裡只做命令轉接，畫面不碰存檔後端。
 * 失敗時 message 就是原因代碼（NO_SAVE／BACKUP_FAILED／CLEAR_FAILED／NO_BACKUP／BACKUP_INVALID／RESTORE_FAILED），畫面用它挑說明文字。
 */
import type { SaveBriefDto, SaveRestartInfoResult, SaveRestartResultDto } from '../../../shared/api/ApiCommands';
import { ApiError } from '../../../shared/api/ApiErrors';
import type { LocalApiAdapter } from './LocalApiAdapter';
import { sealSaves } from './SaveCommands';

export interface SaveRestartHost {
    describeCurrent(): Promise<SaveBriefDto | null>;
    describeRestartBackup(): Promise<SaveBriefDto | null>;
    restartWithBackup(now?: number): Promise<{ ok: true } | { ok: false; reason: string }>;
    restoreFromRestartBackup(now?: number): Promise<{ ok: true } | { ok: false; reason: string }>;
}

export function registerSaveRestartCommands(adapter: LocalApiAdapter, getHost: () => SaveRestartHost | null): void {
    const hostOf = (): SaveRestartHost => {
        const host = getHost();
        if (!host) throw new ApiError('SAVE_FAILED', 'RESTART_HOST_NOT_READY');
        return host;
    };
    const run = async (job: (host: SaveRestartHost) => Promise<{ ok: true } | { ok: false; reason: string }>): Promise<{ result: SaveRestartResultDto }> => {
        let res: { ok: true } | { ok: false; reason: string };
        try {
            res = await job(hostOf());
        } catch (error) {
            if (error instanceof ApiError) throw error;
            throw new ApiError('SAVE_FAILED', 'RESTORE_FAILED');
        }
        if (res.ok === false) throw new ApiError('SAVE_FAILED', res.reason);
        // Saves still arriving before the reload would overwrite the new game with the old one.
        sealSaves(adapter);
        return { result: { ok: true } };
    };

    adapter.register('save.restartInfo', async () => {
        const host = hostOf();
        const result: SaveRestartInfoResult = { current: await host.describeCurrent(), backup: await host.describeRestartBackup() };
        return { result };
    });
    adapter.register('save.restart', () => run((host) => host.restartWithBackup(Date.now())));
    adapter.register('save.restore', () => run((host) => host.restoreFromRestartBackup(Date.now())));
}
