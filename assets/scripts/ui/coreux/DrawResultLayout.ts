// @spec-source → 抽將結果新版型（PROG-2-12471）
/**
 * DrawResultLayout — 抽將結果。直屏 2 欄 5 列、橫屏 5 欄 2 列，排滿不捲；點一張看那位武將的詳情。純 TS。
 * Unity 對照：GridLayoutGroup（Fixed Column Count 2／5）加一個詳情頁。
 */
import { uxBackdrop, uxFitText, uxFrame, uxHeader, uxSay, uxTextWidth, UX_MIN, type UxButton, type UxButtonStyle, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import type { DrawResultCard, DrawResultInput } from './DrawResultModel';
import type { DrawResultT } from './DrawResultText';

const BACKDROP = 'life/scenes/gov_hall';
const ROW: Readonly<Record<string, UxButtonStyle>> = { R: 'rowR', SR: 'rowSR', SSR: 'rowSSR', UR: 'rowSSR' };
const MAX_CARDS = 10;

/** 沒有返回鈕的標題列（宿命池） */
function titleOnly(f: UxFrame, out: UxItem[], title: string, sub: string): number {
    const p = f.portrait;
    const h = p ? 58 : 122;
    const { x, y, w } = f.safe;
    const pad = p ? 14 : 36;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const fit = uxFitText(title, w - pad * 2, p ? 28 : 64, p ? 18 : 44, min);
    out.push({ k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + h },
        { k: 'text', text: title, size: fit.size, bold: true, color: 'cream', x: x + pad, y: y + (p ? 5 : 8), w: w - pad * 2, h: p ? 26 : 60 },
        { k: 'text', text: sub, size: min, color: 'dim', x: x + pad, y: y + (p ? 31 : 68), w: w - pad * 2, h: p ? 20 : 44 });
    return y + h + (p ? 12 : 24);
}

/** 兩顆底部大鈕：左再抽、右收下；不能再抽時收下佔滿 */
function bottomButtons(f: UxFrame, out: UxItem[], v: DrawResultInput, r: UxRect): void {
    const p = f.portrait;
    const gap = p ? 10 : 24;
    const size = p ? 18 : 40;
    const keep: UxButton = { k: 'button', name: 'BtnDrawKeep', action: 'keep', style: 'gold', label: v.keep, size, ...r };
    if (v.again) {
        const w = (r.w - gap) / 2;
        out.push({ k: 'button', name: 'BtnDrawAgain', action: 'again', style: 'dark', label: v.again.label, ...(v.again.cost ? { sub: v.again.cost } : {}), size, ...r, w });
        keep.x = r.x + w + gap; keep.w = w;
    }
    out.push(keep);
}

function noticeStrip(f: UxFrame, out: UxItem[], v: DrawResultInput, r: UxRect): void {
    const p = f.portrait;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const pad = p ? 10 : 24;
    const bw = v.noticeButton ? Math.ceil(uxTextWidth(v.noticeButton, min + 1) + (p ? 26 : 64)) : 0;
    const w = r.w - pad * 2 - (bw ? bw + pad : 0);
    const fit = uxFitText(v.notice, w, r.h - 4, p ? 15 : 32, min);
    out.push({ k: 'box', style: 'panel', ...r },
        { k: 'text', text: v.notice, size: fit.size, color: 'hi', wrap: true, valign: 'middle', x: r.x + pad, y: r.y + 2, w, h: r.h - 4 });
    if (bw) out.push({ k: 'button', name: 'BtnDrawStarUp', action: 'starUp', style: 'dark', label: v.noticeButton, size: min + 1, x: r.x + r.w - bw, y: r.y, w: bw, h: r.h });
}

function badge(f: UxFrame, out: UxItem[], c: DrawResultCard, right: number, y: number): void {
    if (!c.badge) return;
    const size = f.portrait ? 13 : 29;
    const w = Math.ceil(uxTextWidth(c.badgeLabel, size) + (f.portrait ? 12 : 24));
    const h = f.portrait ? 21 : 44;
    out.push({ k: 'box', style: c.badge === 'new' ? 'tag' : 'line', x: right - w, y, w, h },
        { k: 'text', text: c.badgeLabel, size, bold: c.badge === 'new', color: 'cream', align: 'center', x: right - w, y, w, h });
}

/** 一張結果卡：直屏頭像在左、橫屏頭像在上 */
function card(f: UxFrame, out: UxItem[], c: DrawResultCard, i: number, r: UxRect): void {
    const p = f.portrait;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const pad = p ? 8 : 14;
    const stars = '★'.repeat(c.stars);
    out.push({ k: 'button', name: `BtnDraw${i}`, action: `open:${i}`, style: ROW[c.rarity] ?? 'row', ...r });
    if (p) {
        const head = Math.min(r.h - pad * 2, 80);
        const tx = r.x + pad + head + 8;
        const tw = r.x + r.w - pad - tx;
        const top = r.y + (r.h - 78) / 2;
        out.push({ k: 'head', id: c.id, x: r.x + pad, y: r.y + (r.h - head) / 2, w: head, h: head });
        out.push({ k: 'text', text: c.rarity, size: 15, bold: true, color: 'hi', x: tx, y: top, w: 28, h: 22 });
        badge(f, out, c, r.x + r.w - pad, top);
        out.push({ k: 'text', text: c.name, size: uxFitText(c.name, tw, 28, 18, min).size, bold: true, color: 'cream', x: tx, y: top + 26, w: tw, h: 26 },
            { k: 'text', text: stars, size: 14, color: 'hi', x: tx, y: top + 56, w: tw, h: 20 });
        return;
    }
    const nameH = 46;
    const starH = 40;
    const head = Math.min(r.h - pad * 2 - nameH - starH, r.w - pad * 2 - 150);
    const inner = r.w - pad * 2;
    const x = r.x + pad;
    const top = r.y + (r.h - head - nameH - starH) / 2;
    out.push({ k: 'head', id: c.id, x: r.x + (r.w - head) / 2, y: top, w: head, h: head },
        { k: 'text', text: c.rarity, size: 32, bold: true, color: 'hi', x, y: r.y + pad, w: (inner - head) / 2, h: 44 });
    badge(f, out, c, r.x + r.w - pad, r.y + pad);
    out.push({ k: 'text', text: c.name, size: uxFitText(c.name, inner, nameH + 8, 36, min).size, bold: true, color: 'cream', align: 'center', x, y: top + head, w: inner, h: nameH },
        { k: 'text', text: stars, size: 30, color: 'hi', align: 'center', x, y: top + head + nameH, w: inner, h: starH });
}

function drawList(f: UxFrame, out: UxItem[], v: DrawResultInput): void {
    const p = f.portrait;
    const { safe } = f;
    const top = v.back === null ? titleOnly(f, out, v.title, v.sub) : uxHeader(f, out, { back: v.back, backName: 'BtnDrawLobby', title: v.title, sub: v.sub });
    const pad = p ? 10 : 28;
    const gap = p ? 8 : 18;
    const btnH = p ? 60 : 116;
    const inner = { x: safe.x + pad, w: safe.w - pad * 2 };
    const btnY = safe.y + safe.h - (p ? 10 : 20) - btnH;
    let bottom = btnY - gap;
    if (p) {
        bottomButtons(f, out, v, { ...inner, y: btnY, h: btnH });
        if (v.notice) { noticeStrip(f, out, v, { ...inner, y: btnY - gap - 48, h: 48 }); bottom -= 48 + gap; }
    } else {
        // 橫屏告知列放按鈕左邊，卡片高度不受影響
        const bw = Math.min(900, inner.w * 0.56);
        bottomButtons(f, out, v, { x: inner.x + inner.w - bw, w: bw, y: btnY, h: btnH });
        if (v.notice) noticeStrip(f, out, v, { x: inner.x, w: inner.w - bw - 24, y: btnY, h: btnH });
    }
    const cards = v.cards.slice(0, MAX_CARDS);
    const cols = p ? 2 : 5;
    const rows = Math.max(p ? 3 : 1, Math.ceil(cards.length / cols));
    const w = (inner.w - gap * (cols - 1)) / cols;
    const h = Math.min(p ? 150 : 360, (bottom - top - gap * (rows - 1)) / rows);
    cards.forEach((c, i) => card(f, out, c, i, { x: inner.x + (i % cols) * (w + gap), y: top + Math.floor(i / cols) * (h + gap), w, h }));
}

/** 一位武將的詳情；十連從卡片點進來，單抽直接就是這頁 */
function drawDetail(f: UxFrame, out: UxItem[], v: DrawResultInput, index: number, t: DrawResultT): void {
    const p = f.portrait;
    const { safe } = f;
    const c = v.cards[index];
    const single = v.cards.length === 1;
    const top = !single
        ? uxHeader(f, out, { back: t('ui.drawres.list'), backName: 'BtnDrawList', title: t('ui.drawres.detail'), sub: t('ui.drawres.detailSub', String(index + 1), String(v.cards.length)) })
        : v.back === null ? titleOnly(f, out, v.title, v.sub) : uxHeader(f, out, { back: v.back, backName: 'BtnDrawLobby', title: v.title, sub: v.sub });
    const pad = p ? 10 : 28;
    const gap = p ? 8 : 18;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const btnH = p ? 60 : 116;
    const btnY = safe.y + safe.h - (p ? 10 : 20) - btnH;
    const artW = p ? safe.w : safe.w * 0.42;
    const x = p ? safe.x + pad : safe.x + artW + 10;
    const w = safe.x + safe.w - pad - x;

    let sayBottom = btnY - gap;
    // 直屏在說話框下面；橫屏放立繪腳邊，說話框才夠高（立繪畫完再疊上去）
    if (single && v.notice && p) {
        noticeStrip(f, out, v, { x, w, y: sayBottom - 48, h: 48 });
        sayBottom -= 48 + gap;
    }
    const osH = c.os ? (p ? 50 : 104) : 0;
    const nameH = p ? 78 : 170;
    const sayH = p ? 124 : sayBottom - top - nameH - gap - (osH ? osH + gap : 0);
    const sayY = sayBottom - (osH ? osH + gap : 0) - sayH;
    const nameY = sayY - gap - nameH;

    const artTop = top;
    const artBottom = p ? nameY - 4 : safe.y + safe.h;
    const artH = Math.min(artBottom - artTop, artW * 1.5);
    const art = { x: safe.x + (artW - artH * 2 / 3) / 2, y: artBottom - artH, w: artH * 2 / 3, h: artH };
    out.push({ k: 'image', path: '', bright: 1, ...art, portrait: { id: c.id, ...art } });
    if (single && v.notice && !p) noticeStrip(f, out, v, { x: safe.x + pad, w: artW - pad - 10, y: btnY, h: btnH });

    const title = c.courtesy ? `${c.name}．${c.courtesy}` : c.name;
    const inX = x + (p ? 14 : 30);
    const inW = w - (p ? 28 : 60);
    out.push({ k: 'box', style: 'panel', x, y: nameY, w, h: nameH });
    badge(f, out, c, inX + inW, nameY + (p ? 12 : 24));
    const nameW = inW - (p ? 60 : 130);
    out.push({ k: 'text', text: title, size: uxFitText(title, nameW, p ? 36 : 78, p ? 24 : 52, min).size, bold: true, color: 'cream', x: inX, y: nameY + (p ? 8 : 14), w: nameW, h: p ? 34 : 74 },
        { k: 'text', text: `${c.rarity}　${'★'.repeat(c.stars)}`, size: p ? 16 : 36, bold: true, color: 'hi', x: inX, y: nameY + (p ? 44 : 94), w: inW, h: p ? 26 : 56 });
    uxSay(f, out, { x, y: sayY, w, h: sayH }, c.name, c.line);
    if (osH) {
        const text = t('ui.drawres.heart', c.os);
        const fit = uxFitText(text, inW, osH - 6, p ? 15 : 32, min);
        out.push({ k: 'box', style: 'row', x, y: sayBottom - osH, w, h: osH },
            { k: 'text', text, size: fit.size, color: 'dim', wrap: true, valign: 'middle', x: inX, y: sayBottom - osH + 3, w: inW, h: osH - 6 });
    }
    if (single) { bottomButtons(f, out, v, { x, w, y: btnY, h: btnH }); return; }
    const bw = (w - gap) / 2;
    out.push({ k: 'button', name: 'BtnDrawPrev', action: 'step:-1', style: 'dark', icon: 'left', label: t('ui.drawres.prev'), size: p ? 17 : 38, x, y: btnY, w: bw, h: btnH },
        { k: 'button', name: 'BtnDrawNext', action: 'step:1', style: 'dark', icon: 'right', label: t('ui.drawres.next'), size: p ? 17 : 38, x: x + bw + gap, y: btnY, w: bw, h: btnH });
}

export function drawResultScreen(width: number, height: number, v: DrawResultInput, detail: number | null, t: DrawResultT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const out = uxBackdrop(f, BACKDROP, 0.4);
    if (detail === null) drawList(f, out, v); else drawDetail(f, out, v, detail, t);
    return { frame: f, items: out };
}
