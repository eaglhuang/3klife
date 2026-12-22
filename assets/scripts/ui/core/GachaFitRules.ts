// @spec-source → PROG-2-12389 轉蛋畫面 2000×1076 右側溢出修正
/**
 * GachaFitRules — 轉蛋畫面「不超出畫面」的純算式（不依賴 cc，可單測）。
 *
 * 1. 右側欄（保底「還差 N 抽」、機率格、「詳情」鈕）每次切池重新載入，落點若超出可視寬度右緣，
 *    要整欄往左推回來；推不夠（欄比可視區還寬）就同比縮小。
 * 2. 保底條的字（「28 / 80」）原本掛在填色節點上，進度低時填色比字窄，字會超出框；
 *    改成：填色放得下就貼在填色內，放不下改貼在軌道內、不超出軌道。
 */

export interface FitSpan {
    left: number;
    right: number;
}

export interface FitResult {
    /** 水平位移（負值＝往左推） */
    dx: number;
    /** 縮放倍率（1＝不縮） */
    scale: number;
}

/**
 * 內容範圍 content 要放進 [boundsLeft, boundsRight - margin]：超出右緣往左推，推到左緣也塞不下就縮小。
 * 沒超出回 dx=0、scale=1。
 */
export function fitSpanInside(content: FitSpan, boundsLeft: number, boundsRight: number, margin = 0): FitResult {
    const limitRight = boundsRight - margin;
    const limitLeft = boundsLeft + margin;
    const width = content.right - content.left;
    const room = limitRight - limitLeft;
    if (width <= 0 || room <= 0) return { dx: 0, scale: 1 };
    if (content.right <= limitRight + 0.01 && content.left >= limitLeft - 0.01) return { dx: 0, scale: 1 };
    if (width > room) {
        // 縮小後左緣固定在 limitLeft（以內容左緣為縮放原點，所以位移＝新左緣 − 舊左緣）
        return { dx: limitLeft - content.left, scale: room / width };
    }
    const dx = content.right > limitRight ? limitRight - content.right : limitLeft - content.left;
    return { dx, scale: 1 };
}

/**
 * 保底條文字落點（相對軌道左緣的左邊 x）：填色放得下字（含左右各 pad）就貼在填色右端內側，
 * 放不下就接在填色右邊；一律夾在軌道內，不超出框。
 */
export function pityLabelLeft(trackWidth: number, fillWidth: number, labelWidth: number, pad = 8): number {
    const maxLeft = Math.max(0, trackWidth - labelWidth - pad);
    const fits = fillWidth >= labelWidth + pad * 2;
    const raw = fits ? fillWidth - labelWidth - pad : fillWidth + pad;
    return Math.min(maxLeft, Math.max(pad, raw));
}

/** 子節點在容器內垂直置中時的上邊距；容器比子節點矮時貼齊上緣 */
export function centeredTop(containerH: number, childH: number): number {
    return Math.max(0, (containerH - childH) / 2);
}
