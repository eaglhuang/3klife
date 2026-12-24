/**
 * AcademyMobilePalette — 學府手機版共用色票（純常數，不依賴 cc）。
 * 上課飄字、成果條、羈絆條、精力條、標題列都從這裡取色，元件內不散寫色碼。
 * 五維色、羈絆、精力五者要一眼分得開：五維色相各不相同，羈絆用亮青，精力用金黃。
 */
import type { AcademyStatKey } from './AcademyMobileTypes';

/** 五課圓鈕底色（稿件 A）：武力紅、統率藍、智力紫、政治綠、魅力玫瑰粉 */
export const MOBILE_STAT_COLOR: Readonly<Record<AcademyStatKey, string>> = {
    str: '#b8382c', lea: '#2f5f9e', int: '#7d3fc0', pol: '#3d7a45', cha: '#e75a8f',
};

/** 深色描邊（字與條共用） */
export const PALETTE_INK = '#2a1a0e';
/** 飄字字色（亮黃，搭深色粗描邊） */
export const PALETTE_FX_TEXT = '#fff7a8';
/** 條的底槽（深色，讓能力色與羈絆色有對比） */
export const PALETTE_BAR_TRACK = '#1e1408';
/** 羈絆條：亮青（不與五維任何一色撞色） */
export const PALETTE_BOND = '#4fd8ff';
/** 精力條：正常金黃、低精力淺橘（與五維、羈絆都不同色相） */
export const PALETTE_ENERGY_OK = '#f2c12e';
export const PALETTE_ENERGY_LOW = '#ff9f43';
/** 標題列（課程斜角色帶、結算矮卡名條）：深墨底、米白字 */
export const PALETTE_TITLE_BAR = '#2a1f17';
export const PALETTE_TITLE_TEXT = '#fff6e0';
/** 成果卡數字字色（深褐，底為米色紙） */
export const PALETTE_RESULT_TEXT = '#3a2410';
