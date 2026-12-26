// @spec-source → 學府手機版（使用者裁定 2026-12-23）；入學前支援編組直式遊戲畫面，派工 2026-12-24
/**
 * AcademyFormationMobileLayout — 入學前支援編組的直式手機畫面（純 TS，不依賴 cc）。
 *
 * 文字、可點狀態與動作字串全部沿用 AcademySupportFormationView（動作＝原本的按鈕 id），只換版面：
 * 紅色斜帶標題、右上返回、六格米白紙卡（教官頭像＋專長圖示＋羈絆條，空位放「＋」）、
 * 自有支援卡與借用好友各一橫列頭像卡（放不下就翻頁，動作 ownPage:±1／borrowPage:±1 只改畫面）、
 * 底部全寬確定鈕。頭像本身由呼叫端用共用頭像框元件畫在 avatars 指定的位置。
 */
import type { AcademyFlowViewState } from '../core/AcademyFlowView';
import { uxBackdrop, uxFrame, type UxFrame, type UxInsets, type UxItem, type UxPaintSpec } from './UxDraw';

/** 一位教官的圖像資料（全部取自現有資料；沒有的欄位就不畫） */
export interface FormationMentorInfo {
    generalId: string;
    rarityTier?: string | null;
    stars?: number | null;
    gender?: string | null;
    /** 專長科目（str／lea／int／pol／cha） */
    statKey?: string | null;
    /** 入學時的羈絆值；沒有或 0 不畫羈絆條 */
    bond?: number | null;
}

export interface FormationPageData {
    view: AcademyFlowViewState;
    /** 自有 5 格＋借用格（第 6 個）；空位為 null */
    slots: readonly (FormationMentorInfo | null)[];
    own: readonly FormationMentorInfo[];
    borrow: readonly FormationMentorInfo[];
}

export interface FormationAvatar { x: number; y: number; size: number; info: FormationMentorInfo; dim: boolean }
export interface FormationScreen { frame: UxFrame; items: UxItem[]; avatars: FormationAvatar[]; /** 要蓋在頭像框上面的小標（專長圖示、已選勾、借用標） */ badges: UxItem[]; ownPage: number; borrowPage: number }

const BG = 'life/scenes/edu_academy';
const INK_EDGE = '#3f2618';
const CARD: UxPaintSpec = { fill: '#f7ecd0', edge: INK_EDGE, line: 6, radius: 22 };
const CARD_ON: UxPaintSpec = { fill: '#fff6c9', edge: '#d98a14', line: 8, radius: 22 };
const CARD_EMPTY: UxPaintSpec = { fill: '#e8dcbc', edge: '#8f7a55', line: 3, radius: 22 };
const RIBBON: UxPaintSpec = { fill: '#c23a2b', edge: '#f7ecd0', line: 3, radius: 0 };
const BTN_RED = { fill: '#b33526', edge: INK_EDGE, line: 6, radius: 24, text: '#fff6e0' };
const BTN_GREEN = { fill: '#5ca83a', edge: '#2c4f17', line: 6, radius: 28, text: '#ffffff' };
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };

const PAD = 10;
const GAP = 6;
/** 返回與確定鈕高（邏輯）：360×640 上約 56.9 螢幕像素 */
const TAP = 68;
const ARROW_W = 68;
/** 字級下限（邏輯）：360×640 時 1 邏輯＝約 0.889 螢幕像素，16 邏輯≈14.2px */
const FONT_MIN = 16;
const CARD_MIN_W = 86;
const BOND_MAX = 100;

export function academyFormationMobileScreen(
    width: number, height: number, data: FormationPageData, pages: { own: number; borrow: number }, insets: UxInsets = ZERO,
): FormationScreen {
    const f = uxFrame(width, height, insets);
    const { x, y, w, h } = f.safe;
    const left = x + PAD;
    const iw = w - PAD * 2;
    const t = data.view.texts ?? {};
    const actives = data.view.actives ?? {};
    const enabled = data.view.enabled ?? {};
    const items: UxItem[] = uxBackdrop(f, BG, 0.55);
    const avatars: FormationAvatar[] = [];
    const badges: UxItem[] = [];
    const text = (value: string, size: number, color: 'cream' | 'ink' | 'brown' | 'red' | 'hi', bx: number, by: number, bw: number, bh: number, extra: { align?: 'left' | 'center' | 'right'; wrap?: boolean; bold?: boolean; outline?: string } = {}): void => {
        items.push({ k: 'text', text: value, size: Math.max(FONT_MIN, size), color, bold: extra.bold ?? true, x: bx, y: by, w: bw, h: bh, align: extra.align, wrap: extra.wrap, outline: extra.outline, ...(extra.wrap ? { valign: 'middle' as const } : {}) });
    };

    // 頂列：紅色斜帶標題、右上返回、說明
    const backW = 88;
    const backY = y + 8;
    items.push({ k: 'box', style: 'tag', paint: RIBBON, slant: 20, x, y: backY + 8, w: w - backW - PAD * 2, h: 48 });
    text(t.supportFormationTitle ?? '', 22, 'cream', left + 4, backY + 16, w - backW - PAD * 3 - 24, 32);
    items.push({ k: 'button', name: 'FormationBack', action: 'supportFormationClose', style: 'danger', paint: BTN_RED, label: t.supportFormationCloseLabel ?? '', size: 17, icon: 'left', x: x + w - PAD - backW, y: backY, w: backW, h: TAP });
    text(t.supportFormationHint ?? '', 13, 'cream', left, y + 76, iw, 36, { wrap: true, bold: false, outline: INK_EDGE });

    // 高畫面多出來的高度分給格子與卡片
    const extra = Math.max(0, h - 720);
    const seatH = Math.min(136, 104 + extra * 0.25);
    const cardH = Math.min(132, 100 + extra * 0.2);
    const gapY = Math.min(18, GAP + extra * 0.05);

    let cy = y + 116;
    text(t.supportSlotsHeader ?? '', 16, 'cream', left, cy, iw, 20, { outline: INK_EDGE });
    cy += 22;

    // 六格：3 欄 2 列
    const seatW = (iw - GAP * 2) / 3;
    const ids = ['supportSlot0', 'supportSlot1', 'supportSlot2', 'supportSlot3', 'supportSlot4', 'supportSlotBorrow'];
    ids.forEach((id, i) => {
        const sx = left + (i % 3) * (seatW + GAP);
        const sy = cy + Math.floor(i / 3) * (seatH + GAP);
        const info = data.slots[i] ?? null;
        const borrow = id === 'supportSlotBorrow';
        const name = t[borrow ? 'supportSlotBorrowName' : `supportSlotName${i}`] ?? '';
        // 有人才可點（點了清掉那一格），與原版 enabled 一致
        if (enabled[id]) items.push({ k: 'button', name: `Formation_${id}`, action: id, style: 'row', label: '', x: sx, y: sy, w: seatW, h: seatH });
        items.push({ k: 'box', style: 'paper', paint: info ? CARD_ON : CARD_EMPTY, x: sx, y: sy, w: seatW, h: seatH });
        if (borrow) {
            badges.push({ k: 'box', style: 'tag', x: sx + seatW - 30, y: sy + 3, w: 26, h: 24 });
            badges.push({ k: 'text', text: '友', size: FONT_MIN, color: 'cream', bold: true, align: 'center', x: sx + seatW - 30, y: sy + 3, w: 26, h: 24 });
        }
        if (!info) {
            text('＋', 40, 'brown', sx, sy + seatH / 2 - 34, seatW, 46, { align: 'center' });
            text(name, 13, 'brown', sx + 4, sy + seatH - 30, seatW - 8, 22, { align: 'center' });
            return;
        }
        const size = Math.round(Math.min(seatH - 44, 66));
        const top = sy + 12;
        avatars.push({ x: sx + (seatW - size) / 2, y: top, size, info, dim: false });
        if (info.statKey) badges.push({ k: 'icon', group: 'stat', key: info.statKey, x: sx + 3, y: sy + 3, w: 26, h: 26 });
        const bond = info.bond ?? 0;
        const nameY = top + size + 2;
        text(twoLines(name), 12, 'ink', sx + 4, nameY, seatW - 8, sy + seatH - nameY - (bond > 0 ? 11 : 3), { align: 'center', wrap: true });
        if (bond > 0) {
            items.push({ k: 'box', style: 'bar', x: sx + 10, y: sy + seatH - 10, w: seatW - 20, h: 5 });
            items.push({ k: 'box', style: 'barFill', x: sx + 10, y: sy + seatH - 10, w: (seatW - 20) * Math.min(1, bond / BOND_MAX), h: 5 });
        }
    });
    cy += seatH * 2 + GAP + gapY;

    /** 一橫列頭像卡；回傳實際顯示的頁碼 */
    const row = (kind: 'own' | 'borrow', header: string, list: readonly FormationMentorInfo[], page: number): number => {
        text(header, 16, 'cream', left, cy, iw, 20, { outline: INK_EDGE });
        cy += 22;
        const ry = cy;
        cy += cardH + gapY;
        const prefix = kind === 'own' ? 'supportPickOwn' : 'supportPickBorrow';
        if (list.length === 0) {
            items.push({ k: 'box', style: 'paper', paint: CARD_EMPTY, x: left, y: ry, w: iw, h: cardH });
            text(t[kind === 'own' ? 'supportOwnEmpty' : 'supportBorrowEmpty'] ?? '', 14, 'brown', left + 8, ry, iw - 16, cardH, { align: 'center', wrap: true });
            return 0;
        }
        const fit = (space: number): number => Math.max(1, Math.floor((space + GAP) / (CARD_MIN_W + GAP)));
        const paged = list.length > fit(iw);
        const span = paged ? iw - (ARROW_W + GAP) * 2 : iw;
        const per = fit(span);
        const count = Math.ceil(list.length / per);
        const at = Math.min(Math.max(0, page), count - 1);
        const cw = (span - GAP * (per - 1)) / per;
        const startX = paged ? left + ARROW_W + GAP : left;
        if (paged) {
            items.push({ k: 'button', name: `Formation_${kind}Prev`, action: `${kind}Page:-1`, style: 'dark', icon: 'left', label: '', disabled: at <= 0, x: left, y: ry, w: ARROW_W, h: cardH });
            items.push({ k: 'button', name: `Formation_${kind}Next`, action: `${kind}Page:1`, style: 'dark', icon: 'right', label: '', disabled: at >= count - 1, x: left + iw - ARROW_W, y: ry, w: ARROW_W, h: cardH });
        }
        list.slice(at * per, at * per + per).forEach((info, k) => {
            const i = at * per + k;
            const id = `${prefix}${i}`;
            const cx = startX + k * (cw + GAP);
            const selected = !!actives[`${prefix}Selected${i}`];
            const reason = kind === 'borrow' ? (t[`supportPickBorrowReason${i}`] ?? '') : '';
            const blocked = kind === 'own' ? !!actives[`supportPickOwnLock${i}`] : !!actives[`supportPickBorrowReason${i}`];
            items.push({ k: 'button', name: `Formation_${id}`, action: id, style: 'row', label: '', x: cx, y: ry, w: cw, h: cardH });
            items.push({ k: 'box', style: 'paper', paint: selected ? CARD_ON : blocked ? CARD_EMPTY : CARD, x: cx, y: ry, w: cw, h: cardH });
            const size = Math.round(Math.min(cardH - 46, 60));
            avatars.push({ x: cx + (cw - size) / 2, y: ry + 12, size, info, dim: blocked });
            if (info.statKey) badges.push({ k: 'icon', group: 'stat', key: info.statKey, faded: blocked, x: cx + 2, y: ry + 2, w: 24, h: 24 });
            const nameY = ry + 15 + size;
            text(reason || twoLines(t[kind === 'own' ? `supportPickOwnName${i}` : `supportPickBorrowName${i}`] ?? ''), 12, reason ? 'red' : 'ink', cx + 3, nameY, cw - 6, ry + cardH - nameY - 3, { align: 'center', wrap: true });
            if (selected) {
                badges.push({ k: 'box', style: 'tag', paint: { fill: '#3d7a45', line: 0, radius: 18 }, x: cx + cw - 23, y: ry + 3, w: 20, h: 20 });
                badges.push({ k: 'text', text: '✓', size: FONT_MIN, color: 'cream', bold: true, align: 'center', x: cx + cw - 23, y: ry + 3, w: 20, h: 20 });
            }
        });
        return at;
    };
    const ownPage = row('own', t.supportOwnHeader ?? '', data.own, pages.own);
    const borrowPage = row('borrow', t.supportBorrowHeader ?? '', data.borrow, pages.borrow);

    // 底部：狀態一行＋全寬確定鈕
    const confirmY = y + h - PAD - TAP;
    const statusY = confirmY - GAP - 28;
    items.push({ k: 'box', style: 'paper', paint: CARD, x: left, y: statusY, w: iw, h: 28 });
    text(t.supportFormationError ?? '', 13, 'red', left + 8, statusY, iw - 16, 28, { align: 'center' });
    items.push({ k: 'button', name: 'FormationConfirm', action: 'supportFormationConfirm', style: 'gold', paint: BTN_GREEN, label: t.supportFormationConfirmLabel ?? '', size: 22, disabled: !enabled.supportFormationConfirm, x: left, y: confirmY, w: iw, h: TAP });

    return { frame: f, items, avatars, badges, ownPage, borrowPage };
}

/** 名字帶括號稱號時從括號前換行，避免只剩一個「）」掉到第二行 */
function twoLines(name: string): string {
    return name.replace('（', '\n（');
}
