/**
 * SlotSkipConfirmLayout — 「跳到下一個時段？」確認頁（純 TS）。
 * 置中小面板：標題、現在時段圖示 → 下一時段圖示、一句說明、左右兩顆大按鈕（留在這裡 ✕／跳過 ✓）。
 * 圖示與箭頭由呼叫端用 Graphics 畫在 marks 給的矩形裡（本檔只算位置）。字串由呼叫端備好（已翻譯）。
 * 字級 >= 14 CSS px、按鈕高 >= 56 CSS px（1 CSS px ＝ 短邊 / 390，換成邏輯單位為 min(f.w, f.h) / 390）。
 */
import { uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export interface SlotSkipConfirmView {
    title: string;
    fromName: string;
    toName: string;
    note: string;
    stayLabel: string;
    goLabel: string;
    /** 現在、下一個時段（1～7），給圖示用 */
    fromSlot: number;
    toSlot: number;
}

export interface SlotSkipConfirmMarks { from: UxRect; arrow: UxRect; to: UxRect; panel: UxRect }

export function slotSkipConfirmScreen(width: number, height: number, view: SlotSkipConfirmView, insets?: UxInsets): { frame: UxFrame; items: UxItem[]; marks: SlotSkipConfirmMarks } {
    const f = uxFrame(width, height, insets);
    const cu = Math.min(f.w, f.h) / 390;
    const { x, y, w, h } = f.safe;
    const pw = Math.min(w - 24 * cu, f.portrait ? 360 * cu : 520 * cu);
    const pad = 16 * cu;
    const font = 14 * cu;
    const inW = pw - pad * 2;
    const titleSize = 18 * cu;
    const iconS = 56 * cu;
    const nameS = font;
    const note = uxFitText(view.note, inW, 80 * cu, 15 * cu, font);
    const btnH = 60 * cu;
    const gap = 12 * cu;
    const ph = pad + titleSize * 1.5 + gap + iconS + 4 * cu + nameS * 1.4 + gap + note.height + gap + btnH + pad;
    const px = x + (w - pw) / 2;
    const py = y + Math.max(0, (h - ph) / 2);
    const out: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'box', style: 'panel', x: px, y: py, w: pw, h: ph },
    ];
    let cy = py + pad;
    out.push({ k: 'text', text: view.title, size: titleSize, bold: true, color: 'hi', align: 'center', x: px + pad, y: cy, w: inW, h: titleSize * 1.5 });
    cy += titleSize * 1.5 + gap;
    // 圖示列：左圖示、中箭頭、右圖示
    const colW = Math.min(inW * 0.36, 120 * cu);
    const mid = px + pw / 2;
    const arrowW = Math.min(inW * 0.2, 56 * cu);
    const from: UxRect = { x: mid - arrowW / 2 - gap - colW / 2 - iconS / 2, y: cy, w: iconS, h: iconS };
    const to: UxRect = { x: mid + arrowW / 2 + gap + colW / 2 - iconS / 2, y: cy, w: iconS, h: iconS };
    const arrow: UxRect = { x: mid - arrowW / 2, y: cy + iconS / 2 - 14 * cu, w: arrowW, h: 28 * cu };
    const nameY = cy + iconS + 4 * cu;
    out.push({ k: 'text', text: view.fromName, size: nameS, color: 'cream', align: 'center', x: mid - arrowW / 2 - gap - colW, y: nameY, w: colW, h: nameS * 1.4 });
    out.push({ k: 'text', text: view.toName, size: nameS, bold: true, color: 'hi', align: 'center', x: mid + arrowW / 2 + gap, y: nameY, w: colW, h: nameS * 1.4 });
    cy = nameY + nameS * 1.4 + gap;
    out.push({ k: 'text', text: view.note, size: note.size, color: 'cream', align: 'center', wrap: true, x: px + pad, y: cy, w: inW, h: note.height });
    cy += note.height + gap;
    const bw = (inW - gap) / 2;
    out.push({ k: 'button', name: 'BtnSkipStay', action: 'stay', style: 'dark', label: view.stayLabel, mark: 'cross', size: 16 * cu, x: px + pad, y: cy, w: bw, h: btnH });
    out.push({ k: 'button', name: 'BtnSkipGo', action: 'go', style: 'gold', label: view.goLabel, mark: 'check', size: 16 * cu, x: px + pad + bw + gap, y: cy, w: bw, h: btnH });
    return { frame: f, items: out, marks: { from, arrow, to, panel: { x: px, y: py, w: pw, h: ph } } };
}
