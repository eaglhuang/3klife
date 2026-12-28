/**
 * 橫拿戰場：單位頭上的狀態字（一次性飄字）若往上飄會蓋到右上角「敵城血條」，就整條往下挪。
 *
 * 只取血條本身（BattlePhoneHud._drawTopBlocks：foeBar = { x: 8, y: 6, w: foe.w - 70, h: 22 }）。
 * 直拿、平板、不在戰場回 0，座標與改前相同（PROG-2-12796）。
 * 座標換算與 ui/core/BattlePhoneFrame.phoneRectToCanvas 相同（畫布中心為原點、y 向上）；
 * 這裡不 import cc，好讓純函式測試可以直接跑。
 */
import { FLOAT_AVOID_MARGIN } from '../../core/systems/FloatTextStyle';

interface PhoneRectLike { x: number; y: number; w: number; h: number }

/** BattlePhoneFrame 的結構子集（只取算血條矩形要用的欄位） */
export interface LandscapeFloatFrameLike {
    layout: { orientation: string; topBlocks?: { foe: PhoneRectLike } };
    unitsPerPx: number;
    width: number;
    height: number;
}

/** 敵城血條在畫布座標的矩形（中心為原點、y 向上）；非橫式或沒有區塊回 null。純函式。 */
export function landscapeFoeBarRect(frame: LandscapeFloatFrameLike | null | undefined): { x: number; y: number; halfW: number; halfH: number } | null {
    if (!frame || frame.layout.orientation !== 'landscape') return null;
    const foe = frame.layout.topBlocks?.foe;
    if (!foe) return null;
    // 與 BattlePhoneHud._drawTopBlocks 的 foeBar 相同：x:8, y:6, w: foe.w-70, h:22
    const r = { x: foe.x + 8, y: foe.y + 6, w: foe.w - 70, h: 22 };
    const u = frame.unitsPerPx;
    return {
        x: (r.x + r.w / 2) * u - frame.width / 2,
        y: frame.height / 2 - (r.y + r.h / 2) * u,
        halfW: (r.w * u) / 2,
        halfH: (r.h * u) / 2,
    };
}

/**
 * 狀態字路徑（起點 startY、往上飄 rise、上下各半高 halfH）若會蓋到敵城血條，回傳要往下挪的 y 位移（負值＝向下）。
 * 不重疊或非橫式回 0。所有長度都是已乘過 k 的 UI 單位。純函式。
 */
export function landscapeFoeBarDropDy(
    frame: LandscapeFloatFrameLike | null | undefined,
    startX: number, startY: number, halfW: number, halfH: number, rise: number,
    margin = FLOAT_AVOID_MARGIN,
): number {
    const bar = landscapeFoeBarRect(frame);
    if (!bar) return 0;
    const left = startX - halfW;
    const right = startX + halfW;
    // 橫向沒碰到血條：不用動
    if (right <= bar.x - bar.halfW - margin || left >= bar.x + bar.halfW + margin) return 0;
    const bottom = startY - halfH;
    const top = startY + rise + halfH;
    // 縱向沒碰到血條：不用動
    if (top <= bar.y - bar.halfH - margin || bottom >= bar.y + bar.halfH + margin) return 0;
    // 整條路徑落到血條下緣之下：起點往下挪，使路徑頂端 = 血條下緣 − margin
    return (bar.y - bar.halfH - margin) - top;
}
