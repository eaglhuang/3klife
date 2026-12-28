/**
 * 諸侯戰報畫面的開關（預設全部關；關著時畫面與現在完全一樣）。
 *
 * - WORLD_REPORT_ENABLED：戰報入口與城主轉移顯示。預設 false。
 * - WORLD_REPORT_DEMO_ALLOWED：允許取用假資料的開發建置開關。預設 false，正式路徑永不為 true。
 * 假資料只在「兩個開關都開」且網址有 worldReportDemo=1 時才會被取用。
 */
import { previewSearch } from '../systems/PreviewUrl';

export const WORLD_REPORT_ENABLED = false;
export const WORLD_REPORT_DEMO_ALLOWED = false;

/** 天下季報入口：預設關，網址 ?worldSeasonReport=1 開（只有預覽模式有效） */
export function worldSeasonReportOn(): boolean {
    return /[?&]worldSeasonReport=1(&|$)/.test(previewSearch());
}

export function demoRequestedFromSearch(search: string): boolean {
    return /[?&]worldReportDemo=1(&|$)/.test(search);
}

/**
 * 決定畫面要餵哪一份資料。
 * - 開關關：一律 null（不畫）。
 * - 假資料只有 allowDemo 與 demoRequested 同時為真才會呼叫 demo()。
 * - 其餘用 real（真資料，接線前為 null）。
 */
export function worldReportInputOf<T>(
    o: { enabled: boolean; allowDemo: boolean; demoRequested: boolean },
    real: T | null,
    demo: () => T,
): T | null {
    if (!o.enabled) return null;
    if (o.allowDemo && o.demoRequested) return demo();
    return real;
}
