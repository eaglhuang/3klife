/**
 * LifeChatModel — 讀信畫面的資料與排版（純函式，不依賴 cc）
 *
 * 只把「已經發生的事」整理成各武將的對話泡泡；句子一律取現有句庫，沒有句子的事件直接略過，不自己編。
 * 資料來源走 LifeChatSource，之後換成 lifeLetters 只要換這個介面的實作。
 * 已讀只放記憶體。
 */
import silverPrices from '../../../resources/data/life-silver-prices.json';
import rulesJson from '../../../resources/data/life-story-rules.json';
import { lifeLetterReplyOf, type LifeLetterRef, type LifeLetterReply, type LifeStoryState } from '../../core/life/LifeStorySave';
import type { LifeHappening } from '../../core/life/LifeHappening';
import { whyOf } from '../../core/life/LifeWhy';
import type { MindRequest } from '../../core/mind/MindTypes';
import { layoutFindButton, unitOf, type Rect } from './LifeFindButtonLayout';
import type { EconomySaveSlice } from '../../core/shared-base/SharedBaseTypes';

export interface LifeChatSource {
    story(): LifeStoryState;
    /** 本次遊玩事件簿（打工、店鋪等不進存檔的個人事件） */
    live(): readonly LifeHappening[];
    requests(): readonly MindRequest[];
}

export interface LifeChatLines {
    /** 查句子；查不到回空字串 */
    line(key: string): string;
    /** 劇情句庫有沒有這個鍵 */
    has(key: string): boolean;
}

export interface LifeChatBubble {
    readonly id: string;
    readonly text: string;
    /** 這句是誰說的（事件裡的哪一人；對話主人的話靠右，對方靠左） */
    readonly speakerId: string;
    /** 這一串主人的對象（事件裡的另一人）；自己的事為 null */
    readonly otherId: string | null;
    /** 絕對季序；心事請求為 null（顯示在最下面） */
    readonly season: number | null;
    /** 心事請求 */
    readonly request: MindRequest | null;
    /** 存檔裡的那件事；本次遊玩的小事（不進存檔）沒有 */
    readonly ref?: LifeLetterRef;
    /** 存檔記的回覆；null＝沒回過 */
    readonly replied?: LifeLetterReply | null;
}

export interface LifeChatThread {
    readonly generalId: string;
    /** 舊的在上、新的在下 */
    readonly bubbles: readonly LifeChatBubble[];
}

interface RuleLite { readonly id: string; readonly kind: string; readonly reason: string }
const RULES: readonly RuleLite[] = (rulesJson as unknown as { rules: RuleLite[] }).rules;

function hashOf(text: string): number {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
    return h;
}

/**
 * 一件事裡某一方說的話。新存檔的 ruleId 是規則 id；舊存檔存的是原因代號（不是規則 id），所以兩種都認：
 * 先當規則 id，不是就用「種類＋原因」找規則；都沒有句子才用「為什麼」原因句（只限當事人）。
 */
export function lineForEvent(
    kind: string, ruleOrReason: string, side: 'actor' | 'target', seed: string, lines: LifeChatLines,
): string {
    let ids = RULES.filter((r) => r.id === ruleOrReason).map((r) => r.id);
    if (ids.length === 0) ids = RULES.filter((r) => r.kind === kind && r.reason === ruleOrReason).map((r) => r.id);
    const keys: string[] = [];
    ids.forEach((id) => {
        [0, 1].forEach((n) => {
            const key = `life.story.${id}.${side}.${n}`;
            if (lines.has(key)) keys.push(key);
        });
    });
    const h = hashOf(seed);
    if (keys.length > 0) return lines.line(keys[h % keys.length]);
    const why = side === 'actor' ? whyOf(ruleOrReason) : null;
    return why ? lines.line(`${why.key}.${h % 2}`) : '';
}

export function buildThreads(src: LifeChatSource, lines: LifeChatLines): LifeChatThread[] {
    const byId: Record<string, LifeChatBubble[]> = Object.create(null);
    const order: { id: string; rank: number; bubble: LifeChatBubble }[] = [];
    const counts: Record<string, number> = Object.create(null);
    const push = (generalId: string, sig: string, text: string, speakerId: string, otherId: string | null, season: number, rank: number, ref?: LifeLetterRef): void => {
        if (!text) return;
        const base = `${generalId}#${sig}`;
        counts[base] = (counts[base] ?? 0) + 1;
        order.push({ id: generalId, rank, bubble: { id: `${base}#${counts[base]}`, text, speakerId, otherId, season, request: null, ref, replied: ref ? lifeLetterReplyOf(story, ref) : null } });
    };
    /** 兩人事：雙方的台詞都進兩人各自的對話，行動者先說；沒有句子的那一句略過 */
    const exchange = (actorId: string, targetId: string, sig: string, season: number, actorText: string, targetText: string, ref: Omit<LifeLetterRef, 'side'>): void => {
        [[actorId, targetId], [targetId, actorId]].forEach(([g, partner]) => {
            push(g, sig, actorText, actorId, partner, season, 0, { ...ref, side: 'actor' });
            push(g, sig, targetText, targetId, partner, season, 0, { ...ref, side: 'target' });
        });
    };

    const story = src.story();
    const paired: Record<string, number> = Object.create(null);
    /** 同內容事件由新往舊編號（LifeLetterRef.nth） */
    const bigNth: number[] = [];
    const bigSeen: Record<string, number> = Object.create(null);
    for (let i = story.big.length - 1; i >= 0; i--) {
        const ev = story.big[i];
        const k = `${ev.actorId}|${ev.targetId}|${ev.season}|${ev.kind}|${ev.outcome}|${ev.ruleId}|${ev.targetId === null ? ev.slotSeq : ''}`;
        bigNth[i] = bigSeen[k] ?? 0;
        bigSeen[k] = bigNth[i] + 1;
    }
    Object.keys(story.pairs).forEach((pair) => {
        const ids = pair.split('|');
        const list = story.pairs[pair];
        list.forEach((ev, i) => {
            const k = `${pair}|${ev.season}|${ev.kind}|${ev.ruleId}`;
            const full = `${k}|${ev.outcome}|${ev.actorIsFirst}`;
            paired[full] = (paired[full] ?? 0) + 1;
            const nth = list.slice(i + 1).filter((o) => o.season === ev.season && o.kind === ev.kind && o.ruleId === ev.ruleId
                && o.outcome === ev.outcome && o.actorIsFirst === ev.actorIsFirst).length;
            const sig = `${k}|${ev.actorIsFirst}`;
            const actor = ev.actorIsFirst ? 0 : 1;
            const seed = `${sig}|${i}`;
            exchange(ids[actor], ids[1 - actor], sig, ev.season,
                lineForEvent(ev.kind, ev.ruleId, 'actor', seed, lines), lineForEvent(ev.kind, ev.ruleId, 'target', seed, lines),
                { actorId: ids[actor], targetId: ids[1 - actor], season: ev.season, kind: ev.kind, outcome: ev.outcome, ruleId: ev.ruleId, slotSeq: null, nth });
        });
    });
    // 大事：已在兩人紀錄裡的不重複
    story.big.forEach((ev, i) => {
        if (ev.targetId !== null) {
            const pair = ev.actorId < ev.targetId ? `${ev.actorId}|${ev.targetId}` : `${ev.targetId}|${ev.actorId}`;
            const full = `${pair}|${ev.season}|${ev.kind}|${ev.ruleId}|${ev.outcome}|${ev.actorId < ev.targetId}`;
            // pairs 留的是最新幾件，對掉 big 裡同樣最新的那幾件
            if (bigNth[i] < (paired[full] ?? 0)) return;
        }
        const ref = { actorId: ev.actorId, targetId: ev.targetId, season: ev.season, kind: ev.kind, outcome: ev.outcome, ruleId: ev.ruleId, slotSeq: ev.targetId === null ? ev.slotSeq : null, nth: bigNth[i] };
        const sig = `big|${ev.season}|${ev.slotSeq}|${ev.ruleId}|${ev.actorId}`;
        const actorText = lineForEvent(ev.kind, ev.ruleId, 'actor', sig, lines);
        if (ev.targetId === null) push(ev.actorId, sig, actorText, ev.actorId, null, ev.season, 0, { ...ref, side: 'actor' });
        else exchange(ev.actorId, ev.targetId, sig, ev.season, actorText, lineForEvent(ev.kind, ev.ruleId, 'target', sig, lines), ref);
    });
    // 本次遊玩的個人事件（兩人事已在存檔裡）
    src.live().forEach((ev) => {
        if (ev.targetId !== null) return;
        const sig = `live|${ev.id}|${ev.season}|${ev.slotSeq}|${ev.kind}`;
        // 同一件事也寫進了 big 的，共用那份回覆標記
        let ref: LifeLetterRef | undefined;
        story.big.forEach((b, i) => {
            if (b.targetId === null && b.actorId === ev.actorId && b.season === ev.season && b.slotSeq === ev.slotSeq && b.kind === ev.kind && b.outcome === ev.outcome) {
                ref = { actorId: b.actorId, targetId: null, season: b.season, kind: b.kind, outcome: b.outcome, ruleId: b.ruleId, slotSeq: b.slotSeq, nth: bigNth[i], side: 'actor' };
            }
        });
        if (ev.kind === 'work') {
            const lineKey = String(ev.extra.lineKey ?? '');
            const storyKey = String(ev.extra.storyKey ?? '');
            if (lineKey) push(ev.actorId, sig, lines.line(lineKey), ev.actorId, null, ev.season, 1, ref);
            if (storyKey) push(ev.actorId, `${sig}|story`, lines.line(storyKey), ev.actorId, null, ev.season, 1, ref);
            return;
        }
        const rule = String(ev.extra.rule ?? ev.reason);
        push(ev.actorId, sig, lineForEvent(ev.kind, rule, 'actor', sig, lines), ev.actorId, null, ev.season, 1, ref);
    });

    // 同一季裡：存檔紀錄在前、本次遊玩在後（排序穩定）
    order.map((o, i) => ({ o, i }))
        .sort((a, b) => (a.o.bubble.season! - b.o.bubble.season!) || (a.o.rank - b.o.rank) || (a.i - b.i))
        .forEach(({ o }) => { (byId[o.id] = byId[o.id] ?? []).push(o.bubble); });

    // 心事：放最下面
    src.requests().forEach((r) => {
        (byId[r.generalId] = byId[r.generalId] ?? []).push({ id: `mind#${r.id}`, text: r.text, speakerId: r.generalId, otherId: null, season: null, request: r });
    });
    return Object.keys(byId).map((generalId) => ({ generalId, bubbles: byId[generalId] }));
}

/** 已讀（只在記憶體） */
export class LifeChatReadMemory {
    private readonly seen: Record<string, boolean> = Object.create(null);

    public unread(thread: LifeChatThread): number {
        return thread.bubbles.filter((b) => (b.request
            ? b.request.status === 'PENDING' && !b.request.read
            : !this.seen[b.id])).length;
    }

    public markRead(thread: LifeChatThread): void {
        thread.bubbles.forEach((b) => { this.seen[b.id] = true; });
    }
}

/** 回覆記在存檔（lifeStory）；這份記憶體只給不進存檔的本次小事用 */
export type LetterReply = LifeLetterReply;

export class LifeLetterReplies {
    private readonly done: Record<string, LetterReply> = Object.create(null);

    public get(bubbleId: string): LetterReply | null {
        return this.done[bubbleId] ?? null;
    }

    public mark(bubbleId: string, reply: LetterReply): void {
        this.done[bubbleId] = reply;
    }
}

/** 送點錢：固定小額（家族銀兩 → 寫信武將的私房錢） */
export const LETTER_GIFT_SILVER = silverPrices.letterGiftSilver;
export const LETTER_GIFT_PERSONAL = silverPrices.letterGiftPersonalGain;

export type LetterGiftRefuse = 'no-treasury' | 'bad-amount' | 'insufficient-silver';
export type LetterGiftPlan = { ok: true; economy: EconomySaveSlice } | { ok: false; reason: LetterGiftRefuse };

/** 銀兩不足一毛都不扣；私房錢帳還沒建立（首次發薪前）也不收不付。扣銀兩由呼叫端走家族帳本 */
export function planLetterGift(economy: EconomySaveSlice | null, generalId: string, silverCost: number, gain: number, silverBalance: number): LetterGiftPlan {
    if (!economy) return { ok: false, reason: 'no-treasury' };
    if (!generalId || !Number.isFinite(silverCost) || silverCost <= 0 || !Number.isFinite(gain) || gain <= 0) return { ok: false, reason: 'bad-amount' };
    if (silverBalance < silverCost) return { ok: false, reason: 'insufficient-silver' };
    const held = economy.personalGold[generalId] ?? 0;
    return {
        ok: true,
        economy: { ...economy, personalGold: { ...economy.personalGold, [generalId]: held + gain } },
    };
}

export function letterReplyOf(bubble: LifeChatBubble, memory: LifeLetterReplies): LetterReply | null {
    return bubble.ref ? bubble.replied ?? null : memory.get(bubble.id);
}

export interface LetterReplySession {
    readonly economySlice: EconomySaveSlice | null;
    /** 標記與私房入帳一起寫進記憶體；回過或那件事已不在回 false，兩者都不動 */
    replyLifeLetter(ref: LifeLetterRef, reply: LetterReply, economy?: EconomySaveSlice): boolean;
    commitEconomySlice(next: EconomySaveSlice): void;
    save(): Promise<unknown>;
}

/** 家族銀兩走共用錢包（services().wallet），不直接碰帳本 */
export interface LetterReplyWallet {
    balance(currency: string): number;
    spend(currency: string, amount: number): boolean;
}

export type LetterReplyResult = { ok: true } | { ok: false; reason: LetterGiftRefuse | 'replied' };

/** 回一封信：先改記憶體（標記與扣款同一步），再存一次檔；存檔失敗只記警告，兩者一起留到下次存 */
export async function replyToLetter(
    session: LetterReplySession, bubble: LifeChatBubble, reply: LetterReply, memory: LifeLetterReplies, wallet: LetterReplyWallet,
): Promise<LetterReplyResult> {
    if (letterReplyOf(bubble, memory) !== null) return { ok: false, reason: 'replied' };
    let economy: EconomySaveSlice | undefined;
    if (reply === 'gift') {
        const plan = planLetterGift(session.economySlice, bubble.speakerId, LETTER_GIFT_SILVER, LETTER_GIFT_PERSONAL, wallet.balance('silver'));
        if ('reason' in plan) return { ok: false, reason: plan.reason };
        economy = plan.economy;
    }
    if (bubble.ref) {
        if (!session.replyLifeLetter(bubble.ref, reply, economy)) return { ok: false, reason: 'replied' };
    } else if (economy) {
        session.commitEconomySlice(economy);
    }
    // 餘額上面剛查過、中間沒有 await，這裡扣得到
    if (economy) wallet.spend('silver', LETTER_GIFT_SILVER);
    memory.mark(bubble.id, reply);
    try {
        await session.save();
    } catch (e) {
        console.warn('[LifeLetters] save after reply failed', e);
    }
    return { ok: true };
}

/** 頭像排序：有未讀的在前，再看最近一件事 */
export function sortThreads(list: readonly LifeChatThread[], memory: LifeChatReadMemory): LifeChatThread[] {
    const latest = (t: LifeChatThread): number => t.bubbles.reduce((m, b) => Math.max(m, b.season ?? Number.MAX_SAFE_INTEGER), 0);
    return list.slice().sort((a, b) => (Number(memory.unread(b) > 0) - Number(memory.unread(a) > 0)) || (latest(b) - latest(a)));
}

export interface LifeChatLayout {
    readonly portrait: boolean;
    readonly font: number;
    readonly back: Rect;
    readonly title: Rect;
    /** 頭像列（直式橫排、橫式直排） */
    readonly rail: Rect;
    readonly chat: Rect;
    /** 泡泡下方的按鈕列 */
    readonly actions: Rect;
}

/** 底部留給找人鈕，返回鍵固定右上角 */
export function layoutLifeChat(w: number, h: number): LifeChatLayout {
    const u = unitOf(w, h);
    const portrait = h >= w;
    const m = 10 * u;
    const find = layoutFindButton(w, h);
    const floor = find.y + find.h + m;
    const bh = (portrait ? 56 : 46) * u;
    const bw = (portrait ? 110 : 100) * u;
    const back: Rect = { x: w / 2 - m - bw, y: h / 2 - m - bh, w: bw, h: bh };
    const title: Rect = { x: -w / 2 + m, y: back.y, w: w - bw - m * 3, h: bh };
    const top = back.y - m;
    const actionH = (portrait ? 56 : 46) * u;
    if (portrait) {
        const railH = 92 * u;
        const rail: Rect = { x: -w / 2 + m, y: top - railH, w: w - m * 2, h: railH };
        const actions: Rect = { x: rail.x, y: floor, w: rail.w, h: actionH };
        const chatY = actions.y + actions.h + m;
        return { portrait, font: 17 * u, back, title, rail, actions, chat: { x: rail.x, y: chatY, w: rail.w, h: rail.y - m - chatY } };
    }
    const railW = 86 * u;
    const rail: Rect = { x: -w / 2 + m, y: -h / 2 + m, w: railW, h: top + h / 2 - m };
    const cx = rail.x + rail.w + m;
    const actions: Rect = { x: cx, y: floor, w: w / 2 - m - cx, h: actionH };
    const chatY = actions.y + actions.h + m;
    return { portrait, font: 15 * u, back, title, rail, actions, chat: { x: cx, y: chatY, w: actions.w, h: top - chatY } };
}

/** 泡泡估計行數（中文一字約一個字級寬） */
export function textLines(text: string, width: number, font: number): number {
    const perLine = Math.max(1, Math.floor(width / font));
    return Math.max(1, Math.ceil(text.length / perLine));
}

/** 從 end 往回裝泡泡，回傳起點（至少放一顆）；heights 為各泡泡高度含間距 */
export function chatWindowStart(heights: readonly number[], end: number, room: number): number {
    let used = 0;
    let start = end;
    while (start > 0 && (start === end || used + heights[start - 1] <= room)) {
        used += heights[start - 1];
        start--;
    }
    return start;
}
