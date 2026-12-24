// @spec-source → 出城逛逛 UX「直式-2-城市地圖」名牌字級與排版
/**
 * LifeCityMapPlates — 直式城市地圖上七區名牌的字級與位置（純邏輯，不依賴 cc，可直接在 tests 跑）
 *
 * 直式時名牌字不再靠縮字（SHRINK）變小，而是固定字級（手機寬 412 時約 16px，不低於 14px），
 * 名牌寬度依字寬估算，靠邊的區名牌往內收。座標：box.x0／box.y0 為地圖左下角（與 LifeCityMapPanel 的 content 座標相同）。
 */
import { textWidthEm } from './BuildingSignModel';

export interface MapBox { x0: number; y0: number; w: number; h: number }
export interface ZoneArea { id: string; x: number; y: number; w: number; h: number }
export interface PlateSpec { key: string; text: string; cx: number; cy: number; w: number; h: number; fontPx: number }

/** 名牌字級：以短邊 412 為基準（約 16px），下限 14px */
export function portraitPlateFontPx(viewW: number, viewH: number): number {
    return Math.max(14, Math.round(Math.min(viewW, viewH) * 16 / 412));
}

/** 名牌左右留白（px） */
export const PLATE_PAD_PX = 8;

/** 名牌尺寸：寬＝字寬（半形半寬）＋左右留白，高＝字級的兩倍 */
export function plateSize(text: string, fontPx: number): { w: number; h: number } {
    return { w: Math.ceil(textWidthEm(text) * fontPx) + PLATE_PAD_PX * 2, h: Math.round(fontPx * 2) };
}

/** 名牌中心 x：夾在地圖內（左右各留 8px） */
export function clampPlateX(cx: number, plateW: number, box: MapBox): number {
    const half = plateW / 2;
    return Math.min(box.x0 + box.w - half - 8, Math.max(box.x0 + half + 8, cx));
}

/**
 * 直式七區名牌＋「你在這裡」：名牌貼在區底緣（同舊版 0.7 倍高的位置），市井區的「你在這裡」貼區頂緣。
 * labelOf(id) 給每區的名牌字（區名＋處數）；hereText 為「你在這裡」。
 * minBottomY：畫面底部（全城提示條、找人鈕）的上緣，名牌一律放在它上面。
 */
export function portraitZonePlates(areas: readonly ZoneArea[], box: MapBox, labelOf: (id: string) => string,
    hereText: string, fontPx: number, minBottomY = 0): PlateSpec[] {
    const out: PlateSpec[] = [];
    for (const z of areas) {
        const text = labelOf(z.id);
        const s = plateSize(text, fontPx);
        const cx = box.x0 + (z.x + z.w / 2) * box.w;
        const zy = box.y0 + z.y * box.h;
        const zh = z.h * box.h;
        out.push({ key: `Plate_${z.id}`, text, cx: clampPlateX(cx, s.w, box), cy: Math.max(zy + s.h * 0.7, minBottomY + s.h / 2), w: s.w, h: s.h, fontPx });
        if (z.id === 'mkt') {
            const hs = plateSize(hereText, fontPx);
            out.push({ key: 'Here', text: hereText, cx: clampPlateX(cx, hs.w, box), cy: zy + zh - s.h * 0.25, w: hs.w, h: s.h, fontPx });
        }
    }
    return out;
}

/** 兩個矩形是否重疊（邊貼邊不算） */
export function platesOverlap(a: PlateSpec, b: PlateSpec): boolean {
    return Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 && Math.abs(a.cy - b.cy) < (a.h + b.h) / 2;
}

export interface PinArea { x: number; y: number; w: number; h: number; d: number }

/**
 * 一區內放人頭的範圍：夾在名牌與「你在這裡」之間，人頭不蓋字。
 * 頭含下方小尖角，上緣 0.5d、下緣 0.7d。中間太矮時先略縮人頭；仍放不下就排到名牌左邊。
 * zone 為整區矩形（左下角）；name／here 為名牌中心與寬高。
 */
export function pinArea(zone: { x: number; y: number; w: number; h: number },
    name: { cx: number; cy: number; w: number; h: number }, here: { cy: number; h: number } | null, d: number): PinArea {
    const lo = name.cy + name.h / 2;
    const hi = here ? here.cy - here.h / 2 : zone.y + zone.h;
    const free = hi - lo;
    if (free >= d * 0.85) {
        const size = Math.min(d, free / 1.2);
        return { x: zone.x, y: lo + size * 0.1, w: zone.w, h: free, d: size };
    }
    return { x: zone.x, y: name.cy - d * 0.525, w: Math.max(0, name.cx - name.w / 2 - zone.x), h: d * 1.25, d };
}
