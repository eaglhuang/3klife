// @spec-source → 年終典禮三頁（PROG-2-12406），設計圖 橫式／直式 01～03
/**
 * YearEndLayout — 回顧、頒獎、抽籤三頁排版（純 TS）：由下往上排按鈕與阿米的話，剩下的空間給人物。
 * Unity 對照：等同三份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import type { YearEndLot, YearEndView } from './YearEndModel';
import type { YearEndT } from './YearEndText';

export const YEAR_END_BG = 'life/scenes/gov_dais';

type Screen = { frame: UxFrame; items: UxItem[] };

/** 人物立繪（2:3），cx 為中線、bottom 為腳底 */
function hero(id: string, cx: number, bottom: number, h: number): UxItem {
    const r = { x: cx - h / 3, y: bottom - h, w: h * 2 / 3, h };
    return { k: 'image', path: '', bright: 1, ...r, portrait: { id, ...r } };
}

/** 某個人說一句話的紙卡 */
function drawSay(f: UxFrame, out: UxItem[], r: UxRect, name: string, text: string): void {
    const p = f.portrait;
    const padX = p ? 14 : 30;
    const nameH = p ? 22 : 44;
    const fit = uxFitText(text, r.w - padX * 2, r.h - nameH - (p ? 12 : 20), p ? 15 : 34, p ? UX_MIN.portrait.font : UX_MIN.landscape.font);
    const y = r.y + (r.h - nameH - fit.height) / 2;
    out.push({ k: 'box', style: 'paper', ...r });
    out.push({ k: 'text', text: name, size: p ? 15 : 32, bold: true, color: 'brown', x: r.x + padX, y, w: r.w - padX * 2, h: nameH });
    out.push({ k: 'text', text, size: fit.size, color: 'ink', wrap: true, valign: 'top', x: r.x + padX, y: y + nameH, w: r.w - padX * 2, h: fit.height });
}

function start(width: number, height: number, sub: string, bright: number, t: YearEndT, insets?: UxInsets): Screen & { top: number } {
    const frame = uxFrame(width, height, insets);
    const items = uxBackdrop(frame, YEAR_END_BG, bright);
    const top = uxHeader(frame, items, { back: t('ui.ceremony.skip'), backName: 'BtnYearEndSkip', title: t('ui.yearEnd.title'), sub });
    return { frame, items, top };
}

function next(out: UxItem[], r: UxRect, label: string, portrait: boolean): void {
    out.push({ k: 'button', name: 'BtnYearEndNext', action: 'next', style: 'gold', label, size: portrait ? 20 : 42, ...r });
}

export function reviewScreen(width: number, height: number, view: YearEndView, hasLot: boolean, t: YearEndT, insets?: UxInsets): Screen {
    const { frame: f, items: out, top } = start(width, height, t('ui.yearEnd.review.sub'), 0.62, t, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const gap = p ? 8 : 16;
    const btnH = p ? 58 : 116;
    const col = p ? { x: x + 12, w: w - 24 } : { x: x + w * 0.375, w: w * 0.625 - 50 };
    const btnW = p ? col.w : 430;
    const sayH = p ? 86 : 190;
    const btnY = bottom - (p ? 20 : 40) - btnH;
    const sayY = p ? btnY - 14 - sayH : btnY + btnH - sayH;
    const rowH = p ? 74 : Math.min(150, (sayY - 24 - top - gap * 2) / 3);
    const rowsY = p ? sayY - 12 - rowH * 3 - gap * 2 : top + Math.max(0, (sayY - 24 - top - rowH * 3 - gap * 2) / 2);

    if (view.heroId) {
        // 直屏半身站在列表後面；橫屏全身站左邊
        const size = p ? (rowsY - top) * 1.6 : Math.min(bottom - top + 110, w * 0.6);
        out.push(hero(view.heroId, p ? x + w / 2 : x + w * 0.19, p ? top + size : top + size, size));
    }
    view.rows.forEach((row, i) => {
        const ry = rowsY + i * (rowH + gap);
        const pad = p ? 8 : 20;
        const icon = Math.min(p ? 60 : 118, rowH - 8);
        const numW = p ? 116 : 290;
        const tx = col.x + pad + icon + (p ? 10 : 24);
        const numX = col.x + col.w - (p ? 12 : 30) - numW;
        const half = p ? 24 : 54;
        out.push({ k: 'box', style: 'row', x: col.x, y: ry, w: col.w, h: rowH });
        out.push({ k: 'image', path: row.icon, bright: 1, x: col.x + pad, y: ry + (rowH - icon) / 2, w: icon, h: icon });
        out.push({ k: 'text', text: row.name, size: p ? 17 : 38, bold: true, color: 'cream', x: tx, y: ry + rowH / 2 - half, w: numX - tx - 4, h: half });
        out.push({ k: 'text', text: row.note, size: p ? 13 : 29, color: 'dim', x: tx, y: ry + rowH / 2 + 2, w: numX - tx - 4, h: p ? 21 : 44 });
        out.push({ k: 'text', text: row.num, size: p ? 24 : 54, bold: true, color: 'hi', align: 'right', x: numX, y: ry, w: numW, h: rowH });
    });
    drawSay(f, out, { x: col.x, y: sayY, w: p ? col.w : col.w - btnW - 30, h: sayH }, t('ui.guide.name'), view.say);
    next(out, { x: col.x + col.w - btnW, y: btnY, w: btnW, h: btnH }, t(view.awards.length > 0 ? 'ui.yearEnd.toAwards' : afterAwards(hasLot)), p);
    return { frame: f, items: out };
}

/** 沒有籤可抽時，頒獎（或回顧）就是最後一頁 */
const afterAwards = (hasLot: boolean): 'ui.yearEnd.toLot' | 'UI_DAILY_REPORT_CLOSE' => (hasLot ? 'ui.yearEnd.toLot' : 'UI_DAILY_REPORT_CLOSE');

/** 主角站中間：一位、兩位、三位的左右順序 */
const STAGE: ReadonlyArray<readonly number[]> = [[], [0], [0, 1], [1, 0, 2]];

export function awardsScreen(width: number, height: number, view: YearEndView, hasLot: boolean, t: YearEndT, insets?: UxInsets): Screen {
    const { frame: f, items: out, top } = start(width, height, t('ui.yearEnd.awards.sub'), 0.7, t, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const pad = p ? 10 : 50;
    const gap = p ? 7 : 24;
    const btnH = p ? 58 : 116;
    const btnY = y + h - (p ? 20 : 32) - btnH;
    const sayH = p ? 92 : 176;
    const sayY = p ? btnY - 14 - sayH : btnY + btnH - sayH;
    const cardH = p ? 106 : 160;
    const cardY = sayY - (p ? 14 : 22) - cardH;
    const order = STAGE[Math.min(3, view.awards.length)];
    const n = order.length;
    // 人少時名牌不拉滿整排
    const cellW = Math.min((w - pad * 2 - gap * (n - 1)) / Math.max(1, n), p ? 200 : 600);
    const left = x + (w - cellW * n - gap * (n - 1)) / 2;
    const main = p ? Math.min(cardY - top + 10, 520) : Math.min((cardY - top) * 2, sayY + sayH - top);
    const cells = order.map((at, i) => ({ award: view.awards[at], main: at === 0, x: left + i * (cellW + gap) }));
    for (const cell of [...cells].sort((a, b) => Number(a.main) - Number(b.main))) {
        const size = cell.main ? main : main * (p ? 0.74 : 0.94);
        out.push(hero(cell.award.id, cell.x + cellW / 2, top + main, size));
    }
    // 橫屏人物放大到腰上，下半身用底帶遮住
    if (!p) out.push({ k: 'box', style: 'panel', x: -30, y: cardY + cardH / 2, w: f.w + 60, h: f.h - cardY });
    for (const cell of cells) {
        const { award } = cell;
        const inner = { x: cell.x + (p ? 4 : 14), w: cellW - (p ? 8 : 28) };
        const line = p ? 28 : 48;
        const y0 = cardY + (cardH - line * 3) / 2;
        out.push({ k: 'box', style: cell.main ? 'rowOn' : 'row', x: cell.x, y: cardY, w: cellW, h: cardH });
        out.push({ k: 'text', text: award.title, size: p ? 16 : 36, bold: true, color: 'hi', align: 'center', ...inner, y: y0, h: line });
        out.push({ k: 'text', text: award.person, size: p ? 18 : 38, bold: true, color: 'cream', align: 'center', ...inner, y: y0 + line, h: line });
        out.push({ k: 'text', text: award.num, size: p ? 13 : 30, color: 'dim', align: 'center', ...inner, y: y0 + line * 2, h: line });
    }
    const btnW = p ? w - 24 : 460;
    const sx = x + (p ? 12 : pad);
    drawSay(f, out, { x: sx, y: sayY, w: p ? btnW : w - pad * 2 - btnW - 30, h: sayH }, view.awards[0]?.person ?? '', view.thanks);
    next(out, { x: p ? sx : x + w - pad - btnW, y: btnY, w: btnW, h: btnH }, t(afterAwards(hasLot)), p);
    return { frame: f, items: out };
}

const isCjk = (text: string): boolean => /[぀-鿿]/.test(text);

/** 竹籤：紅頭寫等級、籤面直書兩句（第一句在右）；外文沒有直書，改橫排 */
function drawStick(f: UxFrame, out: UxItem[], r: UxRect, lot: YearEndLot): void {
    const headH = r.h * 0.2;
    out.push({ k: 'box', style: 'stickHead', x: r.x, y: r.y, w: r.w, h: headH + r.w / 2 });
    out.push({ k: 'box', style: 'stick', x: r.x, y: r.y + headH, w: r.w, h: r.h - headH });
    const min = f.portrait ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const vertical = (text: string): string => (isCjk(text) ? [...text].join('\n') : text);
    const grade = vertical(lot.grade);
    const gradeFit = uxFitText(grade, r.w - 8, headH * 0.86, Math.round(r.w * 0.36), min);
    out.push({ k: 'text', text: grade, size: gradeFit.size, bold: true, color: 'cream', align: 'center', wrap: true, x: r.x + 4, y: r.y + (headH - gradeFit.height) / 2 + headH * 0.04, w: r.w - 8, h: gradeFit.height });
    const body = { y: r.y + headH + r.h * 0.03, h: r.h * 0.74 };
    if (!lot.poem.every(isCjk)) {
        const text = lot.poem.join('\n');
        const fit = uxFitText(text, r.w - 8, body.h, Math.round(r.w * 0.2), min);
        out.push({ k: 'text', text, size: fit.size, bold: true, color: 'ink', align: 'center', wrap: true, x: r.x + 4, y: body.y, w: r.w - 8, h: body.h });
        return;
    }
    const n = lot.poem.length;
    const colW = (r.w - 8) / n;
    lot.poem.forEach((line, i) => {
        // 第二句往下錯開一點，像真的籤詩
        const drop = i * body.h * 0.14;
        const fit = uxFitText(vertical(line), colW, body.h * (n > 1 ? 0.86 : 1), Math.round(Math.min(colW * 0.9, r.w * 0.42)), min);
        out.push({ k: 'text', text: vertical(line), size: fit.size, bold: true, color: 'ink', align: 'center', wrap: true, valign: 'top', x: r.x + 4 + colW * (n - 1 - i), y: body.y + drop, w: colW, h: fit.height });
    });
}

/** 籤筒（方框拼的；正式圖到了再換） */
function drawTube(f: UxFrame, out: UxItem[], r: UxRect, label: string): void {
    const stickW = r.w * 0.13;
    const tubeY = r.y + r.h * 0.42;
    const tubeH = r.y + r.h - tubeY;
    [0.22, 0.08, 0, 0.05, 0.16].forEach((drop, i) => {
        const sx = r.x + r.w * (0.12 + i * 0.158);
        const sy = r.y + r.h * drop;
        out.push({ k: 'box', style: 'stickHead', x: sx, y: sy, w: stickW, h: r.h * 0.2 });
        out.push({ k: 'box', style: 'stick', x: sx, y: sy + r.h * 0.1, w: stickW, h: tubeY - sy });
    });
    out.push({ k: 'box', style: 'tube', x: r.x, y: tubeY, w: r.w, h: tubeH });
    for (const at of [0.06, 0.86]) out.push({ k: 'box', style: 'tubeBand', x: r.x, y: tubeY + tubeH * at, w: r.w, h: tubeH * 0.08 });
    const tag = { x: r.x + r.w * 0.31, y: tubeY + tubeH * 0.22, w: r.w * 0.38, h: tubeH * 0.56 };
    const text = isCjk(label) ? [...label].join('\n') : label;
    const min = f.portrait ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const fit = uxFitText(text, tag.w, tag.h, Math.round(tag.w * 0.56), min);
    out.push({ k: 'box', style: 'tag', ...tag });
    out.push({ k: 'text', text, size: fit.size, bold: true, color: 'cream', align: 'center', wrap: true, ...tag });
}

export function lotScreen(width: number, height: number, lot: YearEndLot, t: YearEndT, insets?: UxInsets): Screen {
    const { frame: f, items: out, top } = start(width, height, t('ui.yearEnd.toLot'), 0.38, t, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const col = p ? { x: x + 12, w: w - 24 } : { x: x + w * 0.485, w: w * 0.515 - 70 };
    const btnH = p ? 58 : 116;
    const btnY = bottom - (p ? 20 : 60) - btnH;
    const noteH = p ? 24 : 50;
    const sayH = p ? 92 : 220;
    const gotH = p ? 34 : 84;
    const gap = p ? 8 : 28;
    const block = gotH + sayH + noteH + gap * 2;
    const colY = p ? btnY - 12 - block : top + Math.max(0, (btnY - 24 - top - block) / 2);
    const artBottom = p ? colY - 10 : bottom - 30;
    const stickH = Math.min(artBottom - top, p ? 460 : 735);
    const stickW = stickH * 0.235;
    const tubeH = stickH * 0.62;
    const tubeW = tubeH * 0.5;
    const artGap = p ? 34 : 70;
    const artW = tubeW + artGap + stickW;
    const artX = p ? x + (w - artW) / 2 : x + Math.max(30, (col.x - x - artW) / 2);
    const artY = p ? top + (artBottom - top - stickH) / 2 : artBottom - stickH - Math.max(0, (artBottom - top - stickH) / 2);
    drawTube(f, out, { x: artX, y: artY + stickH - tubeH, w: tubeW, h: tubeH }, t('ui.yearEnd.lot.tube'));
    drawStick(f, out, { x: artX + tubeW + artGap, y: artY, w: stickW, h: stickH }, lot);
    out.push({ k: 'text', text: t('ui.yearEnd.lot.got', lot.grade), size: p ? 24 : 60, bold: true, color: 'hi', align: p ? 'center' : 'left', x: col.x, y: colY, w: col.w, h: gotH });
    drawSay(f, out, { x: col.x, y: colY + gotH + gap, w: col.w, h: sayH }, t('ui.guide.name'), lot.say);
    out.push({ k: 'text', text: t('ui.yearEnd.lot.note'), size: p ? 13 : 30, color: 'dim', align: p ? 'center' : 'left', x: col.x, y: colY + gotH + sayH + gap * 2, w: col.w, h: noteH });
    next(out, { x: col.x, y: btnY, w: col.w, h: btnH }, t('ui.yearEnd.lot.keep'), p);
    return { frame: f, items: out };
}
