// @spec-source → 使用者裁定 2026-12-25（沒半身圖時用同一人全身立繪只露上半身，臉不可被切）
/**
 * GeneralBustCrop — 全身立繪在半身框裡的擺位（純函式，不依賴 cc、不產生圖檔）。
 *
 * 座標：hint 用「原圖比例」（0～1，左上為原點）；回傳是圖節點的顯示尺寸與圖中心相對框中心的位移（Cocos，y 向上）。
 * 對準依序：人工校正（data/general-bust-crop-overrides.json）→ 臉部標記（general-avatar-crops.json）
 * → 量測的頭頂（general-portrait-bounds.json）→ 預設值。
 */

export interface BustHint {
    /** 眼睛高（圖高比例） */
    eyeY?: number;
    /** 臉中心（圖寬比例） */
    cx?: number;
    /** 最高的不透明像素（含頭冠，也可能是兵器） */
    headTop?: number;
    /** 量測的頭部中心；受兵器、飄帶影響，只拿一半權重 */
    headCx?: number;
}

export interface BustPlacement {
    width: number;
    height: number;
    x: number;
    y: number;
}

/** 框裡露出的圖高比例（頭到胸腹） */
export const BUST_WINDOW = 0.4;
/** 眼睛在框高的位置（由上往下） */
export const BUST_EYE_AT = 0.3;
/** 為了不切到頭冠，眼睛最多下移到這個位置 */
export const BUST_EYE_AT_MAX = 0.45;
/** 沒有任何標記時的眼睛高；有頭頂量測時是「頭頂往下」多少（29 張臉部標記的中位數） */
export const BUST_DEFAULT_EYE_Y = 0.1;
export const BUST_EYE_BELOW_TOP = 0.086;
/** 瘦長框至少露出的圖寬（以圖高為單位），臉寬才放得下 */
export const BUST_MIN_WIDTH = 0.18;

export function placeBustFromFull(imgW: number, imgH: number, boxW: number, boxH: number, hint: BustHint = {}): BustPlacement {
    const eyeY = (hint.eyeY ?? (hint.headTop !== undefined ? hint.headTop + BUST_EYE_BELOW_TOP : BUST_DEFAULT_EYE_Y)) * imgH;
    const cx = (hint.cx ?? (hint.headCx !== undefined ? (0.5 + hint.headCx) / 2 : 0.5)) * imgW;
    const winH = Math.max(BUST_WINDOW * imgH, BUST_MIN_WIDTH * imgH * (boxH / boxW));
    let top = eyeY - BUST_EYE_AT * winH;
    if (hint.headTop !== undefined) {
        const crown = (hint.headTop - 0.01) * imgH;
        top = Math.min(top, Math.max(crown, eyeY - BUST_EYE_AT_MAX * winH));
    }
    const scale = boxH / winH;
    return {
        width: imgW * scale,
        height: imgH * scale,
        x: (imgW / 2 - cx) * scale,
        y: boxH / 2 - (imgH / 2 - top) * scale,
    };
}
