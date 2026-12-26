// @spec-source → 學府橫拿共用版面（左學生立繪、右內容與鈕）
/**
 * AcademyWidePageLayout — 校內事件、季事件、期末加點三頁共用的橫拿外殼（純 TS，不依賴 cc）。
 * 邏輯高固定 375（≈手機橫拿的 css 點數），所以字級 16、鈕高 44 就是手機上的實際大小。
 * 上方一條標題卡，下面分左右兩欄；欄內放什麼由呼叫端決定。
 */
import { CARD, SKIN, flat } from './AcademyMobileSkin';
import { uxBackdrop, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';

export const ACADEMY_WIDE_H = 375;
export const ACADEMY_FONT_MIN = 16;
const PAD = 12;
const BG = 'life/scenes/edu_music';

/** 單行字：放不下就縮到下限 */
export function academyFitLine(text: string, size: number, width: number, min: number = ACADEMY_FONT_MIN): number {
    let s = size;
    while (s > min && uxTextWidth(text, s) > width) s--;
    return s;
}

export interface AcademyWideOptions {
    /** 標題卡距安全區上緣、標題卡高、標題卡與兩欄的間距、下緣留白 */
    readonly headY: number;
    readonly headH: number;
    readonly gap: number;
    readonly bottomPad: number;
    /** 左欄寬；沒給＝左右各半 */
    readonly leftW?: number;
    readonly paint?: UxPaintSpec;
}

export interface AcademyWideShell {
    readonly frame: UxFrame;
    readonly items: UxItem[];
    readonly head: UxRect;
    readonly left: UxRect;
    readonly right: UxRect;
}

/** 橫拿頁的座標系：邏輯高 375；portrait 旗標給 true，圓角框線與字級照手機單位畫 */
export function academyWideFrame(width: number, height: number, insets: UxInsets): UxFrame {
    const scale = height / ACADEMY_WIDE_H;
    const safe = { x: insets.left / scale, y: insets.top / scale, w: (width - insets.left - insets.right) / scale, h: (height - insets.top - insets.bottom) / scale };
    return { portrait: true, scale, w: width / scale, h: ACADEMY_WIDE_H, safe };
}

export function academyWideShell(width: number, height: number, insets: UxInsets, o: AcademyWideOptions): AcademyWideShell {
    const f = academyWideFrame(width, height, insets);
    const { safe } = f;
    const items: UxItem[] = uxBackdrop(f, BG, 0.85);
    items.push({ k: 'box', style: 'cover', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });
    const x = safe.x + PAD;
    const iw = safe.w - PAD * 2;
    const head = { x, y: safe.y + o.headY, w: iw, h: o.headH };
    items.push({ k: 'box', style: 'paper', paint: o.paint ?? CARD, ...head });
    const top = head.y + head.h + o.gap;
    const h = safe.y + safe.h - o.bottomPad - top;
    const leftW = o.leftW ?? (iw - o.gap) / 2;
    return {
        frame: f, items, head,
        left: { x, y: top, w: leftW, h },
        right: { x: x + leftW + o.gap, y: top, w: iw - leftW - o.gap, h },
    };
}
