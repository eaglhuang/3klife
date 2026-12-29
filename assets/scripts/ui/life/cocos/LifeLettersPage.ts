/**
 * LifeLettersPage — 武將來信（LINE 式）：一排頭像（未讀紅點）＋該武將的對話泡泡（新的在下）。
 * 資料與排版在 ../LifeChatModel，這裡只畫與接點擊。頭像框要換圖時改 avatar()。
 */
import { Color, Graphics, Node, resources, Texture2D } from 'cc';
import {
    buildThreads, chatWindowStart, layoutLifeChat, LETTER_GIFT_SILVER, letterReplyOf, sortThreads, textLines,
    type LetterReply, type LetterReplyResult, type LifeChatBubble, type LifeChatLines, type LifeChatReadMemory, type LifeChatSource,
    type LifeChatThread, type LifeLetterReplies,
} from '../LifeChatModel';
import type { Rect } from '../LifeFindButtonLayout';
import { pickPortraitPath } from '../LifeActorHead';
import { letterItem, type MailItem } from '../../coreux/MailboxModel';
import { mailboxText, type MailboxT } from '../../coreux/MailboxText';
import { newUiNode, onTapButton, placeBox } from './LifeUiKit';
import { LifePageBase, C_CARD, C_EDGE, C_PICK, C_PICK_EDGE, C_PAPER, C_TEXT, C_SUB, C_TITLE, C_INK } from './LifePageBase';
import { LIFE_LETTERS_ZH } from './LifeLettersZh';
import type { Translate } from './LifePanelView';

export interface LifeLettersHost {
    t: Translate;
    source: LifeChatSource;
    lines: LifeChatLines;
    memory: LifeChatReadMemory;
    /** 不進存檔的本次小事回覆（記憶體）；其餘看泡泡帶的存檔標記 */
    replies: LifeLetterReplies;
    /** 回信並存檔；送點錢＝府庫扣款寫進武將私房錢，不足或不能送時回原因 */
    answer: (bubble: LifeChatBubble, reply: LetterReply) => Promise<LetterReplyResult>;
    nameOf: (generalId: string) => string;
    nowSeason: () => number;
    markRequestRead: (id: string) => void;
    resolve: (id: string, accept: boolean) => Promise<unknown>;
    meet: (generalId: string) => void;
    /** 原本的心事信箱；有心事時才出鈕 */
    openMailbox: () => void;
    onClose: () => void;
}

const C_DOT = new Color(235, 50, 40, 255);

export class LifeLettersPage extends LifePageBase {
    private picked = '';
    private railPage = 0;
    /** 目前畫面最下面那顆泡泡之後還有幾顆 */
    private newer: number[] = [];
    private busy = false;
    /** 已關（返回、會面或回憶後關）；晚回來的回覆不再關頁、不再帶人去會面 */
    private closed = false;
    /** 畫面上方的說明（送錢失敗原因等）；換人或動作後清空 */
    private notice = '';
    private readonly mailT: MailboxT;

    private constructor(parent: Node, w: number, h: number, private readonly host: LifeLettersHost) {
        super(parent, 'LifeLettersPage', w, h, host.t);
        this.mailT = mailboxText((key, ...args) => host.t(key, ...args));
        this.render();
    }

    public static open(parent: Node, w: number, h: number, host: LifeLettersHost): LifeLettersPage {
        return new LifeLettersPage(parent, w, h, host);
    }

    /** 只關一次：已關的頁再關會把場景上新開的那頁參照也清掉 */
    public close(): void {
        if (this.closed) return;
        this.closed = true;
        this.destroyPage();
        this.host.onClose();
    }

    private zh(key: string, ...args: string[]): string {
        return this.tr(key, LIFE_LETTERS_ZH[key] ?? key, ...args);
    }

    private render(): void {
        if (!this.root.isValid) return;
        this.content?.destroy();
        this.content = newUiNode('Content', this.root);
        const lay = layoutLifeChat(this.w, this.h);
        const threads = sortThreads(buildThreads(this.host.source, this.host.lines), this.host.memory);
        this.text('Title', this.zh('life.letters.title'), lay.title.x, lay.title.y, lay.title.w, lay.title.h, lay.font * 1.4, C_TITLE, 'left');
        this.button('LettersBack', this.zh('life.letters.back'), lay.back.x, lay.back.y, lay.back.w, lay.back.h, false, () => this.close());
        const cur = threads.find((t) => t.generalId === this.picked) ?? threads[0];
        if (!cur) {
            const c = lay.chat;
            this.round('EmptyCard', c.x, c.y, c.w, c.h, C_PAPER);
            this.drawMailbox(c.x + c.w / 2, c.y + c.h * 0.6, Math.min(c.w, c.h) * 0.45);
            this.text('Empty', this.zh('life.letters.empty_mail'), c.x, c.y + c.h * 0.12, c.w, lay.font * 2.4, lay.font * 1.3, C_INK);
            return;
        }
        if (this.picked !== cur.generalId) {
            this.picked = cur.generalId;
            this.newer = [];
            this.notice = '';
        }
        // 看到就算讀過（先標記，頭像列才不會還亮著）
        this.host.memory.markRead(cur);
        cur.bubbles.forEach((b) => {
            if (b.request && b.request.status === 'PENDING' && !b.request.read) this.host.markRequestRead(b.request.id);
        });
        this.drawRail(lay.rail, lay.portrait, threads, lay.font);
        this.drawChat(lay.chat, cur, lay.font);
        this.drawActions(lay.actions, cur);
    }

    /** 信箱插圖（程式畫）：柱子、圓頂箱、投信口、旗子 */
    private drawMailbox(cx: number, cy: number, s: number): void {
        const n = newUiNode('Mailbox', this.content);
        placeBox(n, cx, cy, s, s);
        const g = n.addComponent(Graphics);
        g.fillColor = C_EDGE;
        g.rect(-s * 0.06, -s * 0.55, s * 0.12, s * 0.4);
        g.fill();
        g.fillColor = C_CARD;
        g.roundRect(-s * 0.45, -s * 0.2, s * 0.9, s * 0.6, s * 0.25);
        g.fill();
        g.fillColor = C_PAPER;
        g.rect(-s * 0.22, s * 0.14, s * 0.44, s * 0.06);
        g.fill();
        g.fillColor = C_DOT;
        g.rect(s * 0.45, s * 0.05, s * 0.05, s * 0.5);
        g.rect(s * 0.5, s * 0.37, s * 0.2, s * 0.18);
        g.fill();
    }

    private drawRail(rail: Rect, portrait: boolean, threads: LifeChatThread[], font: number): void {
        const cell = portrait ? rail.h * 0.82 : rail.w;
        const cellH = portrait ? rail.h : rail.w * 1.1;
        const len = portrait ? rail.w : rail.h;
        const step = portrait ? cell : cellH;
        const paged = threads.length * step > len;
        const arrow = paged ? step * 0.5 : 0;
        const per = Math.max(1, Math.floor((len - arrow * 2) / step));
        const pages = Math.max(1, Math.ceil(threads.length / per));
        this.railPage = Math.min(this.railPage, pages - 1);
        threads.slice(this.railPage * per, this.railPage * per + per).forEach((th, i) => {
            const x = portrait ? rail.x + arrow + i * cell : rail.x;
            const y = portrait ? rail.y : rail.y + rail.h - arrow - (i + 1) * cellH;
            const on = th.generalId === this.picked;
            const size = Math.min(cell * 0.86, cellH - font * 1.4);
            const ax = x + (cell - size) / 2;
            const ay = y + cellH - size;
            this.avatar(th.generalId, ax, ay, size, on);
            this.text(`N_${i}`, this.host.nameOf(th.generalId), x, y, cell, cellH - size, font * 0.85, on ? C_TITLE : C_TEXT);
            if (!on && this.host.memory.unread(th) > 0) this.dot(ax + size - font * 0.4, ay + size - font * 0.4, font * 0.45);
            this.hit(`H_${i}`, x, y, cell, cellH, () => { this.picked = th.generalId; this.newer = []; this.notice = ''; this.render(); });
        });
        if (!paged) return;
        const turn = (d: number): void => { this.railPage = (this.railPage + d + pages) % pages; this.render(); };
        if (portrait) {
            this.button('RailPrev', '‹', rail.x, rail.y, arrow, rail.h, false, () => turn(-1));
            this.button('RailNext', '›', rail.x + rail.w - arrow, rail.y, arrow, rail.h, false, () => turn(1));
        } else {
            this.button('RailPrev', '▲', rail.x, rail.y + rail.h - arrow, rail.w, arrow, false, () => turn(-1));
            this.button('RailNext', '▼', rail.x, rail.y, rail.w, arrow, false, () => turn(1));
        }
    }

    /** 說話的人名字＋幾季前；心事信沿用信件的說明 */
    private caption(b: LifeChatBubble, item: MailItem | null): string {
        if (item) return item.kindLine;
        const parts: string[] = [this.host.nameOf(b.speakerId)];
        if (b.season !== null) {
            const ago = this.host.nowSeason() - b.season;
            parts.push(ago > 0 ? this.zh('life.letters.ago', String(ago)) : this.zh('life.letters.this_season'));
        }
        return parts.join('　');
    }

    private drawChat(area: Rect, th: LifeChatThread, font: number): void {
        const pad = font * 0.7;
        const gap = font * 0.6;
        const moreH = font * 2.4;
        const av = font * 2.4;
        const maxW = Math.min(area.w * 0.86, font * 24);
        const bubbleW = maxW - av - gap;
        const lineH = font * 1.35;
        const btnH = font * 2.8;
        const items = th.bubbles.map((b) => (b.request ? letterItem(b.request, this.host.nameOf, this.mailT) : null));
        const texts = th.bubbles.map((b, i) => items[i]?.body ?? b.text);
        /** 泡泡底下的操作列高（心事信用信件自己的按鈕；一般信是三顆回覆鈕，回過就改成一行字） */
        const foot = (i: number): number => {
            const item = items[i];
            if (item) return item.buttons.length > 0 ? btnH + gap : 0;
            if (th.bubbles[i].request) return 0;
            return letterReplyOf(th.bubbles[i], this.host.replies) ? lineH + gap : btnH + gap;
        };
        const heights = th.bubbles.map((_b, i) => lineH * (textLines(texts[i], bubbleW - pad * 2, font) + 1) + pad * 2 + gap + foot(i));
        const skipped = this.newer.reduce((s, n) => s + n, 0);
        const end = Math.max(1, th.bubbles.length - skipped);
        const noticeH = this.notice ? lineH * 1.8 : 0;
        const hasMore = (n: number): number => (n ? moreH : 0);
        let room = area.h - noticeH - hasMore(this.newer.length);
        let start = chatWindowStart(heights, end, room);
        if (start > 0) { room -= moreH; start = chatWindowStart(heights, end, room); }
        let y = area.y + area.h;
        if (this.notice) {
            y -= noticeH;
            this.text('Notice', this.notice, area.x, y, area.w, noticeH, font * 0.95, C_TITLE, 'left');
        }
        if (start > 0) {
            y -= moreH;
            this.button('Older', this.zh('life.letters.older'), area.x, y, maxW * 0.5, moreH - gap, false, () => { this.newer.push(end - start); this.render(); });
        }
        for (let i = start; i < end; i++) {
            const item = items[i];
            const b = th.bubbles[i];
            const h = heights[i] - gap;
            y -= h;
            // 主人的話靠右，對方的話靠左（兩人事雙方都在同一串裡）；頭像貼在泡泡外側
            const mine = b.speakerId === th.generalId;
            const bx = mine ? area.x + area.w - maxW : area.x;
            const tx = mine ? bx : bx + av + gap;
            const ax = mine ? bx + bubbleW + gap : bx;
            this.avatar(b.speakerId, ax, y + h - av, av, false);
            this.round(`Bubble_${i}`, tx, y, bubbleW, h, C_PAPER);
            this.text(`Cap_${i}`, this.caption(b, item), tx + pad, y + h - pad - lineH, bubbleW - pad * 2, lineH, font * 0.8, C_EDGE, 'left');
            const f = foot(i);
            this.text(`Say_${i}`, texts[i], tx + pad, y + pad + f, bubbleW - pad * 2, h - pad * 2 - lineH - f, font, C_INK, 'left');
            if (item) {
                const buttons = item.buttons;
                const bw = (bubbleW - pad * 3) / 2;
                buttons.forEach((btn, k) => {
                    this.button(`Reply_${i}_${k}`, btn.label, tx + pad + k * (bw + pad), y + pad, bw, btnH, btn.accept, () => this.reply(item.id, btn.accept));
                });
            } else if (!b.request) {
                this.replyRow(i, th, b, tx + pad, y + pad, bubbleW - pad * 2, font, lineH, btnH);
            }
            y -= gap;
        }
        if (this.newer.length) this.button('Newer', this.zh('life.letters.newer'), area.x, area.y, maxW * 0.5, moreH - gap, false, () => { this.newer.pop(); this.render(); });
    }

    /** 一封一般信的三顆回覆鈕；回過就只剩一行字（同一封只能回一次） */
    private replyRow(i: number, th: LifeChatThread, b: LifeChatBubble, x: number, y: number, w: number, font: number, lineH: number, btnH: number): void {
        const done = letterReplyOf(b, this.host.replies);
        if (done) {
            const msg = done === 'ack' ? this.zh('life.letters.reply.ack')
                : done === 'gift' ? this.zh('life.letters.reply.gift_silver', String(LETTER_GIFT_SILVER), this.host.nameOf(b.speakerId))
                : this.zh('life.letters.reply.recall');
            this.text(`Replied_${i}`, msg, x, y, w, lineH, font * 0.9, C_EDGE, 'left');
            return;
        }
        const gap = font * 0.5;
        const bw = (w - gap * 2) / 3;
        this.button(`Reply_${i}_ack`, this.zh('life.letters.btn.ack'), x, y, bw, btnH, false, () => {
            this.notice = '';
            this.send(b, 'ack', () => this.render());
        });
        this.button(`Reply_${i}_gift`, this.zh('life.letters.btn.gift_silver', String(LETTER_GIFT_SILVER)), x + bw + gap, y, bw, btnH, true, () => this.gift(b));
        this.button(`Reply_${i}_recall`, this.zh('life.letters.btn.recall'), x + (bw + gap) * 2, y, bw, btnH, false, () => {
            this.send(b, 'recall', () => {
                if (this.closed) return;
                this.close();
                this.host.meet(b.speakerId);
            });
        });
    }

    private gift(b: LifeChatBubble): void {
        this.send(b, 'gift', (result) => {
            if (result && 'reason' in result) {
                this.notice = result.reason === 'replied' ? '' : this.zh(`life.letters.gift_refuse.${result.reason.replace(/-/g, '_')}`, String(LETTER_GIFT_SILVER));
            } else {
                this.notice = result
                    ? this.zh('life.letters.reply.gift_silver', String(LETTER_GIFT_SILVER), this.host.nameOf(b.speakerId))
                    : this.zh('life.letters.gift_refuse.bad_amount', String(LETTER_GIFT_SILVER));
            }
            this.render();
        });
    }

    /** 回覆進行中擋連點；失敗回 null */
    private send(b: LifeChatBubble, reply: LetterReply, then: (result: LetterReplyResult | null) => void): void {
        if (this.busy) return;
        this.busy = true;
        const done = (result: LetterReplyResult | null): void => {
            this.busy = false;
            then(result);
        };
        this.host.answer(b, reply).then(done, () => done(null));
    }

    private reply(id: string, accept: boolean): void {
        if (this.busy) return;
        this.busy = true;
        const done = (): void => { this.busy = false; this.render(); };
        this.host.resolve(id, accept).then(done, done);
    }

    private drawActions(a: Rect, th: LifeChatThread): void {
        const gap = a.h * 0.25;
        const all = this.host.source.requests().length > 0;
        const bw = Math.min(all ? (a.w - gap) / 2 : a.w, a.h * 5);
        this.button('Meet', this.zh('life.letters.meet'), a.x, a.y, bw, a.h, true, () => {
            const id = th.generalId;
            this.close();
            this.host.meet(id);
        });
        if (all) this.button('AllMind', this.zh('life.letters.all'), a.x + bw + gap, a.y, bw, a.h, false, () => {
            this.close();
            this.host.openMailbox();
        });
    }

    /** 頭像框接口：方形大頭照；沒圖用名字首字 */
    private avatar(generalId: string, x: number, y: number, size: number, on: boolean): void {
        this.box('Frame', x, y, size, size, on ? C_PICK : C_CARD, on ? C_PICK_EDGE : C_EDGE);
        const path = pickPortraitPath(generalId, (p) => resources.getInfoWithPath(p, Texture2D) !== null);
        if (path) this.picture(path, x + size * 0.04, y + size * 0.04, size * 0.92);
        else this.text('Initial', this.host.nameOf(generalId).slice(0, 1), x, y, size, size, size * 0.5, C_TITLE);
    }

    private dot(cx: number, cy: number, r: number): void {
        const n = newUiNode('Dot', this.content);
        placeBox(n, cx, cy, r, r);
        const g = n.addComponent(Graphics);
        g.fillColor = C_DOT;
        g.circle(0, 0, r);
        g.fill();
    }

    private hit(name: string, x: number, y: number, w: number, h: number, onTap: () => void): void {
        const n = newUiNode(name, this.content);
        placeBox(n, x, y, w, h);
        onTapButton(n, onTap);
    }
}
