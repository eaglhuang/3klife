// @spec-source → 學府橫拿藍白風（總PM 2026-12-26）；資料與動作同直拿結業頁 AcademyGradMobileLayout
/**
 * AcademyGradWideLayout — 學府結業結算橫拿畫面（純 TS，不依賴 cc）。
 * 左欄：大立繪、評級章、名字與評級分。右欄：標題／返回、五維、本年收穫、底列鈕。
 * 收穫放不下時只放得下的行＋「看全部」；回顧、全文、買戰法各開整頁子頁（左右鈕翻頁）。
 */
import { academyGradPages } from './AcademyGradMobileLayout';
import type { AcademyGradScreen, AcademyGradView } from './AcademyGradLayout';
import { BUTTON, CARD, SKIN, PILL, flat } from './AcademyMobileSkin';
import { academyWideFrame } from './AcademyWidePageLayout';
import { WIDE_FONT, wideButton, wideCard, wideRect as rect, wideText } from './AcademyWideSkin';
import { uxFitText, type UxInsets, type UxItem } from './UxDraw';

const BG = 'life/scenes/edu_academy';
const PAD = 8;
const GAP = 8;
const HEAD_H = 52;
const STAT_H = 84;
const BAR_H = 56;
const STATS = ['str', 'lea', 'int', 'pol', 'cha'] as const;
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };

export function academyGradWideScreen(width: number, height: number, view: AcademyGradView, insets: UxInsets = ZERO): AcademyGradScreen {
    const f = academyWideFrame(width, height, insets);
    const { x, y, w, h } = f.safe;
    const out: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'image', path: BG, x: 0, y: 0, w: f.w, h: f.h, bright: 1 },
        { k: 'box', style: 'paper', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h },
    ];
    const r = view.result;
    const panel = r?.panel;
    const back = view.backLabel ?? '返回';
    const top = y + PAD;
    const barY = y + h - PAD - BAR_H;
    const leftW = panel ? 0 : Math.round(Math.min(250, w * 0.3));
    const rx = x + PAD + (leftW ? leftW + GAP : 0);
    const rw = x + w - PAD - rx;

    const title = panel === 'shop' ? r?.shop?.label ?? '' : panel === 'detail' ? r?.gainsLabel ?? '本年收穫' : panel === 'recap' ? r?.recapLabel ?? '' : view.title;
    const backW = 108;
    wideCard(out, rect(rx, top, rw - backW - GAP, HEAD_H), { ...CARD, radius: PILL });
    wideText(out, title, 22, SKIN.ink, rect(rx + 14, top + 3, rw - backW - GAP - 28, 26));
    wideText(out, panel ? view.heroName : view.subtitle, WIDE_FONT, SKIN.tealDeep, rect(rx + 14, top + 28, rw - backW - GAP - 28, 22));
    wideButton(out, { name: 'GradBack', action: panel ? 'panel:close' : 'close', paint: BUTTON.blue, label: back, size: WIDE_FONT, icon: 'left', x: rx + rw - backW, y: top, w: backW, h: HEAD_H });
    const bodyY = top + HEAD_H + GAP;

    if (panel && r) {
        const cardH = barY - GAP - bodyY;
        wideCard(out, rect(rx, bodyY, rw, cardH), { ...CARD, radius: 28 });
        const cx = rx + 18;
        const cw = rw - 36;
        wideButton(out, { name: 'GradPanelClose', action: 'panel:close', paint: BUTTON.green, label: back, size: 22, x: rx + rw - 200, y: barY, w: 200, h: BAR_H });
        if (panel !== 'shop') {
            const pageH = cardH - 24 - 26;
            const pages = academyGradPages(panel === 'detail' ? r.lines : r.recap, cw, pageH, WIDE_FONT);
            const page = Math.max(0, Math.min(pages.length - 1, r.page ?? 0));
            wideText(out, pages[page], WIDE_FONT, SKIN.ink, rect(cx, bodyY + 12, cw, pageH), { wrap: true, top: true, align: 'left' });
            if (pages.length > 1) {
                wideText(out, `${page + 1} / ${pages.length}`, WIDE_FONT, SKIN.dim, rect(cx, bodyY + cardH - 28, cw, 22));
                wideButton(out, { name: 'GradPagePrev', action: 'panel:prev', paint: BUTTON.white, icon: 'left', disabled: page <= 0, x: rx, y: barY, w: 72, h: BAR_H });
                wideButton(out, { name: 'GradPageNext', action: 'panel:next', paint: BUTTON.white, icon: 'right', disabled: page >= pages.length - 1, x: rx + 72 + GAP, y: barY, w: 72, h: BAR_H });
            }
        } else if (r.shop) {
            const shop = r.shop;
            wideText(out, shop.balance, 20, SKIN.goldDeep, rect(cx, bodyY + 10, cw, 26));
            if (shop.rows.length === 0) wideText(out, shop.empty, WIDE_FONT, SKIN.dim, rect(cx, bodyY + 50, cw, 60), { wrap: true });
            // 兩欄排，列高夠按
            const lines = Math.max(1, Math.ceil(shop.rows.length / 2));
            const rowH = Math.min(64, Math.floor((cardH - 52 - GAP * (lines - 1)) / lines));
            const colW = (cw - GAP) / 2;
            shop.rows.forEach((label, i) => {
                wideButton(out, { name: `GradBuy${i}`, action: `buy:${i}`, paint: BUTTON.blue, label, size: WIDE_FONT, wrap: true, x: cx + (i % 2) * (colW + GAP), y: bodyY + 44 + Math.floor(i / 2) * (rowH + GAP), w: colW, h: rowH });
            });
        }
        return { frame: f, items: out };
    }

    // ── 左欄：立繪、評級章、名牌 ──
    const lx = x + PAD;
    const plateH = 62;
    const plateY = y + h - PAD - plateH;
    const hero = rect(lx, top, leftW, plateY - top + 8);
    out.push({ k: 'image', path: '', bright: 1, ...hero, portrait: { id: view.heroId, contain: true, ...hero } });
    out.push({ k: 'dot', color: SKIN.white, ...rect(lx, top, 70, 70) });
    out.push({ k: 'dot', color: SKIN.coral, ...rect(lx + 4, top + 4, 62, 62) });
    wideText(out, view.grade, 38, SKIN.white, rect(lx + 4, top + 11, 62, 48));
    wideCard(out, rect(lx, plateY, leftW, plateH), { ...CARD, radius: 24 });
    wideText(out, view.heroName, 22, SKIN.ink, rect(lx + 8, plateY + 4, leftW - 16, 28));
    wideText(out, view.scoreLabel, WIDE_FONT, SKIN.tealDeep, rect(lx + 8, plateY + 33, leftW - 16, 24), { wrap: true });

    // ── 五維 ──
    wideCard(out, rect(rx, bodyY, rw, STAT_H), { ...CARD, fill: '#ffffff', radius: 24 });
    const colW = (rw - 12) / Math.max(1, view.stats.length);
    view.stats.forEach((s, i) => {
        const key = STATS.find((k) => k === s.key) ?? STATS[i % STATS.length];
        const sx = rx + 6 + i * colW;
        wideText(out, s.label, WIDE_FONT, SKIN.ink, rect(sx + 1, bodyY + 6, colW - 2, 22));
        wideText(out, String(s.value), 26, SKIN.stat[key], rect(sx + 1, bodyY + 32, colW - 2, 30));
        const bw = colW - 16;
        const pct = Math.max(0, Math.min(1, s.pct / 100));
        out.push({ k: 'box', style: 'paper', paint: flat(SKIN.track), ...rect(sx + 8, bodyY + 68, bw, 8) });
        if (pct > 0) out.push({ k: 'box', style: 'paper', paint: flat(SKIN.stat[key]), ...rect(sx + 8, bodyY + 68, Math.max(8, bw * pct), 8) });
    });

    // ── 本年收穫 ──
    if (r) {
        const gy = bodyY + STAT_H + GAP;
        const gh = barY - GAP - gy;
        wideCard(out, rect(rx, gy, rw, gh), { ...CARD, radius: 24 });
        const moreW = 120;
        wideText(out, r.gainsLabel ?? '本年收穫', 20, SKIN.tealDeep, rect(rx + 16, gy + 6, rw - 32 - moreW, 26), { align: 'left' });
        const cw = rw - 32;
        const textH = gh - 46;
        const all = r.lines.join('\n');
        const fits = uxFitText(all, cw, textH, WIDE_FONT, WIDE_FONT).fits;
        const shown = fits ? all : academyGradPages([all], cw, textH, WIDE_FONT)[0];
        wideText(out, shown, WIDE_FONT, SKIN.ink, rect(rx + 16, gy + 38, cw, textH), { wrap: true, top: true, align: 'left' });
        if (!fits) wideButton(out, { name: 'GradMore', action: 'open:detail', paint: BUTTON.white, label: r.moreLabel ?? '看全部', size: WIDE_FONT, x: rx + rw - moreW - 8, y: gy + 2, w: moreW, h: 36 });
    }

    // ── 底列：回顧、買戰法、收下 ──
    let bx = rx;
    if (r) {
        wideButton(out, { name: 'GradRecap', action: 'open:recap', paint: BUTTON.white, label: r.recapLabel, size: WIDE_FONT, wrap: true, x: bx, y: barY, w: 120, h: BAR_H });
        bx += 120 + GAP;
        if (r.shop) {
            wideButton(out, { name: 'GradShop', action: 'open:shop', paint: BUTTON.gold, label: r.shop.label, size: WIDE_FONT, wrap: true, x: bx, y: barY, w: 120, h: BAR_H });
            bx += 120 + GAP;
        }
    }
    wideButton(out, { name: 'GradClose', action: 'close', paint: BUTTON.green, label: view.closeLabel, size: 24, mark: 'check', x: bx, y: barY, w: rx + rw - bx, h: BAR_H });
    return { frame: f, items: out };
}
