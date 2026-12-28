// @spec-source → 共用框架總綱規格書 (doc_spec_1182) §5.2 本機 adapter
/**
 * WorkTutorialStorage — 打工小遊戲「示範已看過」旗標的本機讀寫入口（客戶端專用，import cc）。
 *
 * 只是本機偏好（不進遊戲存檔）。取 sys.localStorage 的唯一地方放在 API 層；
 * 業務邏輯仍在 core/life/work/WorkMiniGameTutorial.ts，UI 只把這兩個函式當成 read／write 傳入。鍵名不變。
 */
import { sys } from 'cc';

/** 讀一個本機鍵（沒有回 null） */
export function workTutorialRead(key: string): string | null {
    try { return sys.localStorage.getItem(key); } catch { return null; }
}

/** 寫一個本機鍵 */
export function workTutorialWrite(key: string, value: string): void {
    try { sys.localStorage.setItem(key, value); } catch { /* 只是本機偏好 */ }
}
