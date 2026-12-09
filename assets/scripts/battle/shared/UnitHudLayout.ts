/**
 * UnitHudLayout — 部隊頭頂 HUD 版面常數與畫面比例（PROG-2-10266，純資料，不依賴 cc，可單測）。
 *
 * 單行「兵種圓章＋兵數」，無底板。座標為名牌座標：原點＝HUD 中心；名牌節點再縮 hudScaleFor(畫面尺寸)。
 * 全部走相對比例（畫面基準 1920x1080，取較短邊比例），不寫死橫式；直式時等比縮小但不低於 0.7 倍。
 */
export const UNIT_HUD_W = 100;
export const UNIT_HUD_ROW_H = 32;
export const UNIT_HUD_ICON_D = 30;
export const UNIT_HUD_ICON_X = -35;
export const UNIT_HUD_NUM_X = 17;
export const UNIT_HUD_NUM_W = 70;
export const UNIT_HUD_FONT = 30;
export const UNIT_HUD_BASE_SCALE = 0.7;
/** 血條：數字列正下方的細條，受傷才顯示 */
export const UNIT_HP_BAR_W = 100;
export const UNIT_HP_BAR_H = 5;
export const UNIT_HP_BAR_Y = -(UNIT_HUD_ROW_H / 2 + 5);
/** 敵方地形小標（PROG-2-10839）：名牌右側、與數字列同高，只顯示極強／極差 */
export const UNIT_TERRAIN_TAG_W = 44;
export const UNIT_TERRAIN_TAG_H = 20;
export const UNIT_TERRAIN_TAG_FONT = 18;
/** 小標在畫面上的字高下限（像素）：1920 級視窗遠高於此，不放大；小視窗（SHOW_ALL 等比縮小）才補足 */
export const UNIT_TERRAIN_TAG_MIN_PX = 9.5;
export const UNIT_TERRAIN_TAG_MAX_BOOST = 3;

/**
 * 小標放大倍數（PROG-2-10839 修正）：名牌字高＝字級 × hudScale × 視窗縮放（screenScale＝設計尺寸到實際像素的比例）。
 * 低於 UNIT_TERRAIN_TAG_MIN_PX 時補足；1920x1080 等大視窗維持 1 倍，外觀不變。
 */
export function terrainTagBoostFor(screenScale: number, hudScale: number = UNIT_HUD_BASE_SCALE): number {
  if (!(screenScale > 0)) return 1;
  const px = UNIT_TERRAIN_TAG_FONT * hudScale * screenScale;
  return Math.min(UNIT_TERRAIN_TAG_MAX_BOOST, Math.max(1, UNIT_TERRAIN_TAG_MIN_PX / px));
}

/** 小標中心 X：左緣固定貼在數字列右側（UNIT_HUD_W/2+4），放大時往右長，不蓋到數字與血條 */
export function terrainTagCenterX(boost: number): number {
  return UNIT_HUD_W / 2 + 4 + (UNIT_TERRAIN_TAG_W * boost) / 2;
}

/** 畫面基準 1920x1080；較短邊比例夾在 0.7～1.2，乘上基準縮放 */
export function hudScaleFor(rootW: number, rootH: number): number {
  if (!(rootW > 0) || !(rootH > 0)) return UNIT_HUD_BASE_SCALE;
  const k = Math.min(rootW / 1920, rootH / 1080);
  return UNIT_HUD_BASE_SCALE * Math.max(0.7, Math.min(1.2, k));
}
