// @spec-source → 季度戰報新版型（PROG-2-12412，設計圖 ux-v4 ux_e_season_report）
/**
 * SeasonReportLayout — 季度戰報排版（純 TS，開關預設關、尚未接線）。
 * 四格各一句本季真事（天下大事、我們這邊的新鮮事、街上有人找你），缺的不畫；
 * 「本季最出風頭的人」與他做了什麼，放在格子下面。
 * 橫屏：標題列右邊是確認鍵；寬屏四格一排＋下面一塊人物板，窄屏兩欄並排，人物板放不下就不畫。
 * 直屏：2×2，人物約半高放中間，文字在下，最後是確認鍵。
 * 資料只吃季報現有事實（seasonReportOf），不另外編數字。
 */
import { CHRONICLE_BG } from './ChronicleLayout';
import type { SeasonReportView } from './ChronicleModel';
import type { ChronicleT } from './ChronicleText';
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHero, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export function seasonReportScreen(width: number, height: number, view: SeasonReportView, t: ChronicleT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, CHRONICLE_BG, 0.5);
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const gap = p ? 8 : 10;
    const pad = p ? 10 : 10;
    const btnH = p ? 58 : 106;
    const btnW = p ? w : Math.min(w * 0.34, 440);

    // 標題列：直屏標題＋副標；橫屏把確認鍵放在右邊，省下高度給四格
    const hdrH = p ? 58 : btnH + 12;
    out.push({ k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + hdrH });
    out.push({ k: 'text', text: t('ui.chronicle.report.title'), size: p ? 18 : 34, color: 'cream', bold: true, x: x + (p ? 8 : 28), y: y + (p ? 5 : 6), w: w - (p ? 16 : 56) - (p ? 0 : btnW), h: p ? 26 : 48 });
    out.push({ k: 'text', text: view.label, size: p ? 13 : 29, color: 'dim', x: x + (p ? 8 : 28), y: y + (p ? 31 : 56), w: w - (p ? 16 : 56) - (p ? 0 : btnW), h: p ? 20 : 40 });
    const btnY = p ? bottom - 20 - btnH : y + 6;
    const btnX = p ? x : x + w - btnW;
    out.push({ k: 'button', name: 'BtnSeasonReportNext', action: 'next', style: 'gold', label: t('ui.chronicle.report.next'), size: p ? 20 : 34, x: btnX, y: btnY, w: btnW, h: btnH });

    const top = y + hdrH + (p ? 12 : 10);
    const bodyBottom = p ? btnY - gap : bottom - 14;
    const bodyH = bodyBottom - top;

    // 格子：直屏 2×2；橫屏寬的一排四格，窄的 2×2
    const cards = view.cards;
    const cols = p ? 2 : (w >= 1400 ? Math.max(1, cards.length) : 2);
    const rows = Math.ceil(cards.length / cols);
    const hero = view.hero;
    // 橫屏人物板只有高度夠才畫（不然會擠掉格子的字）
    const heroPanel = !p && !!hero && bodyH >= 330;
    const cardH = p
        ? 118
        : heroPanel ? Math.min(190, Math.floor(bodyH * 0.42)) : Math.min(220, Math.floor((bodyH - gap * (rows - 1)) / Math.max(1, rows)));
    const cardW = (w - gap * (cols - 1)) / cols;
    const labelH = p ? 20 : 34;
    cards.forEach((c, i) => {
        const cx = x + (i % cols) * (cardW + gap);
        const cy = top + Math.floor(i / cols) * (cardH + gap);
        const sentence = c.name ? `${c.name}：${c.text}` : c.text;
        const fit = uxFitText(sentence, cardW - pad * 2, cardH - pad * 2 - labelH - 8, p ? 15 : 29, min);
        out.push({ k: 'box', style: 'row', x: cx, y: cy, w: cardW, h: cardH });
        out.push({ k: 'text', text: c.label, size: p ? 13 : 29, bold: true, color: 'hi', x: cx + pad, y: cy + pad, w: cardW - pad * 2, h: labelH });
        out.push({ k: 'text', text: sentence, size: fit.size, color: 'cream', wrap: true, valign: 'top', x: cx + pad, y: cy + pad + labelH, w: cardW - pad * 2, h: fit.height });
    });
    const cardsBottom = top + rows * cardH + Math.max(0, rows - 1) * gap;

    if (!hero) return { frame: f, items: out };
    if (p) {
        // 直屏：人物約半高在中間，下面一塊文字
        const textH = 96;
        const figBottom = bodyBottom - textH - gap;
        const figH = Math.max(0, Math.min(f.h * 0.42, figBottom - cardsBottom - gap));
        if (figH > 0) out.push(uxHero(hero.id, x + w / 2, figBottom, figH));
        out.push(...heroText(hero, x + pad, figBottom + gap, w - pad * 2, textH, t, p, min));
    } else if (heroPanel) {
        // 橫屏：格子下面一個大板，左邊人物、右邊文字
        const panelY = cardsBottom + gap;
        const panelH = bodyBottom - panelY;
        out.push({ k: 'box', style: 'panel', x, y: panelY, w, h: panelH });
        const figH = panelH - 20;
        out.push(uxHero(hero.id, x + figH / 3 + 20, panelY + panelH - 10, figH));
        out.push(...heroText(hero, x + w * 0.28, panelY + pad * 2, w * 0.72 - pad * 2, panelH - pad * 4, t, p, min));
    }
    return { frame: f, items: out };
}

/** 「本季最出風頭的人」一塊：小標、名字、他做了什麼（fitted） */
function heroText(hero: { name: string; text: string }, x: number, y: number, w: number, h: number, t: ChronicleT, p: boolean, min: number): UxItem[] {
    const labelH = p ? 18 : 40;
    const nameH = p ? 22 : 50;
    const lineH = Math.max(0, h - labelH - nameH);
    const fit = uxFitText(hero.text, w, lineH, p ? 15 : 32, min);
    return [
        { k: 'text', text: t('ui.chronicle.report.hero'), size: p ? 13 : 30, bold: true, color: 'hi', x, y, w, h: labelH },
        { k: 'text', text: hero.name, size: p ? 17 : 40, bold: true, color: 'cream', x, y: y + labelH, w, h: nameH },
        { k: 'text', text: hero.text, size: fit.size, color: 'dim', wrap: true, valign: 'top', x, y: y + labelH + nameH, w, h: fit.height },
    ];
}
