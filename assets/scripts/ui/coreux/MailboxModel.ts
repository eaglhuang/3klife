// @spec-source → 季報信箱新畫面（PROG-2-12399）；武將心智提案 §2.6
/**
 * MailboxModel — 信箱的畫面資料（純 TS）：武將來信與季報紀要排成同一串，一次只開一封。
 * 只決定「怎麼顯示」：能不能回、回了會怎樣仍由 MindRequest 與 SeasonDigest 決定。
 *
 * Unity 對照：ViewModel；MindRequestPanel 是 Presenter。
 */
import type { MindRequest, MindRequestKind } from '../../core/mind/MindTypes';
import type { SeasonDigestNote } from '../../core/systems/SeasonDigest';
import type { LifeLetterMail } from '../../core/life/LifeLetters';
import type { SeasonDigestRowView } from '../components/mind/SeasonDigestView';
import type { MailboxT, MailboxTextKey } from './MailboxText';

type Act = 'approve' | 'reject' | 'comfort' | 'scold' | 'soothe' | 'ignore' | 'adopt' | 'ack';

/** 每種信的［答應、拒絕］；抗命信只有一顆「知道了」 */
const ACTS: Readonly<Record<MindRequestKind, { yes?: Act; no: Act }>> = {
    ASK_PROMOTE: { yes: 'approve', no: 'reject' },
    ASK_BATTLE: { yes: 'approve', no: 'reject' },
    REDEEM: { yes: 'approve', no: 'reject' },
    APOLOGIZE: { yes: 'comfort', no: 'scold' },
    COMPLAIN_IDLE: { yes: 'soothe', no: 'ignore' },
    ADVISE: { yes: 'adopt', no: 'ack' },
    DEFY_LETTER: { no: 'ack' },
};

const NOTE_TITLE: Readonly<Record<SeasonDigestNote['kind'], MailboxTextKey>> = {
    mission: 'ui.hallMission.report.title', chronicle: 'ui.mailbox.note.chronicle',
    daily: 'UI_DAILY_REPORT_NEWS_HEADER', offer: 'ui.mailbox.note.offer',
    report: 'ui.chronicle.report.title', news: 'ui.seasonNews.title', wrap: 'ui.season_digest.kind',
};

/** 列表第二行；戰報與小報沿用「季報紀要」 */
const NOTE_SUB: Readonly<Record<SeasonDigestNote['kind'], MailboxTextKey>> = {
    mission: 'ui.mailbox.note.missionSub', chronicle: 'ui.mailbox.note.chronicleSub',
    daily: 'ui.mailbox.note.dailySub', offer: 'ui.mailbox.note.offerSub',
    report: 'ui.season_digest.kind', news: 'ui.season_digest.kind', wrap: 'ui.season_digest.kind',
};

export interface MailButton { accept: boolean; label: string }

export interface MailItem {
    key: string;
    id: string;
    /** letter：心智請求；note：季報紀要；life：武將寫來的生活圈來信（整封信就是內文） */
    type: 'letter' | 'note' | 'life';
    /** 來信的武將；紀要為空字串 */
    generalId: string;
    title: string;
    sub: string;
    /** 紅標籤：等你回／新；沒有為空字串 */
    tag: string;
    /** 已處理（列表變暗） */
    done: boolean;
    pending: boolean;
    unread: boolean;
    /** 打開後名字旁的小字 */
    kindLine: string;
    body: string;
    buttons: MailButton[];
    /** 紀要可以「去看看」 */
    canOpen: boolean;
}

function doneKey(r: MindRequest): MailboxTextKey {
    if (r.status === 'EXPIRED') return 'ui.mailbox.done.expired';
    const acts = ACTS[r.kind];
    if (r.status === 'GRANTED') return `ui.mailbox.done.${acts.yes ?? 'ack'}`;
    return `ui.mailbox.done.${r.status === 'DENIED' ? acts.no : 'ack'}`;
}

function actLabel(t: MailboxT, act: Act): string {
    return act === 'ack' ? t('ui.season_digest.btn_ack') : t(`ui.mailbox.btn.${act}`);
}

/** 武將說的話一律放在引號裡；原文已經有引號就不重複加 */
export function quoteLine(text: string): string {
    const s = text.trim();
    return s === '' || s.startsWith('「') ? s : `「${s}」`;
}

export function letterItem(r: MindRequest, nameOf: (id: string) => string, t: MailboxT): MailItem {
    const pending = r.status === 'PENDING';
    const kind = t(`ui.mailbox.kind.${r.kind}`);
    const done = pending ? '' : t(doneKey(r));
    const acts = ACTS[r.kind];
    const buttons: MailButton[] = [];
    if (pending) {
        buttons.push({ accept: false, label: actLabel(t, acts.no) });
        if (acts.yes) buttons.push({ accept: true, label: actLabel(t, acts.yes) });
    }
    return {
        key: `letter:${r.id}`, id: r.id, type: 'letter', generalId: r.generalId, title: nameOf(r.generalId),
        sub: pending ? t('ui.avatarTalk.format', kind, t(`ui.mailbox.why.${r.kind}`)) : `${kind}　${done}`,
        tag: pending ? t('ui.mailbox.tagWait') : '',
        done: !pending, pending, unread: pending && !r.read,
        kindLine: pending ? (r.major ? `${kind}　${t('ui.mailbox.major')}` : kind) : `${kind}　${done}`,
        body: quoteLine(!pending && r.reply ? r.reply : r.text),
        buttons, canOpen: false,
    };
}

/** 武將來信：寄信人是武將，內文由 host 傳入（整封信，不包引號）；沒有按鈕，靠「去見一面」「知道了」 */
export function lifeLetterItem(mail: LifeLetterMail, nameOf: (id: string) => string, bodyText: string, t: MailboxT): MailItem {
    return {
        key: `life:${mail.id}`, id: mail.id, type: 'life', generalId: mail.senderId, title: nameOf(mail.senderId),
        sub: t('ui.mailbox.kind.life'), tag: mail.read ? '' : t('ui.season_digest.unread'),
        done: mail.read, pending: false, unread: !mail.read,
        kindLine: t('ui.mailbox.kind.life'), body: bodyText, buttons: [], canOpen: true,
    };
}

/** row 是 SeasonDigestView 算好的紀要列（文字、能不能「去看看」都照它的） */
export function noteItem(note: SeasonDigestNote, row: SeasonDigestRowView, t: MailboxT): MailItem {
    return {
        key: `note:${note.id}`, id: note.id, type: 'note', generalId: '',
        title: t(note.id.startsWith('arrears-') ? 'ui.season_digest.arrears_title' : note.id.startsWith('waiting-') ? 'ui.season_digest.waiting_title' : NOTE_TITLE[note.kind]), sub: t(NOTE_SUB[note.kind]),
        tag: row.unread ? t('ui.season_digest.unread') : '',
        done: false, pending: false, unread: row.unread,
        kindLine: t(NOTE_SUB[note.kind]), body: row.text, buttons: [], canOpen: row.canOpen,
    };
}

/**
 * 剛打開時的順序：等你回的信、未讀來信、新紀要、看過的紀要、已讀來信、處理過的信。
 * 舊信與紀要之間的相對順序不變（來信插在中間，數字只是排序用）。
 */
export function mailOrder(items: readonly MailItem[]): string[] {
    const rank = (m: MailItem): number => {
        if (m.pending) return 0;
        if (m.type === 'life') return m.unread ? 1 : 3.5;
        if (m.type === 'note') return m.unread ? 2 : 3;
        return 4;
    };
    return items.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map(({ m }) => m.key);
}

/** 信箱開著時沿用原順序，回完一封不會整串跳動；新到的排最後 */
export function keepMailOrder(items: readonly MailItem[], order: readonly string[]): MailItem[] {
    const at = new Map(order.map((key, i) => [key, i]));
    return items.map((m, i) => ({ m, r: at.get(m.key) ?? order.length + i })).sort((a, b) => a.r - b.r).map(({ m }) => m);
}

/** 「看下一封」：從目前這封往後找等你回的信（繞一圈），沒有就找未讀來信，再找還沒看的紀要 */
export function nextMail(items: readonly MailItem[], currentKey: string): MailItem | null {
    const at = items.findIndex((m) => m.key === currentKey);
    const ring = [...items.slice(at + 1), ...items.slice(0, Math.max(0, at))];
    return ring.find((m) => m.pending)
        ?? ring.find((m) => m.type === 'life' && m.unread)
        ?? ring.find((m) => m.type === 'note' && m.unread)
        ?? null;
}

export function mailSummary(items: readonly MailItem[], answered: boolean, t: MailboxT): string {
    const n = items.filter((m) => m.pending).length;
    if (n > 0) return t(answered ? 'ui.mailbox.waitingLeft' : 'ui.mailbox.waiting', String(n));
    return t(items.some((m) => m.unread) ? 'ui.mailbox.hasNews' : 'ui.mailbox.allDone');
}
