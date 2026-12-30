// PROG-2-11720：治療綠環的外觀設定。純資料、不依賴引擎，供單元測試；UnitRenderer 依此建立治療用的 BuffGainEffectPool。
// 貼圖沿用既有 vfx_core 的 tex_ring_addlife（與 HP− 同一張環），顏色改成治療綠，箭頭朝上表示回復。

/** 治療環貼圖（vfx_core bundle，與 HP− 共用同一張環）。 */
export const HEAL_RING_TEXTURE_PATH = 'vfx_core:textures/rings/tex_ring_addlife';

/** 治療環各層顏色（RGBA 0～255）：環、主圖示、箭頭。 */
export const HEAL_RING_COLORS = {
  ring: { r: 96, g: 230, b: 150, a: 220 },
  main: { r: 150, g: 255, b: 190, a: 236 },
  arrow: { r: 110, g: 240, b: 160, a: 220 },
} as const;

/** 箭頭朝上：治療是回復，與 HP− 的朝下箭頭相反。 */
export const HEAL_RING_ARROW_UP = true;
