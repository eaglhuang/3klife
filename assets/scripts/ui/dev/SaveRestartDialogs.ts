// @spec-source → PROG-2-12361 標題設定「重新開始／還原上一局」；畫面改由 coreux/SettingsPage 顯示（PROG-2-12418）
/**
 * SaveRestartDialogs — 設定頁「重新開始」「還原上一局」用到的存檔動作。
 *
 * 流程：先讀出目前這局（與備份）的摘要給確認頁；確定後才呼叫存檔服務：
 * 重新開始＝備份驗過才清舊檔；還原＝目前這局與備份對調。成功後重新載入遊戲。
 * 備份、清除、對調的規則都在 PlayerSaveService。
 */
import { game } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { PlayerRosterService } from '../../core/services/PlayerRosterService';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { SaveRestartInfoResult } from '../../shared/api/ApiCommands';
import { reloadApp, runRestartJob } from '../../core/services/SaveRestartRunner';
import { planAfterReload } from '../../core/services/SaveReloadFailPrompt';
import { SAVE_RESTART_FALLBACK, failureKey } from '../../core/services/SaveRestartText';
import { showSaveReloadFailOverlay } from './SaveReloadFailOverlay';

function t(key: string): string {
    const text = services().i18n.t(key);
    return text === key ? (SAVE_RESTART_FALLBACK[key] ?? key) : text;
}

/** 目前這局與上一局備份的簡述（走 save.restartInfo 查詢；查不到當作沒有） */
export async function restartInfo(): Promise<SaveRestartInfoResult> {
    try {
        const res = await services().api.query<SaveRestartInfoResult>('save.restartInfo', {});
        if (!isApiFail(res)) return res.result;
    } catch { /* 查不到就當作沒有 */ }
    return { current: null, backup: null };
}

export type RestartKind = 'restart' | 'restore';

/** 玩家按下確定後執行；訊息用 onStatus 回報，成功回 true 並在 0.6 秒後重新載入遊戲，失敗回 false */
export async function runRestartAndReload(kind: RestartKind, onStatus: (text: string) => void): Promise<boolean> {
    onStatus(t(`save.${kind}.working`));
    try {
        // 大廳按時遊戲還在跑：runRestartJob 先關自動存檔，失敗才重新打開
        const result = await runRestartJob(kind, services().api, services().session);
        if (result.ok === false) { onStatus(t(failureKey(kind, result.reason))); return false; }
        if (kind === 'restart') PlayerRosterService.clear();
        onStatus(t(`save.${kind}.done`));
        setTimeout(() => {
            const reloaded = reloadApp((globalThis as { location?: { reload?: () => void } }).location, () => { game.restart(); });
            const plan = planAfterReload(reloaded);
            if (plan.showOverlay) {
                const message = t(plan.textKey);
                onStatus(message);
                showSaveReloadFailOverlay(message);
            }
        }, 600);
        return true;
    } catch {
        onStatus(t(failureKey(kind, 'RESTORE_FAILED')));
        return false;
    }
}
