/**
 * GeneralRelationLayout — 武將詳情・關係分頁（純 TS）：上方武將名與副標，下方一列列關係（大頭、名字、關係說明），
 * 最下方一顆返回。列數多時框撐高，超出的改「還有 N 位」。字串由呼叫端備好（已翻譯）。
 * Unity 對照：一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { UX_MIN, uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem, type UxPaintSpec } from './UxDraw';

export interface GeneralRelationRow { id: string; name: string; relation: string }

export interface GeneralRelationView {
    /** 底圖（life/scenes 下的 path，含 /texture）；沒有就用深色底 */
    bg?: string;
    title: string;
    sub: string;
    rows: GeneralRelationRow[];
    empty: string;
    more: (n: number) => string;
    backLabel: string;
    /** 換色用；沒給就是共用的深褐色 */
    theme?: { cover: UxPaintSpec; header: UxPaintSpec; panel: UxPaintSpec; row: UxPaintSpec; button: UxPaintSpec & { text: string } };
}

export function generalRelationScreen(width: number, height: number, view: GeneralRelationView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const th = view.theme;
    const out: UxItem[] = [{ k: 'box', style: 'cover', paint: th?.cover, x: 0, y: 0, w: f.w, h: f.h }];
    if (view.bg) out.push({ k: 'image', path: view.bg, bright: 0.7, x: 0, y: 0, w: f.w, h: f.h });
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const gap = p ? 8 : 12;
    const headH = p ? 58 : 110;
    out.push({ k: 'box', style: th ? 'panel' : 'header', paint: th?.header, x: 0, y: 0, w: f.w, h: y + headH });
    out.push({ k: 'text', text: view.title, size: p ? 20 : 36, bold: true, color: 'hi', x: x + 14, y: y + 6, w: w - 28, h: headH * 0.5 - 6 });
    out.push({ k: 'text', text: view.sub, size: min, color: 'cream', x: x + 14, y: y + headH * 0.5, w: w - 28, h: headH * 0.42 });

    // 返回鈕靠底（橫屏 110、直屏 52 設計單位，夠大）
    const btnH = p ? 56 : 112;
    const btnY = bottom - (p ? 14 : 12) - btnH;
    out.push({ k: 'button', name: 'BtnRelationBack', action: 'back', style: 'dark', paint: th?.button, label: view.backLabel, size: p ? 17 : 32, x: x + 12, y: btnY, w: w - 24, h: btnH });

    const top = y + headH + gap;
    const listBottom = btnY - gap;
    const rowH = p ? 64 : 112;
    const pad = 10;
    const avail = listBottom - top;
    const fitRows = Math.max(1, Math.floor((avail - pad * 2 + gap) / (rowH + gap)));

    if (view.rows.length === 0) {
        const fit = uxFitText(view.empty, w - 40, Math.min(avail, rowH), p ? 17 : 32, min);
        out.push({ k: 'text', text: view.empty, size: fit.size, color: 'cream', wrap: true, valign: 'middle', x: x + 20, y: top + 12, w: w - 40, h: Math.min(avail - 24, fit.height + 8) });
        return { frame: f, items: out };
    }

    // 橫屏人數 ≥2 排成兩欄卡片（2048 滿狀態）；直屏一欄
    const cols = !p && view.rows.length >= 2 ? 2 : 1;
    const cardGap = gap;
    const cardW = cols === 2 ? (w - 44 - cardGap) / 2 : w - 44;
    const hasMore = view.rows.length > fitRows * cols;
    // 有「還有 N 位」時，最後一排留給那一行
    const shown = hasMore ? Math.max(0, fitRows - 1) * cols : view.rows.length;
    const gridRows = Math.ceil(shown / cols);
    const usedRows = gridRows + (hasMore ? 1 : 0);
    const panelH = Math.min(avail, pad * 2 + usedRows * rowH + Math.max(0, usedRows - 1) * gap);
    out.push({ k: 'box', style: 'panel', paint: th?.panel, x: x + 12, y: top, w: w - 24, h: panelH });
    const head = Math.min(p ? 46 : 84, rowH - 12);
    const nameH = p ? 24 : 40;
    const relH = p ? 22 : 36;
    view.rows.slice(0, shown).forEach((row, i) => {
        const col = i % cols;
        const r = Math.floor(i / cols);
        const cx = x + 22 + col * (cardW + cardGap);
        const cy = top + pad + r * (rowH + gap);
        const tx = cx + 14 + head + (p ? 10 : 18);
        const tw = cx + cardW - 14 - tx;
        out.push({ k: 'box', style: 'row', paint: th?.row, x: cx, y: cy, w: cardW, h: rowH });
        out.push({ k: 'head', id: row.id, x: cx + 8, y: cy + (rowH - head) / 2, w: head, h: head });
        const ty = cy + (rowH - nameH - relH) / 2;
        out.push({ k: 'text', text: row.name, size: p ? 17 : 32, bold: true, color: 'cream', x: tx, y: ty, w: tw, h: nameH });
        const rel = uxFitText(row.relation, tw, relH, p ? 15 : 28, min);
        out.push({ k: 'text', text: row.relation, size: rel.size, color: 'dim', x: tx, y: ty + nameH, w: tw, h: relH });
    });
    if (hasMore) {
        const cy = top + pad + gridRows * (rowH + gap);
        out.push({ k: 'text', text: view.more(view.rows.length - shown), size: min, color: 'hi', x: x + 26, y: cy, w: w - 52, h: p ? 26 : 40 });
    }
    return { frame: f, items: out };
}
