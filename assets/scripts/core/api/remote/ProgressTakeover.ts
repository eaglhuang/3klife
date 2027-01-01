// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §4；總PM 2027-01-01 13:22（舊手機跳提示）
/**
 * ProgressTakeover — 伺服器回 E717（這台的序號已被另一台手機用過）時的處理順序：
 * 1. 暫停上傳，待送的紀錄留在 outbox，不重複入帳。
 * 2. 先把這台手機的進度備份一份；備份成功才給「接回雲端進度」按鈕，失敗只提示、不可接回（不可直接蓋掉）。
 * 3. 玩家按下按鈕才換成雲端那份，之後恢復上傳。
 * 畫面（彈窗）由 prompt 回呼負責；這裡只管順序與狀態。
 *
 * Unity 對照：像一個小狀態機 MonoBehaviour，收到伺服器錯誤先呼叫 SaveBackup，再開 Dialog。
 */
import { API_ERRORS } from '../../../shared/api/ApiErrors';
import type { UploadResult } from './CommandUploader';

export const PROGRESS_TAKEOVER_TEXT = {
    message: '這台手機的進度，已經被另一台手機接走了。',
    button: '接回雲端進度',
} as const;

export type ProgressTakeoverText = typeof PROGRESS_TAKEOVER_TEXT;

export interface ProgressTakeoverDeps {
    /** 把這台手機目前的進度另存一份；成功回 true */
    backup: () => Promise<boolean>;
    /** 顯示提示；canRejoin＝false 時不要給按鈕（備份沒成功） */
    prompt: (text: ProgressTakeoverText, canRejoin: boolean) => void;
    /** 換成雲端進度；成功回 true */
    rejoin: () => Promise<boolean>;
}

export type ProgressTakeoverState = 'none' | 'backing_up' | 'prompted' | 'backup_failed';

export class ProgressTakeover {
    private _state: ProgressTakeoverState = 'none';

    public constructor(private readonly _deps: ProgressTakeoverDeps) {}

    public get state(): ProgressTakeoverState {
        return this._state;
    }

    /** 提示期間（含備份中、備份失敗）不上傳 */
    public get uploadsPaused(): boolean {
        return this._state !== 'none';
    }

    public async onUploadResult(result: UploadResult): Promise<void> {
        if (result.kind !== 'rejected' || result.errorCode !== API_ERRORS.PROGRESS_TAKEN_OVER.code) return;
        if (this._state !== 'none') return;
        this._state = 'backing_up';
        let ok = false;
        try {
            ok = await this._deps.backup();
        } catch {
            ok = false;
        }
        this._state = ok ? 'prompted' : 'backup_failed';
        this._deps.prompt(PROGRESS_TAKEOVER_TEXT, ok);
    }

    /** 玩家按「接回雲端進度」；沒有備份過就不動 */
    public async pressRejoin(): Promise<boolean> {
        if (this._state !== 'prompted') return false;
        let ok = false;
        try {
            ok = await this._deps.rejoin();
        } catch {
            ok = false;
        }
        if (ok) this._state = 'none';
        return ok;
    }
}
