/**
 * AcademyMobilePalette — 學府手機版共用色票（純常數，不依賴 cc）。
 * 上課飄字、成果條、羈絆條、精力條都從這裡取色，元件內不散寫色碼。
 */
import type { AcademyStatKey } from './AcademyMobileTypes';

/** 五課圓鈕底色（稿件 A）：武力紅、統率藍、智力紫、政治綠、魅力金黃 */
export const MOBILE_STAT_COLOR: Readonly<Record<AcademyStatKey, string>> = {
    str: '#b8382c', lea: '#2f5f9e', int: '#6a4aa3', pol: '#3d7a45', cha: '#d58a1f',
};

/** 深色描邊（字與條共用） */
export const PALETTE_INK = '#2a1a0e';
/** 飄字字色（亮黃，搭深色粗描邊） */
export const PALETTE_FX_TEXT = '#fff7a8';
/** 條的底槽（深色，讓能力色與粉紅有對比） */
export const PALETTE_BAR_TRACK = '#1e1408';
/** 羈絆條：粉紅 */
export const PALETTE_BOND = '#ff7fb0';
/** 精力條：正常青、低精力紅（不用橘） */
export const PALETTE_ENERGY_OK = '#2fb8a6';
export const PALETTE_ENERGY_LOW = '#d7304a';
/** 成果卡數字字色（深褐，底為米色紙） */
export const PALETTE_RESULT_TEXT = '#3a2410';
