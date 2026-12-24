// @spec-source → 學府手機版（使用者裁定 2026-12-23）；支援編組直式手機版面，派工 2026-12-24
/**
 * AcademySupportMobileLayout — 支援卡編組直式手機版面（純 TS，不依賴 cc）。
 *
 * 沿用 AcademySupportView 的資料與動作字串（pick:i／page:±1／confirm），只換版面：
 * 頂列標題在左、返回鈕固定右上（動作 back，不確定編組），六個師門席位 2 欄 3 列大字大卡，
 * 候選支援卡整張可點（高 ≥ 96），底部「確定編組」鈕全寬、高 64（≥60）。
 * 字級以邏輯 390 寬為基準（人名 22、說明 18 以上），按鈕高皆 ≥ 60。
 * 旗標 ACADEMY_MOBILE_UI_ON 關閉時 AcademyGradLayout 仍走原版直式。
 */
import { uxBackdrop, uxFrame, uxTextWidth, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import type { AcademyGradScreen, AcademySupportView } from './AcademyGradLayout';

const BG = 'life/scenes/edu_academy';
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };
const PAD = 10;
const GAP = 8;
const TAP = 60;
const BTN_H = 64;
const SEAT_H = 112;
const CAND_H = 96;
const PAGER_H = 60;

export function academySupportMobileScreen(width: number, height: number, view: AcademySupportView, insets: UxInsets = ZERO): AcademyGradScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, BG, 0.42);
    supportMobile(f, view, out);
    return { frame: f, items: out };
}

function supportMobile(f: UxFrame, v: AcademySupportView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const iw = w - PAD * 2;
    const left = x + PAD;

    // 頂列：標題在左、返回固定右上（動作 back）
    const backLabel = v.backLabel ?? '返回';
    const backW = Math.max(TAP * 2, Math.ceil(uxTextWidth(backLabel, 18) + 36));
    out.push({ k: 'button', name: 'SupportBack', action: 'back', style: 'dark', icon: 'left', label: backLabel, size: 18, x: left + iw - backW, y: y + PAD, w: backW, h: TAP });
    const titleW = iw - backW - GAP;
    out.push({ k: 'text', text: v.title, size: 24, color: 'cream', bold: true, x: left, y: y + PAD, w: titleW, h: 30 });
    out.push({ k: 'text', text: v.subtitle, size: 17, color: 'dim', x: left, y: y + PAD + 32, w: titleW, h: 22 });

    // 底部：確定編組鈕全寬
    const confirmY = y + h - PAD - BTN_H;
    out.push({ k: 'button', name: 'SupportConfirm', action: 'confirm', style: 'gold', label: v.confirmLabel, size: 22, disabled: !v.confirmEnabled, x: left, y: confirmY, w: iw, h: BTN_H });
    const hintY = confirmY - GAP - 26;
    if (v.hint) out.push({ k: 'text', text: v.hint, size: 17, color: 'red', bold: true, align: 'center', x: left, y: hintY, w: iw, h: 26 });

    // 六席：2 欄 3 列大卡
    let cy = y + PAD + TAP + GAP;
    const cw = (iw - GAP) / 2;
    v.slots.forEach((s, i) => {
        const cx = left + (i % 2) * (cw + GAP);
        const ry = cy + Math.floor(i / 2) * (SEAT_H + GAP);
        out.push({ k: 'box', style: s.id ? 'rowOn' : 'row', x: cx, y: ry, w: cw, h: SEAT_H });
        if (s.id) {
            out.push({ k: 'head', id: s.id, x: cx + 10, y: ry + (SEAT_H - 52) / 2, w: 52, h: 52 });
            out.push({ k: 'text', text: s.name, size: 22, color: 'hi', bold: true, x: cx + 70, y: ry + 22, w: cw - 78, h: 28 });
            out.push({ k: 'text', text: s.line, size: 17, color: 'cream', x: cx + 70, y: ry + 56, w: cw - 78, h: 42 });
        } else {
            out.push({ k: 'text', text: s.emptyLabel ?? '空位', size: 21, color: 'dim', align: 'center', x: cx, y: ry + (SEAT_H - 28) / 2, w: cw, h: 28 });
        }
    });
    cy += 3 * SEAT_H + 2 * GAP + GAP;
    out.push({ k: 'text', text: '候選支援卡', size: 20, color: 'hi', bold: true, x: left, y: cy, w: iw, h: 26 });
    cy += 32;

    // 候選卡：整張可點，底下一列翻頁
    const pagerY = hintY - GAP - PAGER_H;
    const perPage = Math.max(1, Math.floor((pagerY - GAP - cy) / (CAND_H + GAP)));
    const pages = Math.max(1, Math.ceil(v.candidates.length / perPage));
    const page = Math.min(Math.max(0, v.candPage ?? 0), pages - 1);
    if (v.candidates.length === 0) {
        out.push({ k: 'text', text: '沒有可選的支援卡', size: 20, color: 'dim', align: 'center', x: left, y: cy + 24, w: iw, h: 26 });
    }
    v.candidates.slice(page * perPage, page * perPage + perPage).forEach((c, k) => {
        const i = page * perPage + k;
        const ry = cy + k * (CAND_H + GAP);
        out.push({ k: 'button', name: `SupportPick${i}`, action: `pick:${i}`, style: 'row', label: '', x: left, y: ry, w: iw, h: CAND_H });
        out.push({ k: 'box', style: c.picked ? 'rowOn' : 'row', x: left, y: ry, w: iw, h: CAND_H });
        out.push({ k: 'head', id: c.id, x: left + 10, y: ry + (CAND_H - 60) / 2, w: 60, h: 60 });
        out.push({ k: 'text', text: c.name + '　' + c.rarity, size: 21, color: 'cream', bold: true, x: left + 84, y: ry + 14, w: iw - 170, h: 28 });
        out.push({ k: 'text', text: c.teach, size: 17, color: 'dim', x: left + 84, y: ry + 46, w: iw - 170, h: 40 });
        if (c.picked) out.push({ k: 'text', text: '已選', size: 18, color: 'hi', bold: true, align: 'right', x: left + iw - 80, y: ry + 36, w: 66, h: 24 });
    });
    if (pages > 1) {
        const bw = Math.max(TAP * 2, Math.floor((iw - 80) / 2));
        out.push({ k: 'button', name: 'SupportCandPrev', action: 'page:-1', style: 'dark', icon: 'left', label: '上一頁', size: 18, disabled: page <= 0, x: left, y: pagerY, w: bw, h: PAGER_H });
        out.push({ k: 'text', text: `${page + 1} / ${pages}`, size: 20, color: 'cream', align: 'center', x: left + bw, y: pagerY + 18, w: iw - bw * 2, h: 26 });
        out.push({ k: 'button', name: 'SupportCandNext', action: 'page:1', style: 'dark', label: '下一頁', size: 18, disabled: page >= pages - 1, x: left + iw - bw, y: pagerY, w: bw, h: PAGER_H });
    }
}
