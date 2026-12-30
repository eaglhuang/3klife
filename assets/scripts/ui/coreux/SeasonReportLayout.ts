// @spec-source → 季度戰報新版型（PROG-2-12412，設計圖 ux-v4 ux_e_season_report）
/**
 * SeasonReportLayout — 季度戰報排版（純 TS，開關預設關、尚未接線）。
 * 四格各一句本季真事（天下大事、我們這邊的新鮮事、街上有人找你），缺的不畫；
 * 「本季最出風頭的人」做了什麼放在人物那塊，格子裡不再重複那一則。
 * 寬屏（高 ≥ 600）：左邊人物佔全高約三分之一寬，右邊 2×2 格子，字大一級。
 * 窄屏橫：標題列右邊是確認鍵，格子在上、人物板在下（放得下才畫）。
 * 直屏：2×2，人物約半高放中間，文字在下，最後是確認鍵。
 * 兩側留邊與三國季報同一套（橫 28、直 12）。資料只吃季報現有事實（seasonReportOf）。
 */
import { CHRONICLE_BG } from './ChronicleLayout';
import type { SeasonReportView } from './ChronicleModel';
import type { ChronicleT } from './ChronicleText';
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHero, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

type Card = SeasonReportView['cards'][number];

export function seasonReportScreen(width: number, height: number, view: SeasonReportView, t: ChronicleT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const wide = !p && f.h >= 600;
    const out = uxBackdrop(f, CHRONICLE_BG, 0.5);
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const gap = p ? 8 : 12;
    const pad = 10;
    const side = p ? 12 : 28;
    const cx0 = x + side;
    const cw0 = w - side * 2;
    const btnH = p ? 58 : 106;
    const btnW = p ? w : Math.min(w * 0.34, 440);

    // 標題列：直屏標題＋副標；橫屏把確認鍵放在右邊，省下高度給格子
    const hdrH = p ? 58 : btnH + 12;
    out.push({ k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + hdrH });
    out.push({ k: 'text', text: t('ui.chronicle.report.title'), size: p ? 18 : 34, color: 'cream', bold: true, x: cx0, y: y + (p ? 5 : 6), w: cw0 - (p ? 0 : btnW), h: p ? 26 : 48 });
    out.push({ k: 'text', text: view.label, size: p ? 13 : 29, color: 'dim', x: cx0, y: y + (p ? 31 : 56), w: cw0 - (p ? 0 : btnW), h: p ? 20 : 40 });
    const btnY = p ? bottom - 20 - btnH : y + 6;
    const btnX = p ? x : x + w - btnW;
    out.push({ k: 'button', name: 'BtnSeasonReportNext', action: 'next', style: 'gold', label: t('ui.chronicle.report.next'), size: p ? 20 : 34, x: btnX, y: btnY, w: btnW, h: btnH });

    const top = y + hdrH + 12;
    const bodyBottom = p ? btnY - gap : bottom - 14;
    const bodyH = bodyBottom - top;
    const hero = view.hero;
    const cards = view.cards;
    // 街上那格沒有名字或店名可寫（季報只有有沒有人在等的事實），獨佔一行時縮成一行
    const streetAlone = (cols: number) => cards.length > 0 && isStreet(cards[cards.length - 1], t) && (cols === 1 || (cols === 2 && cards.length % 2 === 1));

    if (wide) {
        const leftW = hero ? Math.floor(cw0 * 0.33) : 0;
        const rightX = cx0 + (hero ? leftW + gap : 0);
        const rightW = cw0 - (hero ? leftW + gap : 0);
        const cols = hero ? 2 : (cards.length <= 2 ? Math.max(1, cards.length) : 2);
        const rows = Math.ceil(cards.length / cols);
        // 街上那格獨佔一行時縮成一行，剩下的高度讓上面的格子補滿，右下角不空
        const shortLast = streetAlone(cols);
        const shortH = shortLast ? STREET_SHORT_WIDE : 0;
        const rowsAbove = shortLast ? rows - 1 : rows;
        const cardH = Math.floor((bodyH - gap * (rows - 1) - shortH) / Math.max(1, rowsAbove));
        const hOf = (i: number) => (shortLast && i === cards.length - 1 ? shortH : cardH);
        cards.forEach((c, i) => { const g = cellOf(i, cards.length, cols, rightX, rightW, top, cardH, gap); pushCard(out, c, g.x, g.y, g.w, hOf(i), min, true, p); });
        if (hero) {
            out.push({ k: 'box', style: 'panel', x: cx0, y: top, w: leftW, h: bodyH });
            const textH = 200;
            const figBottom = bodyBottom - textH - gap;
            const figH = Math.max(0, figBottom - top - pad);
            if (figH > 0) out.push(uxHero(hero.id, cx0 + leftW / 2, figBottom, figH));
            out.push(...heroText(hero, cx0 + pad, bodyBottom - textH, leftW - pad * 2, textH - pad, t, true, min));
        }
        return { frame: f, items: out };
    }

    const cols = p ? 2 : (cw0 >= 1400 ? Math.max(1, cards.length) : 2);
    const rows = Math.ceil(cards.length / cols);
    const heroPanel = !p && !!hero && bodyH >= 330;
    const cardH = p
        ? 118
        : heroPanel ? Math.min(190, Math.floor(bodyH * 0.42)) : Math.min(220, Math.floor((bodyH - gap * (rows - 1)) / Math.max(1, rows)));
    const shortLast = streetAlone(cols);
    const hOf = (i: number) => (shortLast && i === cards.length - 1 ? (p ? STREET_SHORT_PORTRAIT : STREET_SHORT_WIDE) : cardH);
    cards.forEach((c, i) => { const g = cellOf(i, cards.length, cols, cx0, cw0, top, cardH, gap); pushCard(out, c, g.x, g.y, g.w, hOf(i), min, false, p); });
    const cardsBottom = rows === 0 ? top : top + (rows - 1) * (cardH + gap) + hOf(cards.length - 1);

    if (!hero) return { frame: f, items: out };
    if (p) {
        // 直屏：人物約半高在中間，下面一塊文字
        const textH = 124;
        const figBottom = bodyBottom - textH - 16;
        const figH = Math.max(0, Math.min(f.h * 0.42, figBottom - cardsBottom - gap));
        if (figH > 0) out.push(uxHero(hero.id, x + w / 2, figBottom, figH));
        out.push(...heroText(hero, cx0 + pad, figBottom + 16, cw0 - pad * 2, textH - 16, t, p, min));
    } else if (heroPanel) {
        // 窄屏橫：格子下面一個板，左邊人物、右邊文字
        const panelY = cardsBottom + gap;
        const panelH = bodyBottom - panelY;
        out.push({ k: 'box', style: 'panel', x: cx0, y: panelY, w: cw0, h: panelH });
        const figH = panelH - 20;
        out.push(uxHero(hero.id, cx0 + figH / 3 + 20, panelY + panelH - 10, figH));
        out.push(...heroText(hero, cx0 + cw0 * 0.28, panelY + pad * 2, cw0 * 0.72 - pad * 2, panelH - pad * 4, t, false, min));
    }
    return { frame: f, items: out };
}

/** 街上那格縮成一行時的高度（字與小標都放得下一行） */
const STREET_SHORT_PORTRAIT = 76;
const STREET_SHORT_WIDE = 120;

function isStreet(c: Card, t: ChronicleT): boolean {
    return c.text === t('ui.chronicle.report.street');
}

/** 第 i 格的位置：兩欄時奇數的最後一格橫跨整排，避免右下角空一格 */
function cellOf(i: number, n: number, cols: number, x0: number, w: number, y0: number, h: number, gap: number): { x: number; y: number; w: number } {
    const r = Math.floor(i / cols);
    if (cols === 2 && n % 2 === 1 && i === n - 1) return { x: x0, y: y0 + r * (h + gap), w };
    const cw = (w - gap * (cols - 1)) / cols;
    return { x: x0 + (i % cols) * (cw + gap), y: y0 + r * (h + gap), w: cw };
}

/** 一格：小標＋一句（寬屏字大一級） */
function pushCard(out: UxItem[], c: Card, cx: number, cy: number, cardW: number, cardH: number, min: number, big: boolean, p: boolean): void {
    const pad = 10;
    const labelH = big ? 40 : p ? 20 : 34;
    const sentence = c.name ? `${c.name}：${c.text}` : c.text;
    const fit = uxFitText(sentence, cardW - pad * 2, cardH - pad * 2 - labelH - 8, big ? 36 : p ? 15 : 29, min);
    out.push({ k: 'box', style: 'row', x: cx, y: cy, w: cardW, h: cardH });
    out.push({ k: 'text', text: c.label, size: big ? 34 : p ? 13 : 29, bold: true, color: 'hi', x: cx + pad, y: cy + pad, w: cardW - pad * 2, h: labelH });
    out.push({ k: 'text', text: sentence, size: fit.size, color: 'cream', wrap: true, valign: 'top', x: cx + pad, y: cy + pad + labelH, w: cardW - pad * 2, h: fit.height });
}

/** 「本季最出風頭的人」一塊：小標、名字、他做了什麼（fitted） */
function heroText(hero: { name: string; text: string }, x: number, y: number, w: number, h: number, t: ChronicleT, big: boolean, min: number): UxItem[] {
    const labelH = big ? 40 : 18;
    const nameH = big ? 50 : 22;
    const lineH = Math.max(0, h - labelH - nameH);
    const fit = uxFitText(hero.text, w, lineH, big ? 32 : 15, min);
    return [
        { k: 'text', text: t('ui.chronicle.report.hero'), size: big ? 30 : 13, bold: true, color: 'hi', x, y, w, h: labelH },
        { k: 'text', text: hero.name, size: big ? 40 : 17, bold: true, color: 'cream', x, y: y + labelH, w, h: nameH },
        { k: 'text', text: hero.text, size: fit.size, color: 'dim', wrap: true, valign: 'top', x, y: y + labelH + nameH, w, h: fit.height },
    ];
}
