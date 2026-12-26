// @spec-source → 季報信箱新畫面（PROG-2-12399），設計圖 橫式／直式 12～14
/**
 * MailboxLayout — 信箱排版（純 TS）：橫屏左邊列表、右邊當面說話；直屏先列表，點一封才打開。
 * 武將來信在橫屏若左右分欄連最小字級都放不下，就改整頁看信（列表隱藏，返回鈕回列表）。
 * Unity 對照：等同兩份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import type { MailItem } from './MailboxModel';
import { mailSummary, nextMail } from './MailboxModel';
import type { MailboxT } from './MailboxText';
import { porcelainMail } from './MailboxSkin';
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, uxPager, uxRows, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const MAIL_BG = 'life/scenes/gov_office';
export const NOTE_BG = 'life/scenes/gov_strategy';

export interface MailboxView {
    items: readonly MailItem[];
    /** 打開的那封；空字串＝沒打開 */
    openKey: string;
    page: number;
    /** 這次打開信箱後已經回過信（標題改說「還有幾封」） */
    answered: boolean;
    /** host 有給 onFind 才顯示武將來信的「去見一面」；沒給就只剩「知道了」 */
    findable?: boolean;
}

const listArea = (f: UxFrame, top: number): UxRect => {
    const { x, y, w, h } = f.safe;
    return f.portrait
        ? { x: x + 12, y: top, w: w - 24, h: y + h - 20 - 46 - top }
        : { x: x + 28, y: top, w: Math.round((w - 88) * 0.41), h: y + h - 28 - top };
};

function rowMetrics(f: UxFrame, area: UxRect, total: number): { rowH: number; gap: number; pagerH: number; perPage: number; pages: number } {
    const rowH = f.portrait ? 76 : 124;
    const gap = f.portrait ? 10 : 16;
    const pagerH = f.portrait ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
    return { rowH, gap, pagerH, ...uxRows(total, area.h, rowH, gap, pagerH) };
}

/** 內容區起點 y（標題列的高度；用空字串跑一次 uxHeader 取回傳值，不畫出來） */
function contentTop(f: UxFrame): number {
    return uxHeader(f, [], { back: '', backName: '', title: '', sub: '' });
}

/** 橫屏分欄時，信件要放的右半邊 */
function splitPane(f: UxFrame, top: number): UxRect {
    const { x, y, w, h } = f.safe;
    const area = listArea(f, top);
    const rx = area.x + area.w + 32;
    return { x: rx, y: top, w: x + w - 28 - rx, h: y + h - 28 - top };
}

/** 整頁看信時的區域 */
function fullPane(f: UxFrame, top: number): UxRect {
    const { x, y, w, h } = f.safe;
    return { x: x + 14, y: top, w: w - 28, h: y + h - 20 - top };
}

/** 打開的信要占的區域：扣掉下方按鈕列 */
function openStage(f: UxFrame, area: UxRect): UxRect {
    const btnH = f.portrait ? 60 : 112;
    const gap = f.portrait ? 14 : 22;
    return { x: area.x, y: area.y, w: area.w, h: area.h - btnH - gap };
}

/** 信紙排版：字級由 uxFitText 決定；fit.fits 為 false 表示最小字級也放不下 */
function paperOf(f: UxFrame, stage: UxRect, m: MailItem, alone: boolean) {
    const p = f.portrait;
    const letter = m.type !== 'note';
    const margin = p ? 12 : 32;
    const padX = p ? 16 : 34;
    const padY = p ? 12 : 24;
    const titleH = p ? 32 : 62;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const px = !p && letter ? stage.x + stage.w * (alone ? 0.22 : 0.45) : stage.x + margin;
    const pw = stage.x + stage.w - margin - px;
    const maxBody = stage.h * (p && letter ? 0.6 : 1) - margin * 2 - padY * 2 - titleH;
    const fit = uxFitText(m.body, pw - padX * 2, maxBody, p ? 18 : 38, min);
    return { margin, padX, padY, titleH, px, pw, fit, paperH: fit.height + padY * 2 + titleH };
}

/**
 * 這封信要不要整頁看（列表隱藏、返回鈕回列表）。
 * 直屏一律整頁；橫屏只有武將來信會：分欄時連最小字級都放不下信紙才整頁。其他信橫屏一律分欄。
 * 信箱畫面與 MindRequestPanel 的返回、知道了都用這一個判斷。
 */
export function mailboxAlone(width: number, height: number, insets: UxInsets | undefined, item: MailItem | null | undefined): boolean {
    if (!item) return false;
    const f = uxFrame(width, height, insets);
    if (f.portrait) return true;
    if (item.type !== 'life') return false;
    return !paperOf(f, openStage(f, splitPane(f, contentTop(f))), item, false).fit.fits;
}

export function mailPageOf(width: number, height: number, insets: UxInsets | undefined, items: readonly MailItem[], key: string): number {
    const f = uxFrame(width, height, insets);
    const top = f.safe.y + (f.portrait ? 70 : 146);
    return Math.max(0, Math.floor(items.findIndex((m) => m.key === key) / rowMetrics(f, listArea(f, top), items.length).perPage));
}

function drawList(f: UxFrame, out: UxItem[], area: UxRect, view: MailboxView): void {
    const p = f.portrait;
    const { rowH, gap, pagerH, perPage, pages } = rowMetrics(f, area, view.items.length);
    const page = Math.min(Math.max(0, view.page), pages - 1);
    const head = p ? 50 : 92;
    const pad = p ? 11 : 20;
    const tagSize = p ? 13 : 29;
    view.items.slice(page * perPage, (page + 1) * perPage).forEach((m, i) => {
        const y = area.y + i * (rowH + gap);
        const on = m.key === view.openKey;
        out.push({ k: 'button', name: `MailRow-${i}`, action: `open:${m.key}`, style: on ? 'rowOn' : m.done ? 'rowDone' : 'row', x: area.x, y, w: area.w, h: rowH });
        const hr = { x: area.x + pad, y: y + (rowH - head) / 2, w: head, h: head };
        if (m.type !== 'note') out.push({ k: 'head', id: m.generalId, faded: m.done, ...hr });
        else out.push({ k: 'image', path: NOTE_BG, bright: 1, framed: true, ...hr });
        const tagW = m.tag ? Math.ceil(uxTextWidth(m.tag, tagSize)) + (p ? 16 : 30) : 0;
        const tx = hr.x + head + (p ? 10 : 20);
        const tw = area.x + area.w - pad - tx - (tagW ? tagW + (p ? 6 : 12) : 0);
        out.push({ k: 'text', text: m.title, size: p ? 16 : 34, bold: true, color: m.done ? 'dim' : 'cream', x: tx, y: y + rowH / 2 - (p ? 25 : 48), w: tw, h: p ? 25 : 48 });
        out.push({ k: 'text', text: m.sub, size: p ? 13 : 29, color: 'dim', x: tx, y: y + rowH / 2, w: tw, h: p ? 22 : 44 });
        if (tagW) {
            const th = p ? 22 : 46;
            const tr = { x: area.x + area.w - pad - tagW, y: y + (rowH - th) / 2, w: tagW, h: th };
            out.push({ k: 'box', style: 'tag', ...tr });
            out.push({ k: 'text', text: m.tag, size: tagSize, bold: true, color: 'cream', align: 'center', ...tr });
        }
    });
    if (pages > 1) uxPager(f, out, { x: area.x, y: area.y + area.h - pagerH, w: area.w, h: pagerH }, page, pages, 'MailPage');
}

/** 上半是武將站在面前說話，下半是按鈕。alone 為整頁看信（直屏一律整頁；橫屏只有來信放不下時） */
function drawOpen(f: UxFrame, out: UxItem[], area: UxRect, m: MailItem, next: MailItem | null, t: MailboxT, findable: boolean, alone: boolean): void {
    const p = f.portrait;
    const btnH = p ? 60 : 112;
    const stage = openStage(f, area);
    const letter = m.type !== 'note';
    const ph = p ? Math.min(560, stage.h * 1.02) : alone ? Math.min(stage.h * 1.02, stage.w * 0.3) : 900;
    // 整頁橫屏：立繪擠在左邊兩成寬，紙從 22% 開始，不蓋到臉
    const portraitX = p ? stage.x + (stage.w - ph * 2 / 3) / 2 : alone ? stage.x + (stage.w * 0.2 - ph * 2 / 3) / 2 : stage.x + stage.w * 0.24 - ph / 3;
    out.push({
        k: 'image', path: letter ? MAIL_BG : NOTE_BG, bright: letter ? 0.75 : 0.85, framed: true, ...stage,
        ...(letter ? { portrait: { id: m.generalId, w: ph * 2 / 3, h: ph, x: portraitX, y: stage.y + (p ? 10 : 14) } } : {}),
    });

    // 說話的紙：高度跟著字數長，字太多才縮小
    const { margin, padX, padY, titleH, px, pw, fit, paperH } = paperOf(f, stage, m, alone);
    const py = p ? stage.y + stage.h - margin - paperH : stage.y + Math.max(margin, Math.min(letter ? 60 : 999, (stage.h - paperH) / 2));
    out.push({ k: 'box', style: 'paper', x: px, y: py, w: pw, h: paperH });
    const nameSize = p ? 22 : 44;
    const nameW = Math.min(uxTextWidth(m.title, nameSize) + nameSize * 0.5, (pw - padX * 2) * 0.62);
    out.push({ k: 'text', text: m.title, size: nameSize, bold: true, color: 'ink', x: px + padX, y: py + padY, w: nameW, h: titleH });
    out.push({ k: 'text', text: m.kindLine, size: p ? 14 : 30, color: 'brown', x: px + padX + nameW, y: py + padY + (p ? 3 : 5), w: pw - padX * 2 - nameW, h: titleH - 6 });
    out.push({ k: 'text', text: m.body, size: fit.size, color: 'ink', wrap: true, valign: 'top', x: px + padX, y: py + padY + titleH, w: pw - padX * 2, h: fit.height });

    const buttons: Array<{ name: string; action: string; label: string; gold: boolean }> = [];
    if (m.pending) {
        for (const b of m.buttons) {
            buttons.push({ name: `BtnMindReply-0-${b.accept ? 'yes' : 'no'}`, action: `reply:${b.accept ? 1 : 0}`, label: b.label, gold: b.accept || m.buttons.length === 1 });
        }
    } else if (m.type === 'life') {
        // 武將來信：「去見一面」是主按鈕（沒有 onFind 就不出現）；「知道了」回列表或下一封
        buttons.push({ name: 'BtnLifeLetterAck-0', action: 'ack', label: t('ui.season_digest.btn_ack'), gold: !findable });
        if (findable) buttons.push({ name: 'BtnLifeLetterFind-0', action: 'go', label: t('ui.mailbox.btn.find'), gold: true });
    } else if (letter) {
        buttons.push(next
            ? { name: 'BtnMailNext', action: `open:${next.key}`, label: t('ui.mailbox.next', next.title), gold: true }
            : { name: 'BtnMailDone', action: 'back', label: t(p ? 'ui.mailbox.back' : 'life.panel.backToLobby'), gold: true });
    } else {
        buttons.push({ name: 'BtnDigestAck-0', action: 'ack', label: t('ui.season_digest.btn_ack'), gold: !m.canOpen });
        if (m.canOpen) buttons.push({ name: 'BtnDigestOpen-0', action: 'go', label: t(/^(report|news|arrears)-/.test(m.id) ? 'ui.season_digest.btn_full' : 'ui.season_digest.btn_open'), gold: true });
    }
    const bgap = p ? 10 : 20;
    const unit = (area.w - bgap * (buttons.length - 1)) / buttons.reduce((n, b) => n + (b.gold ? 1.4 : 1), 0);
    let x = area.x;
    for (const b of buttons) {
        const w = unit * (b.gold ? 1.4 : 1);
        out.push({ k: 'button', name: b.name, action: b.action, style: b.gold ? 'gold' : 'dark', label: b.label, size: p ? 19 : 40, x, y: area.y + area.h - btnH, w, h: btnH });
        x += w + bgap;
    }
}

export function mailboxScreen(width: number, height: number, view: MailboxView, t: MailboxT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const screen = mailboxDraft(width, height, view, t, insets);
    return { frame: screen.frame, items: porcelainMail(screen.items) };
}

function mailboxDraft(width: number, height: number, view: MailboxView, t: MailboxT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, MAIL_BG);
    const open = view.items.find((m) => m.key === view.openKey) ?? null;
    const alone = mailboxAlone(width, height, insets, open);
    const top = uxHeader(f, out, {
        back: t(alone ? 'ui.mailbox.back' : 'life.panel.backToLobby'), backName: alone ? 'BtnMailBack' : 'BtnMindClose',
        title: t('ui.season_digest.mailbox_title'), sub: mailSummary(view.items, view.answered, t),
    });
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    if (view.items.length === 0) {
        out.push({ k: 'text', text: t('ui.mailbox.empty'), size: p ? 18 : 40, color: 'cream', align: 'center', wrap: true, x: x + (p ? 20 : 60), y: top, w: w - (p ? 40 : 120), h: bottom - top - 20 });
        return { frame: f, items: out };
    }
    if (alone) {
        drawOpen(f, out, fullPane(f, top), open!, nextMail(view.items, open!.key), t, !!view.findable, true);
        return { frame: f, items: out };
    }
    const area = listArea(f, top);
    drawList(f, out, area, view);
    if (p) {
        out.push({ k: 'text', text: t('ui.mailbox.hint'), size: 13, color: 'dim', align: 'center', wrap: true, x: x + 12, y: bottom - 20 - 40, w: w - 24, h: 40 });
        return { frame: f, items: out };
    }
    const right = splitPane(f, top);
    if (open) drawOpen(f, out, right, open, nextMail(view.items, open.key), t, !!view.findable, false);
    else out.push({ k: 'text', text: t('ui.mailbox.pick'), size: 36, color: 'dim', align: 'center', ...right });
    return { frame: f, items: out };
}

/**
 * 畫布上的框（frame 單位、左上原點）換成節點座標：畫布中心原點、x／y 是左下角、y 向上。
 * 與 UxPainter._place 同一公式：節點位置 = (x + w/2 - F.w/2, F.h/2 - y - h/2)，painter 節點以 scale 縮放。
 */
export function mailboxNodeRect(f: UxFrame, r: UxRect): UxRect {
    return { x: f.scale * (r.x - f.w / 2), y: f.scale * (f.h / 2 - r.y - r.h), w: f.scale * r.w, h: f.scale * r.h };
}

const OCCUPYING_BUTTON = /^(BtnMail|BtnMind|BtnLifeLetter|BtnDigest)/;

/** 信箱面板佔住的按鈕（關閉／返回、底部主要按鈕），節點座標；不含列表列 MailRow */
export function mailboxOccupiedRects(f: UxFrame, items: readonly UxItem[]): UxRect[] {
    return items.flatMap((d) => (d.k === 'button' && OCCUPYING_BUTTON.test(d.name) ? [mailboxNodeRect(f, d)] : []));
}
