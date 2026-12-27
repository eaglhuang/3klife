// @spec-source → PROG-2-12361 標題設定「重新開始／還原上一局」
/**
 * 重新開始／還原視窗的文字拼裝（純邏輯，不依賴 cc，方便單測）。
 * 內建繁中備援；畫面端優先用 i18n 的 save.restart.* ／ save.restore.* 鍵。
 */
import type { SaveBrief, SaveRestartFailure } from './PlayerSaveService';

export const SAVE_RESTART_FALLBACK: Readonly<Record<string, string>> = {
    'save.io.title': '存檔備份', // 既有鍵，重用（設定裡的入口，與 ☰「存檔備份」同名同視窗）
    'save.restart.btn': '重新開始',
    'save.restart.confirm.title': '要重新開始嗎？',
    'save.restart.confirm.brief': '目前進度會先備份，再開新的一局。\n之後可在設定按「還原上一局」換回來。\n只保留最近一份備份。',
    'ui.cancel': '取消', // 既有鍵，重用
    'save.io.close': '關閉', // 既有鍵，重用
    'save.restart.confirm.ok': '確定重新開始',
    'save.restart.working': '備份中，請稍候…',
    'save.restart.done': '已備份並清除舊進度，即將重新開始…',
    'save.restart.fail.NO_SAVE': '目前沒有進度，不需要重新開始。',
    'save.restart.fail.BACKUP_FAILED': '備份沒有成功（可能是儲存空間不足），目前的進度完全沒有動。請先清出空間，或用「匯出存檔」留一份再試。',
    'save.restart.fail.CLEAR_FAILED': '備份已完成，但清除舊進度時出了問題，請關掉遊戲重開再試。',
    'save.reload.fail': '重新載入沒有成功，請關掉再重新打開遊戲。重開前玩的進度不會保存。',
    'save.restore.btn': '還原上一局',
    'save.restore.confirm.title': '要還原上一局嗎？',
    'save.restore.confirm.body': '會把目前這局（第{0}年第{1}季、武將{2}位）換成備份的那局（第{3}年第{4}季、武將{5}位，{6}備份）。\n目前這局會改放進備份槽，兩份對調，不會消失。',
    'save.restore.confirm.body_nocur': '目前沒有進度，會直接讀回備份的那局（第{3}年第{4}季、武將{5}位，{6}備份）。',
    'save.restore.confirm.ok': '確定還原',
    'save.restore.again.title': '真的要還原嗎？',
    'save.restore.again.body': '現在這局會先另存一份，再換成上一局。',
    'save.restore.again.ok': '還原',
    'save.restore.working': '還原中，請稍候…',
    'save.restore.done': '已還原，即將重新載入…',
    'save.restore.fail.NO_BACKUP': '沒有可以還原的備份。',
    'save.restore.fail.BACKUP_INVALID': '備份已損壞，無法還原；目前的進度沒有動。',
    'save.restore.fail.RESTORE_FAILED': '還原沒有完成，目前的進度保留著，沒有遺失。',
};

export type SaveRestartTextKey = keyof typeof SAVE_RESTART_FALLBACK;

/** 取代 {0}{1}… 佔位符 */
export function fillPlaceholders(template: string, args: readonly string[]): string {
    return template.replace(/\{(\d+)\}/g, (m, i: string) => (args[Number(i)] !== undefined ? args[Number(i)] : m));
}

/** 備份時間：月/日 時:分 */
export function savedAtLabel(ms: number | null | undefined): string {
    if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
    const d = new Date(ms);
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 確認視窗內文：current 是目前這局，backup 是備份那局（只在還原時有）。{0-2}＝目前，{3-5}＝備份，{6}＝備份時間 */
export function composeBriefBody(template: string, current: SaveBrief | null, backup: SaveBrief | null): string {
    const args = [
        current ? String(current.year) : '', current ? String(current.season) : '', current ? String(current.generals) : '',
        backup ? String(backup.year) : '', backup ? String(backup.season) : '', backup ? String(backup.generals) : '',
        backup ? savedAtLabel(backup.savedAt) : '',
    ];
    return fillPlaceholders(template, args);
}

export function failureKey(kind: 'restart' | 'restore', reason: SaveRestartFailure): string {
    if (kind === 'restart') return reason === 'NO_SAVE' || reason === 'CLEAR_FAILED' ? `save.restart.fail.${reason}` : 'save.restart.fail.BACKUP_FAILED';
    return reason === 'NO_BACKUP' || reason === 'BACKUP_INVALID' ? `save.restore.fail.${reason}` : 'save.restore.fail.RESTORE_FAILED';
}
