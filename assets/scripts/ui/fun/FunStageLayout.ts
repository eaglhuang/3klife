// @spec-source → 新手第一年樂趣四功能規格書 doc_spec_1347 §1.5；PROG-2-12387（半身像靠左、名字只出現一次）
/**
 * FunStageLayout — 台詞對話框的位置計算（純函式，不依賴 cc，測試直接跑）。
 *
 * 排法：說話的人半身像固定在框內左側、底部貼齊框下緣，頭肩高出框上緣；名字與台詞在右側。
 * 座標原點在畫布中心、y 向上；一律由畫布寬高比例推算，直式與橫式共用同一套公式。
 * Unity 對照：像一個只算 RectTransform 數值的 LayoutCalculator，不碰任何物件。
 */

export type FunStageMode = 'modal' | 'light';

/** 中心點＋寬高 */
export interface StageBox { x: number; y: number; w: number; h: number }

/** 半身像圖的寬高比（半身像圖庫 720x800；立繪裁切後也接近這個比例） */
export const BUST_ASPECT = 0.9;

/** 立繪退回用的裁切：上 52% 高、中間 70% 寬（12/16 抽查 237 張立繪，沒有一張切到臉） */
export const PORTRAIT_CROP = { top: 0.52, width: 0.7 } as const;

export interface FunStageLayout {
    panel: StageBox;
    /** 半身像可用範圍；圖等比縮進來、底部對齊 */
    bust: StageBox;
    /** 有半身像時文字區的左緣；旁白（沒有說話者）用 textLeftPlain */
    textLeft: number;
    textLeftPlain: number;
    textRight: number;
    pad: number;
    font: number;
    /** 台詞最多幾行 */
    textLines: number;
    /** 其他賓客的小頭像（只有兩人以上才有） */
    guests: StageBox[];
}

export function funStageLayout(W: number, H: number, mode: FunStageMode, slotCount: number): FunStageLayout {
    const tall = H > W;
    const light = mode === 'light';
    const pw = Math.round(W * (tall ? 0.93 : light ? 0.6 : 0.78));
    // 直式框高跟著寬度封頂，細長手機才不會讓半身像擠掉文字
    const ph = Math.round(tall ? Math.min(H * 0.24, W * 0.43) : H * (light ? 0.28 : 0.3));
    const bottom = H * (light ? 0.3 : tall ? 0.1 : 0.05) - H / 2;
    const panel: StageBox = { x: 0, y: bottom + ph / 2, w: pw, h: ph };
    const left = -pw / 2;
    const bustH = Math.round(ph * (tall ? 1.12 : 1.8));
    const bustW = Math.round(bustH * BUST_ASPECT);
    const bust: StageBox = { x: left + bustW * 0.46, y: bottom + bustH / 2, w: bustW, h: bustH };
    const pad = Math.round(ph * 0.07);
    const textLeft = bust.x + bustW / 2 + pad * 0.5;
    const textRight = pw / 2 - pad;
    // 小頭像排在框上方、半身像右側，不和半身像重疊
    const guests: StageBox[] = [];
    if (!light && slotCount > 1) {
        const areaW = textRight - textLeft;
        const size = Math.round(Math.min(H * 0.11, (areaW / slotCount) * 0.86));
        for (let i = 0; i < slotCount; i += 1) {
            guests.push({ x: textLeft + (areaW * (i + 0.5)) / slotCount, y: bottom + ph + size * 0.85, w: size, h: size });
        }
    }
    return {
        panel, bust, textLeft, textLeftPlain: left + pad * 1.5, textRight, pad,
        font: Math.round(Math.min(H * 0.03, W * 0.036)), textLines: tall ? 4 : 3, guests,
    };
}

export interface CropRect { x: number; y: number; width: number; height: number }

/**
 * 立繪裁上半身：回傳貼圖上的矩形。匯入時透明邊可能已被裁掉，所以先還原到原圖座標再取交集。
 * rect＝目前使用的貼圖矩形；original＝原圖尺寸；offset＝裁邊後的中心偏移（y 向上，Cocos SpriteFrame 慣例）。
 */
export function portraitUpperRect(rect: CropRect, original: { width: number; height: number }, offset: { x: number; y: number }): CropRect {
    const ow = original.width > 0 ? original.width : rect.width;
    const oh = original.height > 0 ? original.height : rect.height;
    const trimX = (ow - rect.width) / 2 + offset.x;
    const trimY = (oh - rect.height) / 2 - offset.y;
    const x0 = Math.max(trimX, (ow * (1 - PORTRAIT_CROP.width)) / 2);
    const x1 = Math.min(trimX + rect.width, (ow * (1 + PORTRAIT_CROP.width)) / 2);
    const y1 = Math.min(trimY + rect.height, oh * PORTRAIT_CROP.top);
    if (x1 - x0 < 1 || y1 - trimY < 1) return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    return { x: rect.x + x0 - trimX, y: rect.y, width: x1 - x0, height: y1 - trimY };
}

/** 等比縮進 box、底部對齊；回傳中心點與尺寸 */
export function fitBottom(box: StageBox, srcW: number, srcH: number): StageBox {
    const scale = Math.min(box.w / Math.max(1, srcW), box.h / Math.max(1, srcH));
    const h = srcH * scale;
    return { x: box.x, y: box.y - box.h / 2 + h / 2, w: srcW * scale, h };
}
