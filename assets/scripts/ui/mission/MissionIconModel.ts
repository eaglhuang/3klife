// @spec-source → 大廳任務完整循環規格書 doc_spec_1178；任務新畫面（PROG-2-12393）；圖集由 tools/gen-mission-icon-sheet.js 產生
/**
 * MissionIconModel — 任務圖示小圖集的切格表。純邏輯，不依賴 cc。
 *
 * Unity 對照：像 Sprite Atlas 的切圖設定表。
 */
export const MISSION_ICON_SHEET_PATH = 'ui/mission-icons/mission_icon_sheet';
export const MISSION_ICON_CELL = 96;
export const MISSION_ICON_COLS = 5;

/** 順序就是圖集格子順序，要和產生工具一致 */
export const MISSION_ICONS = [
    'grain', 'troops', 'gold', 'silver', 'fame',
    'generalExp', 'officerExp', 'friend', 'time', 'energy',
    'scout', 'chestSmall', 'chestMedium', 'chestLarge', 'chestSecret',
    'injured', 'relationDown', 'gems',
] as const;
export type MissionIcon = typeof MISSION_ICONS[number];

export function missionIconRect(icon: MissionIcon): { x: number; y: number; width: number; height: number } {
    const i = MISSION_ICONS.indexOf(icon);
    return {
        x: (i % MISSION_ICON_COLS) * MISSION_ICON_CELL,
        y: Math.floor(i / MISSION_ICON_COLS) * MISSION_ICON_CELL,
        width: MISSION_ICON_CELL,
        height: MISSION_ICON_CELL,
    };
}

/** 獎勵種類 → 圖示；還沒有專屬圖示的種類先用木箱，不留空白 */
export function missionRewardIcon(kind: string): MissionIcon {
    return (MISSION_ICONS as readonly string[]).includes(kind) ? kind as MissionIcon : 'chestSmall';
}

/** 獎勵大小 1～3 星 → 小、中、大寶箱 */
export function missionChestIcon(stars: number): MissionIcon {
    return stars >= 3 ? 'chestLarge' : stars === 2 ? 'chestMedium' : 'chestSmall';
}
