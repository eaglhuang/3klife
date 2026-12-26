// @spec-source → 一週劇情資料格式（1226-f）§2 畫面；spec-1228a
/**
 * LifeWeekLayout — 一週劇情整頁（純 TS，不 import cc）。
 * 上：標題、第幾天、返回；中：場景底圖＋人物頭像（依資料的 x 百分比站位）＋道具；下：旁白與兩顆選項鈕或「下一天」。
 * 第一版只畫位置與頭像；資料裡的姿勢、心情、特效沒有現成元件，暫不畫。
 */
import { uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

/** shared＝走共用讀取器（少年圖） */
export interface LifeWeekStageActor { readonly headId: string; readonly x: number; readonly shared?: boolean }
export interface LifeWeekStageProp { readonly path: string; readonly x: number; readonly h: number; readonly rot: number; readonly lift: number; readonly faded: boolean }

export interface LifeWeekPageView {
    readonly bg: string;
    readonly title: string;
    /** 第幾天（或「結局」） */
    readonly dayLabel: string;
    /** 上一次做的選擇；沒有就不畫 */
    readonly previous: string;
    readonly actors: readonly LifeWeekStageActor[];
    readonly props: readonly LifeWeekStageProp[];
    readonly caption: string;
    /** 武將開口（含名字）；畫在旁白上面 */
    readonly lines: readonly string[];
    /** 下方的鈕（選項最多兩顆；沒有選項時一顆「下一天」／「看完了」） */
    readonly buttons: ReadonlyArray<{ readonly action: string; readonly label: string }>;
    readonly leave: string;
}

export const LIFE_WEEK_LEAVE = 'leave';

/** 道具高度是舞台高的百分比；圖示框取正方形 */
const clampPct = (v: number): number => Math.max(0, Math.min(100, v));

export function lifeWeekScreen(width: number, height: number, view: LifeWeekPageView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const pad = p ? 12 : 24;
    const headH = p ? 60 : 110;
    const backW = p ? 72 : 170;
    const backH = p ? 48 : 106;
    const btnH = p ? 56 : 120;
    const capSize = p ? 16 : 32;
    const texts = view.caption ? [...view.lines, view.caption] : [...view.lines];
    const fitted = texts.map((t) => uxFitText(t, w - pad * 2, p ? 72 : 110, capSize, p ? 13 : 29));
    const textH = fitted.reduce((sum, t) => sum + t.height + pad / 2, 0);
    const panelH = pad * 2 + btnH + textH;
    const panel: UxRect = { x, y: y + h - panelH, w, h: panelH };
    const stage: UxRect = { x, y: y + headH, w, h: panel.y - y - headH };
    const size = Math.min(p ? 96 : 220, stage.h * 0.42);
    const ground = stage.y + stage.h * 0.88;

    const items: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'image', path: view.bg, bright: 0.85, x: 0, y: 0, w: f.w, h: f.h },
        { k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + headH },
        { k: 'text', text: view.title, size: p ? 20 : 40, bold: true, color: 'hi', x: x + pad, y: y + 6, w: w - backW - pad * 3, h: headH / 2 },
        { k: 'text', text: view.dayLabel, size: p ? 14 : 30, color: 'cream', x: x + pad, y: y + 6 + headH / 2, w: w - backW - pad * 3, h: headH / 2 - 8 },
        { k: 'button', name: 'BtnLifeWeekLeave', action: LIFE_WEEK_LEAVE, style: 'dark', label: view.leave, size: p ? 16 : 30, x: x + w - pad - backW, y: y + (headH - backH) / 2, w: backW, h: backH },
    ];
    if (view.previous) {
        const th = p ? 24 : 48;
        items.push({ k: 'box', style: 'tag', x: x + pad, y: stage.y + 8, w: w * (p ? 0.62 : 0.34), h: th });
        items.push({ k: 'text', text: view.previous, size: p ? 14 : 30, color: 'hi', align: 'center', valign: 'middle', x: x + pad + 4, y: stage.y + 8, w: w * (p ? 0.62 : 0.34) - 8, h: th });
    }
    // 人物以中心點對齊資料的百分比，靠邊時收進舞台內
    for (const a of view.actors) {
        const left = Math.max(stage.x, Math.min(stage.x + stage.w - size, stage.x + stage.w * clampPct(a.x) / 100 - size / 2));
        items.push({ k: 'head', id: a.headId, square: true, shared: a.shared, x: left, y: ground - size, w: size, h: size });
    }
    for (const prop of view.props) {
        const side = stage.h * clampPct(prop.h) / 100;
        const left = Math.max(stage.x, Math.min(stage.x + stage.w - side, stage.x + stage.w * clampPct(prop.x) / 100 - side / 2));
        items.push({
            k: 'image', path: prop.path, bright: 1, fit: 'contain', angle: -prop.rot, alpha: prop.faded ? 0.45 : 1,
            x: left, y: ground - side - stage.h * prop.lift / 100, w: side, h: side,
        });
    }
    items.push({ k: 'box', style: 'panel', x: panel.x, y: panel.y, w: panel.w, h: panel.h });
    let textY = panel.y + pad;
    texts.forEach((t, i) => {
        items.push({ k: 'text', text: t, size: fitted[i].size, color: 'cream', wrap: true, x: x + pad, y: textY, w: w - pad * 2, h: fitted[i].height });
        textY += fitted[i].height + pad / 2;
    });
    const n = view.buttons.length;
    const bw = (w - pad * (n + 1)) / Math.max(1, n);
    view.buttons.forEach((b, i) => {
        items.push({ k: 'button', name: `BtnLifeWeek${i}`, action: b.action, style: 'gold', label: b.label, wrap: true, size: p ? 16 : 32, x: x + pad + i * (bw + pad), y: panel.y + panel.h - pad - btnH, w: bw, h: btnH });
    });
    return { frame: f, items };
}
