// @spec-source → 日報與派人出去新畫面（PROG-2-12399），設計圖 橫式／直式 15～17
/**
 * DailyDispatchLayout — 派遣頁排版（純 TS）：橫屏左事右人，直屏上事下人。日報第一頁改用共用閱讀頁（DailyReading）。
 * Unity 對照：等同兩份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import type { DispatchJobView, DispatchPersonView } from './DailyDispatchModel';
import type { DailyDispatchT } from './DailyDispatchText';
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const DISPATCH_BG = 'life/scenes/gov_strategy';
/** 一次看得到幾位人選 */
export const DISPATCH_PEOPLE_PER_PAGE = 3;

export interface DispatchView {
    jobs: readonly DispatchJobView[];
    /** 選中的任務；空字串＝還沒選 */
    jobId: string;
    people: readonly DispatchPersonView[];
    personId: string;
    page: number;
    go: { label: string; sub: string } | null;
}

/** 任務列；直屏選了任務後高度變小，只留名稱與「看什麼能力」 */
function drawJobs(f: UxFrame, out: UxItem[], area: UxRect, view: DispatchView, t: DailyDispatchT): void {
    const p = f.portrait;
    const gap = p ? 7 : 12;
    const n = Math.max(1, view.jobs.length);
    const rowH = Math.min((area.h - gap * (n - 1)) / n, p ? 92 : 130);
    const pad = p ? 11 : 22;
    const small = p ? 13 : 29;
    view.jobs.forEach((job, i) => {
        const y = area.y + i * (rowH + gap);
        const on = job.id === view.jobId;
        const running = job.runningId !== '';
        const row = { x: area.x, y, w: area.w, h: rowH };
        if (running) out.push({ k: 'box', style: 'rowDone', ...row });
        else out.push({ k: 'button', name: `DispatchRow${i}`, action: `job:${job.id}`, style: on ? 'rowOn' : 'row', ...row });
        const head = running ? Math.min(p ? 50 : 92, rowH - 8) : 0;
        if (running) out.push({ k: 'head', id: job.runningId, faded: true, x: area.x + pad, y: y + (rowH - head) / 2, w: head, h: head });
        const tx = area.x + pad + (head ? head + (p ? 10 : 20) : 0);
        let right = area.x + area.w - pad;
        if (!running && view.jobId === '') {
            const label = t('ui.dispatch.choose');
            const bw = Math.ceil(uxTextWidth(label, p ? 15 : 32)) + (p ? 22 : 48);
            const bh = p ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
            right -= bw;
            out.push({ k: 'button', name: `BtnDispatchChoose${i}`, action: `job:${job.id}`, style: 'dark', label, size: p ? 15 : 32, x: right, y: y + (rowH - bh) / 2, w: bw, h: bh });
            right -= p ? 8 : 20;
        }
        if (p && !running && rowH >= 70) {
            // 直屏三行：名稱、時長與收穫、看什麼能力
            const y0 = y + (rowH - 64) / 2;
            out.push({ k: 'text', text: job.name, size: 16, bold: true, color: 'cream', x: tx, y: y0, w: right - tx, h: 24 });
            out.push({ k: 'text', text: job.brief, size: small, color: 'dim', x: tx, y: y0 + 24, w: right - tx, h: 20 });
            out.push({ k: 'text', text: job.side, size: small, color: 'dim', x: tx, y: y0 + 44, w: right - tx, h: 20 });
            return;
        }
        const sideW = Math.ceil(uxTextWidth(job.side, small)) + 2;
        out.push({ k: 'text', text: job.side, size: small, color: 'dim', align: 'right', x: right - sideW, y, w: sideW, h: rowH });
        const tw = right - sideW - (p ? 8 : 16) - tx;
        const half = Math.min(p ? 24 : 50, rowH / 2);
        out.push({ k: 'text', text: job.name, size: p ? 16 : 34, bold: true, color: running ? 'dim' : 'cream', x: tx, y: y + rowH / 2 - half, w: tw, h: half });
        out.push({ k: 'text', text: job.brief, size: small, color: 'dim', x: tx, y: y + rowH / 2, w: tw, h: Math.min(half, p ? 21 : 44) });
    });
}

function drawPeople(f: UxFrame, out: UxItem[], r: UxRect, view: DispatchView, t: DailyDispatchT): void {
    const p = f.portrait;
    const pad = p ? 12 : 26;
    const tap = p ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
    out.push({ k: 'box', style: 'panel', ...r });
    const x = r.x + pad;
    const w = r.w - pad * 2;
    const n = DISPATCH_PEOPLE_PER_PAGE;
    const pages = Math.max(1, Math.ceil(view.people.length / n));
    const page = Math.min(Math.max(0, view.page), pages - 1);
    const ty = r.y + (p ? 6 : 14);
    const arrow = p ? 52 : 110;
    const mid = p ? 62 : 140;
    const paging = pages > 1;
    out.push({ k: 'text', text: t('ui.dispatch.who'), size: p ? 17 : 38, bold: true, color: 'hi', x, y: ty, w: w - (paging ? arrow * 2 + mid : 0), h: tap });
    if (paging) {
        const ax = x + w - arrow;
        out.push({ k: 'button', name: 'BtnPeoplePrev', action: 'page:-1', style: 'dark', icon: 'left', disabled: page <= 0, x: ax - mid - arrow, y: ty, w: arrow, h: tap });
        out.push({ k: 'text', text: `${page + 1} / ${pages}`, size: p ? 14 : 30, color: 'cream', align: 'center', x: ax - mid, y: ty, w: mid, h: tap });
        out.push({ k: 'button', name: 'BtnPeopleNext', action: 'page:1', style: 'dark', icon: 'right', disabled: page >= pages - 1, x: ax, y: ty, w: arrow, h: tap });
    }
    const gap = p ? 8 : 12;
    const goH = p ? 62 : 120;
    const goY = r.y + r.h - (p ? 14 : 22) - goH;
    const top = ty + tap + (p ? 6 : 12);
    const areaH = goY - gap - top;
    if (view.people.length === 0) {
        out.push({ k: 'text', text: t('ui.dispatch.noOne'), size: p ? 15 : 32, color: 'cream', align: 'center', wrap: true, x, y: top, w, h: goY + goH - top });
        return;
    }
    const cellW = p ? (w - gap * (n - 1)) / n : w;
    const cellH = p ? areaH : Math.min(128, (areaH - gap * (n - 1)) / n);
    view.people.slice(page * n, (page + 1) * n).forEach((who, i) => {
        const on = who.id === view.personId;
        const cell = { x: p ? x + i * (cellW + gap) : x, y: p ? top : top + i * (cellH + gap), w: cellW, h: cellH };
        out.push({ k: 'button', name: `BtnPerson${i}`, action: `who:${who.id}`, style: on ? 'rowOn' : 'row', ...cell });
        if (p) {
            const head = Math.min(54, cell.h - 52);
            out.push({ k: 'head', id: who.id, x: cell.x + (cell.w - head) / 2, y: cell.y + 5, w: head, h: head });
            out.push({ k: 'text', text: who.name, size: 15, bold: true, color: 'cream', align: 'center', x: cell.x + 4, y: cell.y + cell.h - 45, w: cell.w - 8, h: 21 });
            out.push({ k: 'text', text: `${who.score}　${who.quality}`, size: 13, color: 'dim', align: 'center', x: cell.x + 2, y: cell.y + cell.h - 24, w: cell.w - 4, h: 20 });
            return;
        }
        const head = Math.min(92, cell.h - 16);
        out.push({ k: 'head', id: who.id, x: cell.x + 18, y: cell.y + (cell.h - head) / 2, w: head, h: head });
        const tx = cell.x + 18 + head + 20;
        const picked = on ? t('ui.dispatch.picked') : '';
        const pw = on ? Math.ceil(uxTextWidth(picked, 29)) + 2 : 0;
        const tw = cell.x + cell.w - 20 - pw - tx;
        const half = Math.min(48, cell.h / 2);
        out.push({ k: 'text', text: who.name, size: 34, bold: true, color: 'cream', x: tx, y: cell.y + cell.h / 2 - half, w: tw, h: half });
        out.push({ k: 'text', text: `${who.score}　${who.quality}`, size: 29, color: 'dim', x: tx, y: cell.y + cell.h / 2, w: tw, h: Math.min(44, half) });
        if (on) out.push({ k: 'text', text: picked, size: 29, color: 'hi', align: 'right', x: cell.x + cell.w - 20 - pw, y: cell.y, w: pw, h: cell.h });
    });
    if (view.go) out.push({ k: 'button', name: 'BtnDispatchGo', action: 'go', style: 'gold', label: view.go.label, sub: view.go.sub, size: p ? 18 : 38, x, y: goY, w, h: goH });
}

export function dispatchScreen(
    width: number, height: number, view: DispatchView & { back: string }, t: DailyDispatchT, insets?: UxInsets,
): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, DISPATCH_BG);
    const top = uxHeader(f, out, { back: view.back, backName: 'BtnDispatchBack', title: t('ui.daily.dispatch'), sub: t('ui.dispatch.sub') });
    const { x, y, w, h } = f.safe;
    const pad = p ? 12 : 28;
    const bottom = y + h;
    const area = { x: x + pad, y: top, w: w - pad * 2, h: bottom - top };
    if (!view.jobId) {
        const hintH = p ? 36 : 48;
        const hintY = bottom - (p ? 18 : 10) - hintH;
        drawJobs(f, out, { ...area, h: hintY - top }, view, t);
        out.push({ k: 'text', text: t('ui.dispatch.hint'), size: p ? 13 : 29, color: 'cream', align: 'center', x: area.x, y: hintY, w: area.w, h: hintH });
    } else if (p) {
        const sheetH = 254;
        drawJobs(f, out, { ...area, h: area.h - sheetH - 8 }, view, t);
        drawPeople(f, out, { x, y: bottom - sheetH, w, h: sheetH }, view, t);
    } else {
        const lw = Math.round((area.w - 28) * 0.56);
        drawJobs(f, out, { ...area, w: lw, h: area.h - 24 }, view, t);
        drawPeople(f, out, { x: area.x + lw + 28, y: top, w: area.w - 28 - lw, h: area.h - 24 }, view, t);
    }
    return { frame: f, items: out };
}
