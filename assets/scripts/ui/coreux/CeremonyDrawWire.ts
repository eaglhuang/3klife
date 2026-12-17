// @spec-source → 典禮抽籤頁新版型（PROG-2-12462）
/**
 * CeremonyDrawWire — 抽籤頁新版的獨立開關與資料轉接（純 TS）。開關預設關、不接線。
 * 籤的內容沿用年終典禮現有的 yearEndLot（YEAR_END_LOTS 目前是空表，內容交稿前整頁不會有籤可抽）。
 */
import { yearEndLot, YEAR_END_LOTS, type YearEndLot } from './YearEndModel';

export const CEREMONY_DRAW_SWITCH = { enabled: false };

/** 一年能抽幾支：照現有年終典禮規則（抽一支明年的籤、收下這支籤）是 1 */
export const CEREMONY_DRAW_MAX = 1;

/** 正式圖（lot_tube/lot_stick/lot_paper）進專案、Cocos 產生 .meta 後，把三個旗標改 true；沒進之前維持色塊，避免讀不到圖 */
export const CEREMONY_DRAW_ART_READY = { tube: false, stick: false, paper: false };

/** 現有籤表有幾支（0＝還沒交稿，抽籤鈕停用） */
export const drawLotCount = (lots: ReadonlyArray<unknown> = YEAR_END_LOTS): number => lots.length;

/** roll 為 0～1；沒有籤回 null。lookup 走翻譯，缺譯時顯示 key 本身由 yearEndLot 的呼叫端處理 */
export function drawLotOf(roll: number, lookup?: (key: string) => string, lots = YEAR_END_LOTS): YearEndLot | null {
    return yearEndLot(roll, (key) => lookup?.(key) ?? key, lots);
}
