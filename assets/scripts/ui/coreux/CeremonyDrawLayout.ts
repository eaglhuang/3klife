// @spec-source → 典禮抽籤頁新版型（PROG-2-12462），設計圖 ux-v4 ux_ceremony_draw_*_v4
/**
 * CeremonyDrawLayout — 抽籤頁排版（純 TS）。
 * idle：籤筒放大當主角，只有籤筒與「抽一支」。pop：籤條從筒裡升起。lot：翻成大籤，籤卡內容依高度放大並均分，不留大片空白。
 * 籤筒、籤條是方框拼的（正式圖到了再換）。
 */
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import type { CeremonyDrawView } from './CeremonyDrawModel';
import type { CeremonyDrawT } from './CeremonyDrawText';

export const CEREMONY_DRAW_BG = 'life/scenes/gov_dais';
/** Codex 的正式圖位置（lot_tube／lot_stick／lot_paper）；宿主查到資源在才把 view.art 對應旗標設 true，沒圖用色塊 */
export const CEREMONY_DRAW_ART = { tube: 'life/lot/lot_tube', stick: 'life/lot/lot_stick', paper: 'life/lot/lot_paper' } as const;
/** 正式圖：裁在框內但不加外框線（noEdge） */
const art = (path: string, r: UxRect): UxItem => ({ k: 'image', path, bright: 1, framed: true, noEdge: true, ...r });
/** 正式圖尺寸（像素）：籤筒含插著的籤 768x1024、竹籤 128x768、籤紙 1024x640；籤筒紅紙條在籤筒圖的這個位置（比例），「求籤」疊在上面 */
export const CEREMONY_DRAW_ART_SIZE = { tube: { w: 768, h: 1024 }, stick: { w: 128, h: 768 }, paper: { w: 1024, h: 640 } } as const;
const TUBE_TAG = { x: 0.41, y: 0.44, w: 0.17, h: 0.35 };
/** 籤紙上紅框內可寫字的範圍（比例） */
const PAPER_INNER = { x: 0.12, y: 0.2, w: 0.76, h: 0.54 };
const tubeRatio = (view: CeremonyDrawView): number => (view.art.tube ? CEREMONY_DRAW_ART_SIZE.tube.w / CEREMONY_DRAW_ART_SIZE.tube.h : 0.5);
type Screen = { frame: UxFrame; items: UxItem[] };
const isCjk = (text: string): boolean => /[぀-鿿]/.test(text);

/** 籤筒：r 的寬高約 1:2，下 58% 是筒身，上面插籤；popped 時中間一支升到最高 */
function drawTube(f: UxFrame, out: UxItem[], r: UxRect, view: CeremonyDrawView, popped: boolean): void {
    const label = view.tubeLabel;
    if (view.art.tube) {
        // 正式圖：整支籤筒（含插著的籤）一張；pop 時縮小靠底，竹籤圖放在後面從筒口升起
        const min = f.portrait ? UX_MIN.portrait.font : UX_MIN.landscape.font;
        const ratio = tubeRatio(view);
        const scale = popped && view.art.stick && view.stage === 'pop' ? 0.78 : 1;
        const th = Math.min(r.h, r.w / ratio) * scale;
        const tw = th * ratio;
        const tr = { x: r.x + (r.w - tw) / 2, y: r.y + r.h - th, w: tw, h: th };
        if (scale < 1) {
            const sh = r.h * 0.8;
            out.push(art(CEREMONY_DRAW_ART.stick, { x: r.x + r.w / 2 - sh / 12 + tw * 0.12, y: r.y, w: sh / 6, h: sh }));
        }
        out.push(art(CEREMONY_DRAW_ART.tube, tr));
        const tag = { x: tr.x + tr.w * TUBE_TAG.x, y: tr.y + tr.h * TUBE_TAG.y, w: tr.w * TUBE_TAG.w, h: tr.h * TUBE_TAG.h };
        const text = isCjk(label) ? [...label].join('\n') : label;
        const fit = uxFitText(text, tag.w, tag.h, Math.max(min, Math.round(tag.w * 0.7)), min);
        out.push({ k: 'text', text, size: fit.size, bold: true, color: 'cream', align: 'center', valign: 'middle', wrap: true, ...tag });
        return;
    }
    const stickW = r.w * 0.13;
    const tubeY = r.y + r.h * 0.42;
    const tubeH = r.y + r.h - tubeY;
    [0.22, 0.08, popped ? 0 : 0.04, 0.05, 0.16].forEach((drop, i) => {
        const sx = r.x + r.w * (0.12 + i * 0.158);
        const sy = r.y + r.h * drop;
        if (view.art.stick) { out.push(art(CEREMONY_DRAW_ART.stick, { x: sx, y: sy, w: stickW, h: tubeY - sy + r.h * 0.1 })); return; }
        out.push({ k: 'box', style: 'stickHead', x: sx, y: sy, w: stickW, h: r.h * 0.2 });
        out.push({ k: 'box', style: 'stick', x: sx, y: sy + r.h * 0.1, w: stickW, h: tubeY - sy });
    });
    if (view.art.tube) { out.push(art(CEREMONY_DRAW_ART.tube, { x: r.x, y: tubeY, w: r.w, h: tubeH })); return; }
    out.push({ k: 'box', style: 'tube', x: r.x, y: tubeY, w: r.w, h: tubeH });
    for (const at of [0.06, 0.86]) out.push({ k: 'box', style: 'tubeBand', x: r.x, y: tubeY + tubeH * at, w: r.w, h: tubeH * 0.08 });
    const tag = { x: r.x + r.w * 0.31, y: tubeY + tubeH * 0.22, w: r.w * 0.38, h: tubeH * 0.56 };
    const text = isCjk(label) ? [...label].join('\n') : label;
    const min = f.portrait ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const fit = uxFitText(text, tag.w, tag.h, Math.max(min, Math.round(tag.w * 0.56)), min);
    out.push({ k: 'box', style: 'tag', ...tag });
    out.push({ k: 'text', text, size: fit.size, bold: true, color: 'cream', align: 'center', wrap: true, ...tag });
}

/** 籤卡：等第、兩句籤文、阿米一句話；字級由大往小試到放得進，卡高貼內容再留一成餘裕，空隙均分 */
function drawCard(f: UxFrame, out: UxItem[], view: CeremonyDrawView, r: UxRect): void {
    const lot = view.lot!;
    if (view.art.paper) {
        // 正式籤紙固定 1.6:1：整張置中，字只寫在紅框內
        const ratio = CEREMONY_DRAW_ART_SIZE.paper.w / CEREMONY_DRAW_ART_SIZE.paper.h;
        const pw = Math.min(r.w, r.h * ratio);
        const sheet = { x: r.x + (r.w - pw) / 2, y: r.y + (r.h - pw / ratio) / 2, w: pw, h: pw / ratio };
        out.push(art(CEREMONY_DRAW_ART.paper, sheet));
        r = { x: sheet.x + sheet.w * PAPER_INNER.x, y: sheet.y + sheet.h * PAPER_INNER.y, w: sheet.w * PAPER_INNER.w, h: sheet.h * PAPER_INNER.h };
    }
    const p = f.portrait;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const pad = view.art.paper ? 4 : p ? 18 : 44;
    const w = r.w - pad * 2;
    const base = p ? { grade: 30, poem: 36, say: 17 } : { grade: 66, poem: 78, say: 36 };
    for (let k = 1; ; k -= 0.04) {
        const gs = Math.max(min, Math.round(base.grade * k));
        const ps = Math.max(min, Math.round(base.poem * k));
        const ss = Math.max(min, Math.round(base.say * k));
        const gh = Math.ceil(gs * 1.3);
        const poems = lot.poem.map((l) => uxFitText(l, w, ps * 3, ps, min));
        const sayName = lot.say ? Math.ceil(ss * 1.4) : 0;
        const sayFit = lot.say ? uxFitText(lot.say, w, r.h, ss, min) : { size: ss, height: 0, fits: true };
        const blocks = [gh, ...poems.map((q) => q.height), ...(lot.say ? [sayName + sayFit.height] : [])];
        const sum = blocks.reduce((a, b) => a + b, 0);
        const need = sum + pad * 2;
        if (need > r.h && k > 0.35) continue;
        const cardH = view.art.paper ? r.h : Math.min(r.h, Math.round(need * 1.12));
        const cy = r.y + (r.h - cardH) / 2;
        const gap = Math.max(0, (cardH - pad * 2 - sum) / (blocks.length - 1 || 1));
        if (!view.art.paper) out.push({ k: 'box', style: 'paper', x: r.x, y: cy, w: r.w, h: cardH });
        let y = cy + pad;
        out.push({ k: 'text', text: lot.grade, size: Math.min(gs, Math.floor(w / Math.max(1, uxTextWidth(lot.grade, 1)))), bold: true, color: 'red', align: 'center', x: r.x + pad, y, w, h: gh });
        y += gh + gap;
        lot.poem.forEach((line, i) => {
            out.push({ k: 'text', text: line, size: poems[i].size, bold: true, color: 'ink', align: 'center', wrap: true, valign: 'top', x: r.x + pad, y, w, h: poems[i].height });
            y += poems[i].height + gap;
        });
        if (lot.say) {
            out.push({ k: 'text', text: lot.sayName, size: ss, bold: true, color: 'brown', align: 'center', x: r.x + pad, y, w, h: sayName });
            out.push({ k: 'text', text: lot.say, size: sayFit.size, color: 'ink', align: 'center', wrap: true, valign: 'top', x: r.x + pad, y: y + sayName, w, h: sayFit.height });
        }
        return;
    }
}

export function ceremonyDrawScreen(width: number, height: number, view: CeremonyDrawView, t: CeremonyDrawT, insets?: UxInsets): Screen {
    const f = uxFrame(width, height, insets);
    const out = uxBackdrop(f, CEREMONY_DRAW_BG, 0.4);
    const p = f.portrait;
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnDrawBack', title: view.title, sub: '' });
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const btnH = p ? 58 : 116;
    const btnW = p ? w - 24 : 460;
    const btnY = bottom - (p ? 12 : 24) - btnH;
    if (view.button) {
        out.push({ k: 'button', name: 'BtnDrawMain', action: view.button.action, style: 'gold', label: view.button.label, size: p ? 20 : 42, disabled: !view.button.enabled, x: x + (w - btnW) / 2, y: btnY, w: btnW, h: btnH });
    }
    const areaTop = top;
    const areaBottom = (view.button ? btnY : bottom - 12) - (p ? 12 : 24);
    const areaH = areaBottom - areaTop;
    if (view.stage !== 'lot') {
        // 籤筒當主角：放到區域最大；pop 時上方留出籤條升起的空間（籤條在筒的上緣，籤筒框已含）
        const ratio = tubeRatio(view);
        const tubeH = Math.min(areaH, (w - 48) / ratio, p ? 640 : 700);
        const tubeW = tubeH * ratio;
        drawTube(f, out, { x: x + (w - tubeW) / 2, y: areaTop + (areaH - tubeH) / 2, w: tubeW, h: tubeH }, view, view.stage === 'pop');
        return { frame: f, items: out };
    }
    if (p) {
        const tubeH = Math.min(areaH * 0.2, 130);
        const tw = tubeH * tubeRatio(view);
        drawTube(f, out, { x: x + (w - tw) / 2, y: areaTop, w: tw, h: tubeH }, view, true);
        drawCard(f, out, view, { x: x + 12, y: areaTop + tubeH + 12, w: w - 24, h: areaH - tubeH - 12 });
    } else {
        const tubeH = Math.min(areaH, 560);
        const colW = w * 0.3;
        const tw = Math.min(colW, tubeH * tubeRatio(view));
        drawTube(f, out, { x: x + (colW - tw) / 2 + 20, y: areaTop + (areaH - tubeH) / 2, w: tw, h: tubeH }, view, true);
        drawCard(f, out, view, { x: x + colW + 30, y: areaTop, w: w - colW - 70, h: areaH });
    }
    return { frame: f, items: out };
}
