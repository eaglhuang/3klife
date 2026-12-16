// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §8 底列、§15 畫面與效能；實作卡 PROG-2-11488
/**
 * 出征編制底部武將頭像列的可視窗計算（純函式，無 cc 依賴，可單元測試）。
 *
 * 節點池規則（§15-13）：節點數只跟「可視格數＋緩衝」有關，與名冊人數無關；
 * 捲動時只換掉節點上的資料，不新建節點。
 */

import { avatarTalkFrameColor } from '../../core/systems/AvatarTalkHead';

/** 頭像框色：女粉紅、男／未知淺藍（與台詞泡泡同一套） */
export function stripFrameRgb(gender?: string | null): { r: number; g: number; b: number } {
    return avatarTalkFrameColor(gender);
}

export interface StripWindowInput {
    /** 名冊總筆數 */
    total: number;
    /** 單格寬度（含間距前的格寬） */
    cellWidth: number;
    /** 格與格之間的間距 */
    gap: number;
    /** 可視區寬度 */
    viewportWidth: number;
    /** 目前橫向捲動量（向左捲為正，與內容左移量相同） */
    scrollX: number;
    /** 左右各多備的格數，避免快速捲動時露白 */
    buffer?: number;
}

export interface StripWindow {
    /** 第一個要畫的資料索引（含） */
    first: number;
    /** 最後一個要畫的資料索引（不含） */
    end: number;
    /** 需要的節點數（固定上限，與 total 無關） */
    poolSize: number;
    /** 內容總寬，供捲動範圍計算 */
    contentWidth: number;
    /** 捲動量的合法範圍上限（最小為 0） */
    maxScroll: number;
}

/** 把捲動量夾在合法範圍內（不會捲出頭或尾） */
export function clampStripScroll(scrollX: number, total: number, cellWidth: number, gap: number, viewportWidth: number): number {
    const contentWidth = contentWidthOf(total, cellWidth, gap);
    const maxScroll = Math.max(0, contentWidth - viewportWidth);
    if (!Number.isFinite(scrollX) || scrollX < 0) return 0;
    return Math.min(scrollX, maxScroll);
}

function contentWidthOf(total: number, cellWidth: number, gap: number): number {
    if (total <= 0) return 0;
    return total * cellWidth + (total - 1) * gap;
}

/** 算出這一刻要畫哪些格；總筆數為 0 時 first = end = 0 */
export function computeStripWindow(input: StripWindowInput): StripWindow {
    const { total, cellWidth, gap, viewportWidth } = input;
    const buffer = input.buffer ?? 2;
    const contentWidth = contentWidthOf(total, cellWidth, gap);
    const maxScroll = Math.max(0, contentWidth - viewportWidth);
    const scroll = clampStripScroll(input.scrollX, total, cellWidth, gap, viewportWidth);
    const step = cellWidth + gap;
    if (total <= 0 || step <= 0) {
        return { first: 0, end: 0, poolSize: 0, contentWidth, maxScroll };
    }
    const visibleFirst = Math.floor(scroll / step);
    const visibleLast = Math.ceil((scroll + viewportWidth) / step);
    const first = Math.max(0, visibleFirst - buffer);
    const end = Math.min(total, visibleLast + buffer);
    // 可視格數向上取整加上左右緩衝，與總筆數無關
    const poolSize = Math.min(total, Math.ceil(viewportWidth / step) + buffer * 2 + 1);
    return { first, end: Math.max(first, end), poolSize, contentWidth, maxScroll };
}
