/**
 * LifeCookingPanelLayout — 做菜面板卡片尺寸（純函式，不依賴 cc）
 *
 * 沒有找人鈕：卡片照舊（寬 min(0.9w, 720)、高 min(0.9h, 1000)）。
 * 有找人鈕：卡片不能蓋到右下角的找人鈕，兩種留法取卡片面積較大的：
 *  A 留底（直式）：卡片高度縮到找人鈕上緣之上；
 *  B 留右（橫式）：卡片寬度縮到找人鈕左緣之左。
 * 座標同 Cocos 畫面（原點在中心，x、y 為左下角）。
 */
import { layoutFindButton, unitOf } from './LifeFindButtonLayout';

export interface CookingCardSize {
    w: number;
    h: number;
}

export function cookingCardSize(w: number, h: number, withFind: boolean): CookingCardSize {
    const base: CookingCardSize = { w: Math.min(w * 0.9, 720), h: Math.min(h * 0.9, 1000) };
    if (!withFind) return base;
    const fb = layoutFindButton(w, h, []);
    const gap = 8 * unitOf(w, h);
    const a: CookingCardSize = { w: base.w, h: Math.min(base.h, -2 * (fb.y + fb.h + gap)) };
    const b: CookingCardSize = { w: Math.min(base.w, 2 * (fb.x - gap)), h: base.h };
    return a.w * a.h >= b.w * b.h ? a : b;
}
