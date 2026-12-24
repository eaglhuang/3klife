/**
 * LifePaletteToneKey — 五維欄位名 → 色票 D 套的中文鍵（與 LifeLayerUi 同用）。
 * 中文鍵放在 cocos/ 層（中文備用字慣例）；純資料，不依賴 cc。
 */
import type { LifeTone } from '../LifeLayerModel';

/** 色票 ui-palette.json 的 D 套五維鍵仍是中文（資料值，來源檔不改）；這裡做對應 */
const PALETTE_TONE_KEY: Readonly<Record<LifeTone, string>> = {
    str: '武',
    int: '智',
    lea: '統',
    pol: '政',
    cha: '魅',
};

/** 五維欄位名 → 色票 D 套五維的中文鍵 */
export function paletteToneKey(tone: LifeTone): string {
    return PALETTE_TONE_KEY[tone];
}
