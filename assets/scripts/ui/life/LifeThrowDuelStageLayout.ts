/**
 * LifeThrowDuelStageLayout — 丟擲單挑舞台的尺寸與位置（純函式，不依賴 cc，不含中文）
 *
 * 座標同 Cocos 畫面：原點在畫布中心，Rect 的 x、y 是左下角。
 * 舞台節點：contentSize＝(w, h)，錨點 (0.5, anchorY)，位置 (x, y)；
 * 本地座標 (0,0) 為站立線（兩顆 Q 頭中心），與 DuelStageView 的本地座標一致。
 * 單位 u＝畫布短邊／390（同 LifeFindButtonLayout）。舞台高度與頭大小依畫布取最小，
 * 不蓋住固定按鈕（obstacles），也不進頂列保留區；放不下時 fits＝false，由呼叫端不演出、只給結果提示。
 * 內部估計（與 DuelStageView 的寫法對齊，改那邊時要同步）：
 *  - 頭中心 ±standoffH·H/2；被擊退再外推 knockbackH·H；頭半寬 H/2。
 *  - 血條中心 y＝1.35H，寬 1.2H；跳字基準 1.1H，上升 floatRiseH·H（DuelPlayback）。
 */
import type { Rect } from './LifeFindButtonLayout';
import { rectsOverlap, unitOf } from './LifeFindButtonLayout';

/** 舞台基準頭高（u），與原本 startThrowDuelStage 的 headH 80 相同 */
export const THROW_DUEL_STAGE_BASE_H = 80;
/** 頭高下限（u）：低於此不演出 */
export const THROW_DUEL_STAGE_MIN_H = 36;
/** 畫布邊距（u） */
const MARGIN_U = 12;
/** 離固定按鈕的間距（u） */
const GAP_U = 8;
/** 頂列保留（u），給頂部 HUD 與結果提示 */
const TOP_RESERVE_U = 56;
/** 頭下緣估計（倍 H，加 8u 留白） */
const HEAD_LOW_H = 0.6;
/** 跳字標籤高半（u）與寬半（u） */
const LABEL_HALF_H_U = 24;
const LABEL_HALF_W_U = 30;
/** 跳字基準高（倍 H）與血條高度中心（倍 H） */
const FLOAT_BASE_H = 1.1;
const BAR_Y_H = 1.35;
const BAR_W_H = 1.2;

export interface ThrowDuelStageRatios {
    /** 站位距離（倍 H，整體距離）：頭中心 ±standoffH·H/2 */
    standoffH: number;
    /** 擊退外推（倍 H） */
    knockbackH: number;
    /** 跳字上升（倍 H） */
    floatRiseH: number;
}

export interface ThrowDuelStageLayout {
    fits: boolean;
    /** 頭高（畫布單位，與 DuelStageView 的 headH 相同） */
    headH: number;
    /** 舞台節點 contentSize */
    w: number;
    h: number;
    /** 舞台節點位置（畫布中心為原點）與錨點 Y（0～1，自下） */
    x: number;
    y: number;
    anchorY: number;
    /** 兩顆頭中心的 x（本地，±） */
    headX: number;
    /** 血條中心 y（本地）與寬 */
    barY: number;
    barW: number;
    /** 跳字標籤半寬、半高（估計） */
    labelHalfW: number;
    labelHalfH: number;
    /** 跳字可達的最高 y（本地） */
    floatTopY: number;
}

export function throwDuelStageLayout(
    w: number,
    h: number,
    obstacles: readonly Rect[],
    ratios: ThrowDuelStageRatios,
): ThrowDuelStageLayout {
    const u = unitOf(w, h);
    const halfSpan = ratios.standoffH / 2;
    const headReach = halfSpan + ratios.knockbackH + 0.5; // 擊退後頭的外緣（倍 H）
    const lowExtH = HEAD_LOW_H;
    const highExtH = FLOAT_BASE_H + ratios.floatRiseH; // 跳字頂（倍 H）
    const extraU = 8 + LABEL_HALF_H_U * 2; // 下方留白＋跳字標籤高（u）
    const margin = MARGIN_U * u;

    // 可用垂直帶：下緣＝固定按鈕頂＋間距；上緣＝畫布頂扣頂列保留
    let bottomY = -h / 2 + margin;
    for (const o of obstacles) {
        // 從下半畫面起算的固定鈕（含跨越中線的）都要讓出；只看頂端在上半的不影響舞台下緣
        if (o.y < 0) bottomY = Math.max(bottomY, o.y + o.h + GAP_U * u);
    }
    const topY = h / 2 - TOP_RESERVE_U * u;
    const availH = topY - bottomY;

    // 頭高取三者最小：寬度、垂直、基準
    const hByW = (w - 2 * margin) / 2 / headReach;
    const hByH = (availH - extraU * u) / (lowExtH + highExtH);
    const H = Math.min(THROW_DUEL_STAGE_BASE_H * u, hByW, hByH);
    const fits = H >= THROW_DUEL_STAGE_MIN_H * u && availH > 0 && hByW > 0;

    const halfW = headReach * H;
    const lowExt = lowExtH * H + 8 * u;
    const highExt = highExtH * H + LABEL_HALF_H_U * u;
    const ch = lowExt + highExt;
    // 垂直置中於可用帶（不低於下緣）
    const bottom = Math.max(bottomY, bottomY + (availH - ch) / 2);
    return {
        fits,
        headH: H,
        w: 2 * halfW,
        h: ch,
        x: 0,
        y: bottom + lowExt,
        anchorY: lowExt / ch,
        headX: halfSpan * H,
        barY: BAR_Y_H * H,
        barW: BAR_W_H * H,
        labelHalfW: LABEL_HALF_W_U * u,
        labelHalfH: LABEL_HALF_H_U * u,
        floatTopY: FLOAT_BASE_H * H + ratios.floatRiseH * H,
    };
}

/** 舞台在畫布上的外框（左下角座標） */
export function throwDuelStageRect(l: ThrowDuelStageLayout): Rect {
    const bottom = l.y - l.anchorY * l.h;
    return { x: l.x - l.w / 2, y: bottom, w: l.w, h: l.h };
}

/** 舞台外框是否碰到任一固定按鈕 */
export function throwDuelStageHitsAny(l: ThrowDuelStageLayout, obstacles: readonly Rect[]): boolean {
    const r = throwDuelStageRect(l);
    return obstacles.some((o) => rectsOverlap(r, o));
}
