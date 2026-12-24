/**
 * LifeFindPageLayout — 「找人」整頁的版面數字（純函式，不依賴 cc，tests 直接跑）。
 *
 * 座標同 Cocos 畫面：原點在畫布中心，Rect 的 x、y 是左下角。
 * 直式（h > w）：左右兩欄改成下方一排人頭；卡片貼在地圖區下緣；地圖只畫在卡片上方，不被卡片蓋住。
 * 按鈕字級一律走 LifeButtonFont 的規則（字高 ≥ 按鈕高三成）。
 */

export interface FindRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** 大街頂列以下的區域：直式是底部一條人頭列（高 20%），橫式是右側一欄（寬 16%） */
export function findSideRect(w: number, h: number, top: number): FindRect {
    if (h > w) return { x: -w / 2, y: -h / 2, w, h: h * 0.2 };
    return { x: w / 2 - w * 0.16, y: -h / 2, w: w * 0.16, h: top + h / 2 };
}

/** 側欄以外、頂列以下的範圍（地圖與卡片都在這裡） */
export function findViewRect(w: number, h: number, top: number, side: FindRect): FindRect {
    if (h > w) return { x: -w / 2, y: side.y + side.h, w, h: top - side.y - side.h };
    return { x: -w / 2, y: -h / 2, w: w - side.w, h: top + h / 2 };
}

/** 底部說明卡：直式寬 94%、高 10%；橫式寬 74%、高 16%；貼在範圍底部、留一格 gap */
export function findCardRect(view: FindRect, w: number, h: number, gap: number): FindRect {
    const portrait = h > w;
    const cw = view.w * (portrait ? 0.94 : 0.74);
    const ch = portrait ? h * 0.1 : h * 0.16;
    return { x: view.x + (view.w - cw) / 2, y: view.y + gap, w: cw, h: ch };
}

/** 地圖可用範圍：直式扣掉卡片那一條，卡片下緣以上才畫地圖；橫式不扣（同舊版） */
export function findMapRect(view: FindRect, card: FindRect, gap: number, portrait: boolean): FindRect {
    if (!portrait) return view;
    const bottom = card.y + card.h + gap;
    return { x: view.x, y: bottom, w: view.w, h: view.y + view.h - bottom };
}

/** 卡片內的一顆按鈕（去茶館打聽／過去找人）：貼卡片右緣，寬 30%、高 76%，略偏上 */
export function findCardButtonRect(card: FindRect, gap: number): FindRect {
    const bw = card.w * 0.3;
    return { x: card.x + card.w - bw - gap, y: card.y + card.h * 0.12, w: bw, h: card.h * 0.76 };
}

/** 側欄「看全部的人」鈕高：直式為側欄高 30%，橫式為畫面高 11% */
export function findSideButtonH(w: number, h: number, side: FindRect): number {
    return h > w ? side.h * 0.3 : h * 0.11;
}
