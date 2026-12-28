/**
 * V66TopResTap.ts — v66 頂欄資源三格（糧草／金／銀兩）點擊的純資料部分（無 cc 相依，供測試）。
 *
 * 開關：V66_TOP_RES_TAP 預設 false。關閉時畫面、節點、文字與改動前完全相同（不掛圖示、不掛點擊、不改文字）。
 * 節點 id：版面 JSON 的 v66ResGrainChip／v66ResGoldChip／v66ResSilverChip（面板，150×56）。
 * 事件：點糧草發 V66_RES_TAP_GRAIN；點金發 V66_RES_TAP_GOLD；點銀兩發 V66_RES_TAP_SILVER。
 *       金與銀兩都發，由天下接；天下未做好前不開，本組不加反應或可點外觀。
 * 可點範圍：至少 88×88 設計 px（見 V66TopResTapView.ts，用 installCssTouchTarget）。
 * 數字：過萬用「1.2萬」格式，未過萬保留原數字。
 */

/** 頂欄資源點擊總開關：預設關閉。 */
export const V66_TOP_RES_TAP = false;

export const V66_RES_TAP_GRAIN = 'V66_RES_TAP_GRAIN';
export const V66_RES_TAP_GOLD = 'V66_RES_TAP_GOLD';
export const V66_RES_TAP_SILVER = 'V66_RES_TAP_SILVER';

export type V66ResKind = 'grain' | 'gold' | 'silver';

/** 面板 id（版面 JSON）。 */
export const V66_RES_CHIP_ID: Readonly<Record<V66ResKind, string>> = {
    grain: 'v66ResGrainChip',
    gold: 'v66ResGoldChip',
    silver: 'v66ResSilverChip',
};

/** 圖示占位名稱（圖集 json frames 的 key）。 */
export const V66_RES_ICON_FRAME: Readonly<Record<V66ResKind, string>> = {
    grain: 'res_grain',
    gold: 'res_gold',
    silver: 'res_silver',
};

/** 文字 id（與 lobby 版面 label 的 id 相同），沿用既有 resFood／resGold／resSilver。 */
export const V66_RES_TEXT_ID: Readonly<Record<V66ResKind, string>> = {
    grain: 'resFood',
    gold: 'resGold',
    silver: 'resSilver',
};

/** 點擊事件名。 */
export const V66_RES_TAP_EVENT: Readonly<Record<V66ResKind, string>> = {
    grain: V66_RES_TAP_GRAIN,
    gold: V66_RES_TAP_GOLD,
    silver: V66_RES_TAP_SILVER,
};

/** 可點範圍下限（設計 px）。 */
export const V66_RES_TAP_MIN_PX = 88;

/**
 * 數字格式：<1 萬原樣；≥1 萬以「萬」為單位，一位小數，整數萬不帶 .0（10000→1萬、12000→1.2萬）。
 * 負數與非有限數字回傳原字串（不改），避免顯示錯誤。
 */
export function v66FormatResNumber(n: number): string {
    if (!Number.isFinite(n)) return String(n);
    const abs = Math.abs(n);
    if (abs < 10000) return String(Math.trunc(n));
    const wan = Math.trunc(n / 1000) / 10;
    return `${wan.toFixed(1).replace(/\.0$/, '')}萬`;
}

/** 頂欄單行文字：`標籤 數字`（與 LobbyCityHubController 的格式相同）。 */
export function v66ResLine(label: string, value: number): string {
    return `${label} ${v66FormatResNumber(value)}`;
}

/** 開關開啟時才覆寫頂欄三格的文字；開關關閉回傳空物件（呼叫端不改文字）。 */
export function v66TopResTexts(
    enabled: boolean,
    labels: Readonly<Record<V66ResKind, string>>,
    values: Readonly<Record<V66ResKind, number>>,
): Partial<Record<string, string>> {
    if (!enabled) return {};
    const out: Record<string, string> = {};
    for (const k of ['grain', 'gold', 'silver'] as const) {
        out[V66_RES_TEXT_ID[k]] = v66ResLine(labels[k], values[k]);
    }
    return out;
}
