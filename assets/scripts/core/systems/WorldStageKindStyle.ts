// @spec-source → UI-2-0123／UI-2-0126（勢力圖換季聚焦）；效果種類由 hall-map-events.json 的 fx 欄位指定
/**
 * WorldStageKindStyle — 勢力圖季度演出的效果種類與顏色工具（純邏輯，不依賴 cc）。
 *
 * 每種事件用哪個效果，寫在 assets/resources/data/hall-map/hall-map-events.json 的 eventKinds.fx；
 * 這裡只定義可用的效果名稱，以及 #RRGGBB 轉 RGB 的小工具。
 */
export const WORLD_STAGE_FX = [
    'clash',     // 征戰：箭頭衝擊＋色塊吞併
    'caravan',   // 經商、送禮：金幣沿線移動
    'link',     // 外交、會談、結盟：連線＋握手字章
    'redline',   // 姻親：紅線＋喜字
    'shadow',    // 計略、情報、刺殺、圍城：暗色虛線＋問號或驚嘆號
    'festival',  // 表演、告捷：光點散開
    'quake',     // 天災：地區閃爍＋雲雨
    'fire',      // 人禍、外族、占據：邊境火光
    'domestic',  // 內政：小圈脈動
] as const;

export type WorldStageFx = (typeof WORLD_STAGE_FX)[number];

export function isWorldStageFx(value: unknown): value is WorldStageFx {
    return typeof value === 'string' && (WORLD_STAGE_FX as readonly string[]).includes(value);
}

/** #RRGGBB → 0～255 的 RGB（HallMapFxLayer 用來組 cc.Color，本檔不依賴 cc）。 */
export function worldStageHexRgb(hex: string): { r: number; g: number; b: number } {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
    if (!m) return { r: 255, g: 255, b: 255 };
    const v = parseInt(m[1], 16);
    return { r: (v >> 16) & 0xff, g: (v >> 8) & 0xff, b: v & 0xff };
}
