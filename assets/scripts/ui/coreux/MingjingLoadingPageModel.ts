// @spec-source → 命鏡載入畫面 UX 圖（巡檢-2318 下半，橫直屏進度條＋小提示區）；派工 12/17 傳承組
/**
 * MingjingLoadingPageModel — 命鏡載入畫面的文字與進度（純 TS，不依賴 cc）。
 *
 * 文字走 i18n ID，查不到譯文時用中文備援。提示句用白話寫，不放術語。
 * 進度是 0～1，顯示時取整數百分比，並限制在 0～100。
 */

export type MingjingLoadingLookup = (key: string) => string | undefined;

export interface MingjingLoadingInput {
    /** 載入進度，0～1；超出範圍會被限制 */
    progress: number;
    /** 提示句的 ID；沒有就用預設提示 */
    tipKey: string | null;
    /** 提示句的中文備援（來自提示資料檔）；譯文查不到時使用 */
    tipFallback: string | null;
}

export interface MingjingLoadingView {
    title: string;
    progressLabel: string;
    /** 0～1，給進度條用 */
    progressRatio: number;
    /** 整數百分比 0～100 */
    percent: number;
    tipLabel: string;
    tipText: string;
}

export const MINGJING_LOADING_DEFAULT_TIP_KEY = 'ui.mingjing.loading.tip_default';
const DEFAULT_TIP = '先到大廳看看今天有什麼事。';

/** 有 {0} 時替換；沒給參數時保留佔位符 */
export function mingjingText(lookup: MingjingLoadingLookup, key: string, fallback: string, ...args: Array<string | number>): string {
    const raw = lookup(key) ?? fallback;
    return raw.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

export function clampProgress(progress: number): number {
    if (!Number.isFinite(progress)) return 0;
    return Math.min(1, Math.max(0, progress));
}

export function mingjingLoadingView(input: MingjingLoadingInput, lookup: MingjingLoadingLookup): MingjingLoadingView {
    const ratio = clampProgress(input.progress);
    const percent = Math.round(ratio * 100);
    const tipText = input.tipKey !== null && lookup(input.tipKey) !== undefined
        ? (lookup(input.tipKey) as string)
        : (input.tipFallback ?? mingjingText(lookup, MINGJING_LOADING_DEFAULT_TIP_KEY, DEFAULT_TIP));
    return {
        title: mingjingText(lookup, 'ui.mingjing.loading.title', '命鏡'),
        progressLabel: mingjingText(lookup, 'ui.mingjing.loading.progress', '載入中 {0}%', percent),
        progressRatio: ratio,
        percent,
        tipLabel: mingjingText(lookup, 'ui.mingjing.loading.tip_label', '小提示'),
        tipText,
    };
}
