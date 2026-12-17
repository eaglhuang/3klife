// @spec-source → 出征編制頁新版型（PROG-2-12459），設計圖 ux-v4 ux_c_deploy_*_v4
/**
 * DeployFormationLayout — 出征編制頁排版（純 TS）。
 * - 每位武將用自己的頭像，頭像高度至少是格高一半；格內有名字、兵種、兵力。
 * - 「出征」「一鍵最佳」固定釘在安全區底邊，任何直屏尺寸都在安全區內、點得到。
 * - 直屏：敵軍欄在上、兩欄格子、按鈕在最下；橫屏：左邊三欄格子、右邊敵軍與建議、按鈕在右下。
 * Unity 對照：等同兩份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import type { DeployFormationView, DeploySlotView } from './DeployFormationModel';
import type { DeployFormationT } from './DeployFormationText';
import { UX_LINE, UX_MIN, uxBackdrop, uxFrame, uxHeader, uxLineCount, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const DEPLOY_FORMATION_BG = 'life/scenes/mil_barracks';
type Screen = { frame: UxFrame; items: UxItem[] };

const fitName = (name: string, width: number, size: number, min: number): number => {
    const per = uxTextWidth(name, 1) || 1;
    return Math.max(min, Math.min(size, Math.floor(width / per)));
};

function slotCell(f: UxFrame, out: UxItem[], s: DeploySlotView, r: UxRect, emptyLabel: string): void {
    const p = f.portrait;
    if (!s.id) {
        out.push({ k: 'button', name: `BtnDeploySlot${s.index}`, action: `pick:${s.index}`, style: 'dark', label: emptyLabel, size: p ? 16 : 36, ...r });
        return;
    }
    const pad = p ? 8 : 16;
    out.push({ k: 'button', name: `BtnDeploySlot${s.index}`, action: `pick:${s.index}`, style: 'row', ...r });
    const font = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    if (p) {
        // 直屏：頭像在左（格高一半以上），文字在右
        const hs = Math.max(r.h * 0.5, Math.min(r.h - pad * 2, r.w * 0.4));
        const tx = r.x + pad + hs + pad;
        const tw = r.x + r.w - pad - tx;
        out.push({ k: 'head', id: s.id, x: r.x + pad, y: r.y + (r.h - hs) / 2, w: hs, h: hs });
        const lines = [s.unit, s.troops].filter(Boolean);
        const nameSize = fitName(s.name, tw, 17, font);
        const nameH = Math.ceil(nameSize * 1.3);
        const lineH = Math.ceil(font * 1.3);
        const total = nameH + lines.length * lineH + (s.role ? lineH : 0);
        let y = r.y + (r.h - total) / 2;
        if (s.role) { out.push({ k: 'text', text: s.role, size: font, bold: true, color: 'hi', x: tx, y, w: tw, h: lineH }); y += lineH; }
        out.push({ k: 'text', text: s.name, size: nameSize, bold: true, color: 'cream', x: tx, y, w: tw, h: nameH });
        y += nameH;
        for (const l of lines) { out.push({ k: 'text', text: l, size: font, color: 'dim', x: tx, y, w: tw, h: lineH }); y += lineH; }
        return;
    }
    // 橫屏：頭像在上置中，名字與兵種兵力在下
    const nameSize = fitName(s.name, r.w - pad * 2, 42, font);
    const nameH = Math.ceil(nameSize * 1.3);
    const detailH = s.detail ? Math.ceil(font * 1.3) : 0;
    const roleH = s.role ? Math.ceil(font * 1.3) : 0;
    const textH = nameH + detailH;
    const hs = Math.max(r.h * 0.5, Math.min(r.h - textH - pad * 2 - roleH, r.w - pad * 2));
    const cx = r.x + r.w / 2;
    const hy = r.y + pad + roleH;
    out.push({ k: 'head', id: s.id, x: cx - hs / 2, y: hy, w: hs, h: hs });
    if (s.role) out.push({ k: 'text', text: s.role, size: font, bold: true, color: 'hi', x: r.x + pad, y: r.y + pad / 2, w: r.w - pad * 2, h: roleH });
    out.push({ k: 'text', text: s.name, size: nameSize, bold: true, color: 'cream', align: 'center', x: r.x + pad, y: hy + hs + 4, w: r.w - pad * 2, h: nameH });
    if (detailH) {
        const dsize = Math.min(font + 3, Math.floor((r.w - pad * 2) / Math.max(1, uxTextWidth(s.detail, 1))));
        out.push({ k: 'text', text: s.detail, size: Math.max(font, dsize), color: 'dim', align: 'center', x: r.x + pad, y: hy + hs + 4 + nameH, w: r.w - pad * 2, h: detailH });
    }
}

/** 敵軍欄：名稱、幾行情報、建議；高度依內容算，回傳實際用掉的高度 */
function enemyPanel(f: UxFrame, out: UxItem[], view: DeployFormationView, r: UxRect, maxH: number): number {
    const e = view.enemy;
    if (!e) return 0;
    const p = f.portrait;
    const pad = p ? 10 : 22;
    const head = p ? 17 : 38;
    const body = p ? 14 : 31;
    const w = r.w - pad * 2;
    const headH = Math.ceil(head * 1.3);
    const texts = [...e.lines, ...(e.advice ? [e.advice] : [])];
    let size = body;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const need = (s: number): number => texts.reduce((sum, t) => sum + Math.ceil(uxLineCount(t, s, w) * s * UX_LINE) + (p ? 2 : 6), 0);
    while (size > min && pad * 2 + headH + need(size) > maxH) size--;
    const h = Math.min(maxH, pad * 2 + headH + need(size));
    out.push({ k: 'box', style: 'row', x: r.x, y: r.y, w: r.w, h });
    out.push({ k: 'text', text: e.head, size: fitName(e.head, w, head, min), bold: true, color: 'hi', x: r.x + pad, y: r.y + pad, w, h: headH });
    let y = r.y + pad + headH;
    texts.forEach((t, i) => {
        const th = Math.ceil(uxLineCount(t, size, w) * size * UX_LINE);
        out.push({ k: 'text', text: t, size, color: i < e.lines.length ? 'dim' : 'cream', wrap: true, valign: 'top', x: r.x + pad, y, w, h: th });
        y += th + (p ? 2 : 6);
    });
    return h;
}

function buttons(f: UxFrame, out: UxItem[], r: UxRect, view: DeployFormationView): void {
    const p = f.portrait;
    const gap = p ? 8 : 16;
    const size = p ? 20 : 42;
    if (view.bestLabel) {
        const bw = (r.w - gap) * 0.4;
        out.push({ k: 'button', name: 'BtnDeployBest', action: 'best', style: 'dark', label: view.bestLabel, size: p ? 17 : 36, x: r.x, y: r.y, w: bw, h: r.h });
        out.push({ k: 'button', name: 'BtnDeployGo', action: 'go', style: 'gold', label: view.goLabel, size, disabled: !view.canSortie, x: r.x + bw + gap, y: r.y, w: r.w - bw - gap, h: r.h });
    } else {
        out.push({ k: 'button', name: 'BtnDeployGo', action: 'go', style: 'gold', label: view.goLabel, size, disabled: !view.canSortie, x: r.x, y: r.y, w: r.w, h: r.h });
    }
}

export function deployFormationScreen(width: number, height: number, view: DeployFormationView, t: DeployFormationT, insets?: UxInsets): Screen {
    const f = uxFrame(width, height, insets);
    const out = uxBackdrop(f, DEPLOY_FORMATION_BG, 0.5);
    const p = f.portrait;
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnDeployBack', title: view.title, sub: view.sub });
    const { x, y, w, h } = f.safe;
    const pad = p ? 12 : 28;
    const gap = p ? 8 : 16;
    const btnH = p ? 58 : 116;
    const bottom = y + h - (p ? 10 : 24);
    const btnY = bottom - btnH;
    const n = view.slots.length;
    if (p) {
        const left = x + pad;
        const full = w - pad * 2;
        buttons(f, out, { x: left, y: btnY, w: full, h: btnH }, view);
        let gy = top;
        if (view.enemy) {
            const used = enemyPanel(f, out, view, { x: left, y: top, w: full, h: 0 }, Math.max(60, (btnY - top) * 0.3));
            gy += used + gap;
        }
        const rows = Math.ceil(n / 2);
        const availH = btnY - gap - gy;
        const cellH = Math.min(132, (availH - gap * (rows - 1)) / rows);
        const cellW = (full - gap) / 2;
        view.slots.forEach((s, i) => slotCell(f, out, s, { x: left + (i % 2) * (cellW + gap), y: gy + Math.floor(i / 2) * (cellH + gap), w: cellW, h: cellH }, view.emptyLabel));
        return { frame: f, items: out };
    }
    const gridW = (w - pad * 2) * 0.64;
    const left = x + pad;
    const colX = left + gridW + gap;
    const colW = x + w - pad - colX;
    buttons(f, out, { x: colX, y: btnY, w: colW, h: btnH }, view);
    if (view.enemy) enemyPanel(f, out, view, { x: colX, y: top, w: colW, h: 0 }, btnY - gap - top);
    const cols = 3;
    const rows = Math.ceil(n / cols);
    const cellW = (gridW - gap * (cols - 1)) / cols;
    const cellH = Math.min(380, (bottom - top - gap * (rows - 1)) / rows);
    view.slots.forEach((s, i) => slotCell(f, out, s, { x: left + (i % cols) * (cellW + gap), y: top + Math.floor(i / cols) * (cellH + gap), w: cellW, h: cellH }, view.emptyLabel));
    return { frame: f, items: out };
}

/** 測試用：回傳每格的矩形與頭像矩形，檢查頭像是否夠大 */
export function deploySlotRects(items: readonly UxItem[]): { slot: UxRect; head: UxRect | null }[] {
    const slots = items.filter((d): d is Extract<UxItem, { k: 'button' }> => d.k === 'button' && d.name.startsWith('BtnDeploySlot'));
    const heads = items.filter((d): d is Extract<UxItem, { k: 'head' }> => d.k === 'head');
    return slots.map((s) => ({ slot: s, head: heads.find((hd) => hd.x >= s.x - 0.5 && hd.x + hd.w <= s.x + s.w + 0.5 && hd.y >= s.y - 0.5 && hd.y + hd.h <= s.y + s.h + 0.5) ?? null }));
}
