// @spec-source → 日報與派人出去新畫面（PROG-2-12399），設計圖 橫式／直式 15～17
/**
 * DailyDispatchLayout — 日報與派遣排版（純 TS）：橫屏左事右人，直屏上事下人。
 * Unity 對照：等同兩份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import type { DailyView, DispatchJobView, DispatchPersonView } from './DailyDispatchModel';
import type { DailyDispatchT } from './DailyDispatchText';
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const DAILY_BG = 'life/scenes/gov_hall';
export const DISPATCH_BG = 'life/scenes/gov_strategy';
/** 一次看得到幾位人選 */
export const DISPATCH_PEOPLE_PER_PAGE = 3;

interface PaperLine { head: string | null; name: string; text: string }

/** 一張紙：標題加幾則，平均分配高度；字太多才縮小 */
function drawPaper(f: UxFrame, out: UxItem[], r: UxRect, title: string, lines: readonly PaperLine[]): void {
    const p = f.portrait;
    const padX = p ? 14 : 34;
    const padY = p ? 8 : 16;
    const titleH = p ? 28 : 56;
    out.push({ k: 'box', style: 'paper', ...r });
    out.push({ k: 'text', text: title, size: p ? 18 : 40, bold: true, color: 'ink', x: r.x + padX, y: r.y + padY, w: r.w - padX * 2, h: titleH });
    const top = r.y + padY + titleH;
    const each = Math.min((r.h - padY * 2 - titleH) / Math.max(1, lines.length), p ? 130 : 240);
    const head = Math.min(p ? 52 : 100, each - (p ? 6 : 12));
    lines.forEach((line, i) => {
        const y = top + each * i;
        if (i > 0) out.push({ k: 'box', style: 'line', x: r.x + padX, y, w: r.w - padX * 2, h: p ? 1 : 2 });
        if (line.head !== null) out.push({ k: 'head', id: line.head, x: r.x + padX, y: y + (each - head) / 2, w: head, h: head });
        const x = r.x + padX + (line.head !== null ? head + (p ? 11 : 22) : 0);
        const w = r.x + r.w - padX - x;
        const nameH = line.name ? (p ? 21 : 46) : 0;
        const fit = uxFitText(line.text, w, each - nameH - (p ? 6 : 10), p ? 15 : 32, p ? UX_MIN.portrait.font : UX_MIN.landscape.font);
        const ty = y + (each - nameH - fit.height) / 2;
        if (line.name) out.push({ k: 'text', text: line.name, size: p ? 15 : 34, bold: true, color: 'ink', x, y: ty, w, h: nameH });
        out.push({ k: 'text', text: line.text, size: fit.size, color: 'ink', wrap: true, valign: 'top', x, y: ty + nameH, w, h: fit.height });
    });
}

export function dailyScreen(width: number, height: number, view: DailyView, t: DailyDispatchT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, DAILY_BG);
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnDailyBack', title: t('UI_DAILY_REPORT_NEWS_HEADER'), sub: t('ui.mailbox.note.dailySub') });
    const { x, y, w, h } = f.safe;
    const pad = p ? 12 : 28;
    const gap = p ? 11 : 24;
    const btnH = p ? 62 : 106;
    const btnY = y + h - (p ? 18 : 20) - btnH;
    // 消息超過一頁才有翻頁鈕。高度很緊（不然長句放不下）：直屏放在頁首右側、標題讓位，橫屏擠進底下那排按鈕
    const pager = view.pages > 1;
    const bottom = btnY - (p ? 14 : 16);
    const body = { x: x + pad, y: top, w: w - pad * 2, h: bottom - top };
    const arrowW = p ? UX_MIN.portrait.tap : btnH;
    const numW = p ? 44 : 110;
    const pagerW = arrowW * 2 + numW;
    const drawPager = (px: number, py: number, ph: number): void => {
        out.push({ k: 'button', name: 'BtnDailyPrev', action: 'news:-1', style: 'dark', label: '‹', size: p ? 22 : 44, disabled: view.page <= 0, x: px, y: py, w: arrowW, h: ph });
        out.push({ k: 'text', text: `${view.page + 1}/${view.pages}`, size: p ? 16 : 34, color: 'cream', align: 'center', x: px + arrowW, y: py, w: numW, h: ph });
        out.push({ k: 'button', name: 'BtnDailyNext', action: 'news:1', style: 'dark', label: '›', size: p ? 22 : 44, disabled: view.page >= view.pages - 1, x: px + arrowW + numW, y: py, w: arrowW, h: ph });
    };
    if (pager && p) {
        const px = x + w - 8 - pagerW;
        for (const item of out) {
            if (item.k === 'text' && item.y < top && item.x + item.w > px - 8) item.w = px - 8 - item.x;
        }
        drawPager(px, y + (top - y - UX_MIN.portrait.tap) / 2, UX_MIN.portrait.tap);
    }
    const papers: Array<{ title: string; lines: PaperLine[]; weight: number }> = [];
    if (view.news.length > 0) {
        papers.push({ title: t('ui.daily.news'), lines: view.news.map((n) => ({ head: n.generalId || null, name: n.name, text: n.text })), weight: p ? 1 + view.news.length : 1.5 });
    }
    if (view.night.length > 0) {
        papers.push({ title: t('ui.daily.night'), lines: view.night.map((text) => ({ head: null, name: '', text })), weight: p ? 1 + view.night.length * 0.7 : 1 });
    }
    if (papers.length === 0) out.push({ k: 'text', text: t('ui.daily.none'), size: p ? 18 : 40, color: 'cream', align: 'center', ...body });
    const total = papers.reduce((n, paper) => n + paper.weight, 0);
    const span = (p ? body.h : body.w) - gap * (papers.length - 1);
    let at = p ? body.y : body.x;
    for (const paper of papers) {
        const size = span * paper.weight / total;
        drawPaper(f, out, p ? { x: body.x, y: at, w: body.w, h: size } : { x: at, y: body.y, w: size, h: body.h }, paper.title, paper.lines);
        at += size + gap;
    }

    const buttons = [
        { name: 'btnClose', action: 'back', label: t('UI_DAILY_REPORT_CLOSE'), grow: 1 },
        ...(view.revenge ? [{ name: 'btnRevenge', action: 'revenge', label: t('ui.daily.revenge'), grow: 1 }] : []),
        { name: 'btnOpenJournalHub', action: 'jobs', label: t('ui.daily.dispatch'), grow: 1.4 },
    ];
    const side = pager && !p ? pagerW + gap : 0;
    if (side) drawPager(body.x, btnY, btnH);
    const unit = (body.w - side - gap * (buttons.length - 1)) / buttons.reduce((n, b) => n + b.grow, 0);
    let bx = body.x + side;
    for (const b of buttons) {
        const bw = unit * b.grow;
        out.push({ k: 'button', name: b.name, action: b.action, style: b.action === 'jobs' ? 'gold' : 'dark', label: b.label, size: p ? 18 : 40, x: bx, y: btnY, w: bw, h: btnH });
        bx += bw + gap;
    }
    return { frame: f, items: out };
}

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
