/**
 * LifeStorySave — 生活圈「事件紀錄」與「八卦已看」的存檔資料（純邏輯，不依賴 cc，不含顯示字串）。
 *
 * 存檔欄位（皆選填，空不寫，舊檔缺值＝空，版號不升）：
 * - lifeStory：{ pairs, big }。pairs：每一對武將最近 3 件（精簡）；big：全體最近 20 件大事（可指前因位置）。
 * - lifeGossip：{ seen, claimed }。seen：八卦條目第一次看到的季；claimed 只讀取，尚未發獎。
 * 超量截斷；整份 JSON 超過大小上限時，先丟最久沒發生事的那一對，再丟最舊的大事（causeIndex 同步校正）。
 *
 * 功能旗標（資料檔 life-story-save.json 的 syncEnabled，預設 false）：關閉時兩個欄位只留本機、不上傳；
 * 本機照常存讀。與結親旗標（life-bonds.json）各自獨立。
 *
 * 事件 id（LifeHappening.id）每次進場重編，不存檔；前因對回 big 位置只靠 LifeStoryCauseMemory（記憶體）。
 */
import lifeStoryConfig from '../../../resources/data/life-story-save.json';
import type { LifeHappening, LifeHappeningKind, LifeHappeningOutcome } from './LifeHappening';

/** 每一對武將保留的最近事件數 */
export const LIFE_STORY_PAIR_EVENTS_MAX = 3;
/** 最多幾對武將 */
export const LIFE_STORY_PAIRS_MAX = 60;
/** 大事清單上限 */
export const LIFE_STORY_BIG_MAX = 20;
/** lifeStory 整份 JSON 的大小上限（UTF-8 位元組） */
export const LIFE_STORY_MAX_BYTES = 20 * 1024;
/** 八卦已看條目上限 */
export const LIFE_GOSSIP_SEEN_MAX = 120;
/** 已領取群組上限 */
export const LIFE_GOSSIP_CLAIMED_MAX = 20;
/** lifeGossip 整份 JSON 的大小上限（UTF-8 位元組） */
export const LIFE_GOSSIP_MAX_BYTES = 5 * 1024;
/** 武將正式 id、條目 id 的長度上限；超過的紀錄略過 */
export const LIFE_STORY_ID_MAX_LEN = 64;
/** 原因代號、選項等短文字的長度上限 */
const TEXT_MAX_LEN = 48;

/** 信件回覆：知道了／送點錢／叫他回來 */
export type LifeLetterReply = 'ack' | 'gift' | 'recall';

/** 一件事兩邊各說一封信的回覆標記；缺值＝沒回過（舊檔）。ra＝當事人那封，rt＝對象那封 */
export interface LifeStoryReplyMarks {
    ra?: LifeLetterReply;
    rt?: LifeLetterReply;
}

/** 一對武將之間的一件事（精簡） */
export interface LifeStoryPairEvent extends LifeStoryReplyMarks {
    kind: LifeHappeningKind;
    outcome: LifeHappeningOutcome;
    season: number;
    /** 當事人（actor）是否為兩人 id 排序較前的那一位 */
    actorIsFirst: boolean;
    ruleId: string;
    choice?: string;
}

/** 一件大事；causeIndex 為同一份 big 清單內前因的位置，無或已丟棄為 null */
export interface LifeStoryBigEvent extends LifeStoryReplyMarks {
    kind: LifeHappeningKind;
    outcome: LifeHappeningOutcome;
    actorId: string;
    targetId: string | null;
    sceneId: string;
    season: number;
    slotSeq: number;
    reason: string;
    causeIndex: number | null;
    ruleId: string;
    choice?: string;
}

/** lifeStory：pairs 的 key 為「idA|idB」（正式 id 由小到大）；object 的鍵順序即最近發生順序（舊的在前） */
export interface LifeStoryState {
    pairs: Record<string, LifeStoryPairEvent[]>;
    /** 舊的在前、新的在後 */
    big: LifeStoryBigEvent[];
}

/** lifeGossip：seen 的鍵為條目 id，值為第一次看到的季 */
export interface LifeGossipState {
    seen: Record<string, number>;
    claimed: string[];
}

export function emptyLifeStory(): LifeStoryState {
    return { pairs: {}, big: [] };
}

export function emptyLifeGossip(): LifeGossipState {
    return { seen: {}, claimed: [] };
}

export function isEmptyLifeStory(state: LifeStoryState): boolean {
    return Object.keys(state.pairs).length === 0 && state.big.length === 0;
}

export function isEmptyLifeGossip(state: LifeGossipState): boolean {
    return Object.keys(state.seen).length === 0 && state.claimed.length === 0;
}

const isReply = (v: unknown): v is LifeLetterReply => v === 'ack' || v === 'gift' || v === 'recall';

function readReplyMarks(raw: Record<string, unknown>, into: LifeStoryReplyMarks): void {
    if (isReply(raw.ra)) into.ra = raw.ra;
    if (isReply(raw.rt)) into.rt = raw.rt;
}

/** 兩人的 key：正式 id 由小到大（與 LifeBonds 的排序一致） */
export function lifePairKey(a: string, b: string): string {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
}

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const OUTCOMES: ReadonlySet<string> = new Set(['success', 'fail', 'refused', 'even']);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isSafeKey = (k: string): boolean => !FORBIDDEN_KEYS.has(k);
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= LIFE_STORY_ID_MAX_LEN && isSafeKey(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= TEXT_MAX_LEN;
const isKindText = (v: unknown): v is LifeHappeningKind => typeof v === 'string' && v.length > 0 && v.length <= 32;
const isOutcome = (v: unknown): v is LifeHappeningOutcome => typeof v === 'string' && OUTCOMES.has(v);
const isSeason = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

/** 整份 JSON 的 UTF-8 位元組數（手算，不依賴 TextEncoder） */
function utf8Length(text: string): number {
    let bytes = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c < 0x80) bytes += 1;
        else if (c < 0x800) bytes += 2;
        else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) { bytes += 4; i++; }
        else bytes += 3;
    }
    return bytes;
}

/** 序列化後的位元組數（測試與上限檢查用） */
export function lifeStoryJsonBytes(value: unknown): number {
    return utf8Length(JSON.stringify(value));
}

function isPairKey(key: string): boolean {
    const i = key.indexOf('|');
    if (i <= 0 || key.indexOf('|', i + 1) >= 0) return false;
    const a = key.slice(0, i);
    const b = key.slice(i + 1);
    return isId(a) && isId(b) && a < b;
}

function readPairEvent(raw: unknown): LifeStoryPairEvent | null {
    if (!isRecord(raw)) return null;
    const { kind, outcome, season, actorIsFirst, ruleId, choice } = raw;
    if (!isKindText(kind) || !isOutcome(outcome) || !isSeason(season)) return null;
    if (typeof actorIsFirst !== 'boolean' || !isText(ruleId)) return null;
    const ev: LifeStoryPairEvent = { kind, outcome, season, actorIsFirst, ruleId };
    if (typeof choice === 'string' && choice.length <= TEXT_MAX_LEN) ev.choice = choice;
    readReplyMarks(raw, ev);
    return ev;
}

/** 大事讀取；causeIndex 一律先回 null，由呼叫端依清單位置重新對回 */
function readBigEvent(raw: unknown): LifeStoryBigEvent | null {
    if (!isRecord(raw)) return null;
    const { kind, outcome, actorId, targetId, sceneId, season, slotSeq, reason, ruleId, choice } = raw;
    const targetOk = targetId === null || isId(targetId);
    if (!isKindText(kind) || !isOutcome(outcome) || !isId(actorId) || !targetOk) return null;
    if (!isId(sceneId) || !isSeason(season) || !isSeason(slotSeq) || !isText(reason) || !isText(ruleId)) return null;
    const ev: LifeStoryBigEvent = {
        kind, outcome, actorId, targetId: targetId === null ? null : (targetId as string), sceneId, season, slotSeq, reason, causeIndex: null, ruleId,
    };
    if (typeof choice === 'string' && choice.length <= TEXT_MAX_LEN) ev.choice = choice;
    readReplyMarks(raw, ev);
    return ev;
}

/** 大事清單截到 max 筆（丟最舊）；前因位置同步前移，指到已丟的改 null */
function capBig(list: LifeStoryBigEvent[], max: number): LifeStoryBigEvent[] {
    const drop = Math.max(0, list.length - max);
    if (drop === 0) return list;
    return list.slice(drop).map((ev): LifeStoryBigEvent => ({
        ...ev,
        causeIndex: ev.causeIndex === null || ev.causeIndex < drop ? null : ev.causeIndex - drop,
    }));
}

/** 就地截到 max 對（丟最久沒發生事的：鍵順序最前面的） */
function capPairs(pairs: Record<string, LifeStoryPairEvent[]>, max: number): void {
    const keys = Object.keys(pairs);
    const over = keys.length - max;
    for (let i = 0; i < over; i++) delete pairs[keys[i]];
}

/** 整份超過大小上限時：先丟最久沒發生的一對，再丟最舊的大事，直到合格 */
function fitStory(state: LifeStoryState): LifeStoryState {
    const pairs = state.pairs;
    let big = state.big;
    for (;;) {
        if (lifeStoryJsonBytes({ pairs, big }) <= LIFE_STORY_MAX_BYTES) break;
        const keys = Object.keys(pairs);
        if (keys.length > 0) delete pairs[keys[0]];
        else if (big.length > 0) big = capBig(big, big.length - 1);
        else break;
    }
    return { pairs, big };
}

/** 規則 id：先看 extra.ruleId，再看 LifeStoryHost 送的 extra.rule，都沒有才退回原因代號（舊紀錄） */
function ruleIdOf(h: LifeHappening): string {
    const r = h.extra.ruleId ?? h.extra.rule ?? h.reason;
    return String(r);
}

function choiceOf(h: LifeHappening): string | undefined {
    const c = h.extra.choice;
    return c === undefined ? undefined : String(c);
}

export interface LifeStoryRecordExtra {
    /** 前因在 big 清單內的位置（呼叫端查本次記憶體對照）；查不到、不是大事、或超出清單為 null */
    causeIndex?: number | null;
}

export interface LifeStoryRecordResult {
    readonly state: LifeStoryState;
    /** 有沒有實際記入（沒記入就回傳原物件） */
    readonly changed: boolean;
    /** 這次有寫進 big */
    readonly bigAdded: boolean;
    /** 這次因上限（含大小上限）從 big 最前面丟掉的筆數 */
    readonly bigDropped: number;
}

/**
 * 記一件已結算的事（純函式，不改傳入的物件）。
 * - 有 targetId 的兩人事：記入該對的 pairs（每對最近 3 件，該對移到最新）。
 * - weight 為 big 的大事：再記入 big（最近 20 件）。
 * 武將 id 不合法（空、過長、含禁用鍵）時略過。
 */
export function recordLifeStoryDetailed(state: LifeStoryState, happening: LifeHappening, extra: LifeStoryRecordExtra = {}): LifeStoryRecordResult {
    const pairs: Record<string, LifeStoryPairEvent[]> = {};
    Object.keys(state.pairs).forEach((key) => { pairs[key] = state.pairs[key].slice(); });
    let big = state.big.slice();
    let changed = false;
    let bigAdded = false;
    const aId = happening.actorId;
    const tId = happening.targetId;

    if (tId !== null && isId(aId) && isId(tId) && aId !== tId) {
        const ev = readPairEvent({
            kind: happening.kind, outcome: happening.outcome, season: happening.season,
            actorIsFirst: aId < tId, ruleId: ruleIdOf(happening), choice: choiceOf(happening),
        });
        if (ev) {
            const key = lifePairKey(aId, tId);
            const cur = hasOwn(pairs, key) ? pairs[key] : [];
            delete pairs[key];
            pairs[key] = cur.concat([ev]).slice(-LIFE_STORY_PAIR_EVENTS_MAX);
            capPairs(pairs, LIFE_STORY_PAIRS_MAX);
            changed = true;
        }
    }

    if (happening.weight === 'big') {
        const c = extra.causeIndex;
        const cause = typeof c === 'number' && Number.isInteger(c) && c >= 0 && c < state.big.length ? c : null;
        const base = readBigEvent({
            kind: happening.kind, outcome: happening.outcome, actorId: aId, targetId: tId, sceneId: happening.sceneId,
            season: happening.season, slotSeq: happening.slotSeq, reason: happening.reason, ruleId: ruleIdOf(happening), choice: choiceOf(happening),
        });
        if (base) {
            // cause 是加入前的舊清單位置；加在最後不影響舊位置，截斷時一併前移
            big = capBig(big.concat([{ ...base, causeIndex: cause }]), LIFE_STORY_BIG_MAX);
            bigAdded = true;
            changed = true;
        }
    }

    if (!changed) return { state, changed: false, bigAdded: false, bigDropped: 0 };
    const fitted = fitStory({ pairs, big });
    const bigDropped = state.big.length + (bigAdded ? 1 : 0) - fitted.big.length;
    return { state: fitted, changed: true, bigAdded, bigDropped };
}

/** 同 recordLifeStoryDetailed，只回傳新的 state */
export function recordLifeStory(state: LifeStoryState, happening: LifeHappening, extra: LifeStoryRecordExtra = {}): LifeStoryState {
    return recordLifeStoryDetailed(state, happening, extra).state;
}

/** 兩人之間最近的事（新的在前，最多 3 件）；沒有回空陣列，回傳的是複本 */
export function lastPairEvents(state: LifeStoryState, a: string, b: string): LifeStoryPairEvent[] {
    if (!isId(a) || !isId(b) || a === b) return [];
    const key = lifePairKey(a, b);
    if (!hasOwn(state.pairs, key)) return [];
    return state.pairs[key].slice(-LIFE_STORY_PAIR_EVENTS_MAX).reverse().map((ev) => ({ ...ev }));
}

/** 最近的大事（新的在前）；回傳的是複本 */
export function recentBig(state: LifeStoryState, limit: number = LIFE_STORY_BIG_MAX): LifeStoryBigEvent[] {
    const n = Math.max(0, Math.min(limit, state.big.length));
    return state.big.slice(state.big.length - n).reverse().map((ev) => ({ ...ev }));
}

/** 指向存檔裡某封信背後的那件事（不靠清單位置，重載與截斷後仍指到同一件） */
export interface LifeLetterRef {
    readonly actorId: string;
    readonly targetId: string | null;
    readonly season: number;
    readonly kind: string;
    readonly outcome: string;
    readonly ruleId: string;
    /** 只有自己的事（targetId 為 null）才比對；兩人事 pairs 沒存時段，填 null */
    readonly slotSeq: number | null;
    /** 內容完全相同的幾件事裡，由新往舊的第幾件（0＝最新）；pairs 與 big 各自由新往舊數 */
    readonly nth: number;
    /** 當事人那封或對象那封 */
    readonly side: 'actor' | 'target';
}

/** 這封信在 pairs 與 big 裡的副本（回傳的是清單位置） */
function letterSpots(state: LifeStoryState, ref: LifeLetterRef): { key: string; pairAt: number; bigAt: number } {
    let key = '';
    let pairAt = -1;
    if (ref.targetId !== null) {
        key = lifePairKey(ref.actorId, ref.targetId);
        const list = hasOwn(state.pairs, key) ? state.pairs[key] : [];
        const actorIsFirst = ref.actorId < ref.targetId;
        let seen = 0;
        for (let i = list.length - 1; i >= 0 && pairAt < 0; i--) {
            const ev = list[i];
            if (ev.season === ref.season && ev.kind === ref.kind && ev.outcome === ref.outcome && ev.ruleId === ref.ruleId
                && ev.actorIsFirst === actorIsFirst && seen++ === ref.nth) pairAt = i;
        }
    }
    let bigAt = -1;
    let seen = 0;
    for (let i = state.big.length - 1; i >= 0 && bigAt < 0; i--) {
        const ev = state.big[i];
        if (ev.actorId === ref.actorId && ev.targetId === ref.targetId && ev.season === ref.season && ev.kind === ref.kind
            && ev.outcome === ref.outcome && ev.ruleId === ref.ruleId && (ref.slotSeq === null || ev.slotSeq === ref.slotSeq)
            && seen++ === ref.nth) bigAt = i;
    }
    return { key, pairAt, bigAt };
}

const markOf = (ev: LifeStoryReplyMarks | undefined, side: LifeLetterRef['side']): LifeLetterReply | null =>
    (ev ? (side === 'actor' ? ev.ra : ev.rt) : undefined) ?? null;

/** 這封信回過沒有（任一副本有標記就算） */
export function lifeLetterReplyOf(state: LifeStoryState, ref: LifeLetterRef): LifeLetterReply | null {
    const at = letterSpots(state, ref);
    return markOf(at.pairAt < 0 ? undefined : state.pairs[at.key][at.pairAt], ref.side)
        ?? markOf(at.bigAt < 0 ? undefined : state.big[at.bigAt], ref.side);
}

/** 記下回覆（不改傳入物件）。那件事已不在、或已回過：changed=false */
export function markLifeLetterReplied(state: LifeStoryState, ref: LifeLetterRef, reply: LifeLetterReply): { state: LifeStoryState; changed: boolean } {
    const at = letterSpots(state, ref);
    if ((at.pairAt < 0 && at.bigAt < 0) || lifeLetterReplyOf(state, ref) !== null) return { state, changed: false };
    const mark: LifeStoryReplyMarks = ref.side === 'actor' ? { ra: reply } : { rt: reply };
    const pairs: Record<string, LifeStoryPairEvent[]> = {};
    Object.keys(state.pairs).forEach((key) => { pairs[key] = state.pairs[key].slice(); });
    const big = state.big.slice();
    if (at.pairAt >= 0) pairs[at.key][at.pairAt] = { ...pairs[at.key][at.pairAt], ...mark };
    if (at.bigAt >= 0) big[at.bigAt] = { ...big[at.bigAt], ...mark };
    return { state: fitStory({ pairs, big }), changed: true };
}

/** 就地截到 max 筆：丟第一次看到的季最早的（同季則丟先加入的） */
function capSeen(seen: Record<string, number>, max: number): void {
    let keys = Object.keys(seen);
    while (keys.length > max) {
        let victim = keys[0];
        keys.forEach((k) => { if (seen[k] < seen[victim]) victim = k; });
        delete seen[victim];
        keys = Object.keys(seen);
    }
}

function fitGossip(state: LifeGossipState): LifeGossipState {
    const seen = state.seen;
    const claimed = state.claimed.slice();
    for (;;) {
        if (lifeStoryJsonBytes({ seen, claimed }) <= LIFE_GOSSIP_MAX_BYTES) break;
        const n = Object.keys(seen).length;
        if (n > 0) capSeen(seen, n - 1);
        else if (claimed.length > 0) claimed.pop();
        else break;
    }
    return { seen, claimed };
}

/**
 * 記下八卦條目「已看」（第一次看到的季）。已記過、或 id 不合法回傳原物件（沒有變動）。
 */
export function markGossipSeen(state: LifeGossipState, entryId: string, season: number): LifeGossipState {
    if (!isId(entryId) || !isSeason(season) || hasOwn(state.seen, entryId)) return state;
    const seen: Record<string, number> = {};
    Object.keys(state.seen).forEach((k) => { seen[k] = state.seen[k]; });
    seen[entryId] = season;
    capSeen(seen, LIFE_GOSSIP_SEEN_MAX);
    return fitGossip({ seen, claimed: state.claimed.slice() });
}

/** 讀檔整理：壞資料略過、超量截斷、不丟例外 */
export function normalizeLifeStory(raw: unknown): LifeStoryState {
    try {
        if (!isRecord(raw)) return emptyLifeStory();
        const pairsRaw: Record<string, unknown> = isRecord(raw.pairs) ? raw.pairs : {};
        const pairs: Record<string, LifeStoryPairEvent[]> = {};
        Object.keys(pairsRaw).forEach((key) => {
            if (!isPairKey(key)) return;
            const arr = pairsRaw[key];
            if (!Array.isArray(arr)) return;
            const events: LifeStoryPairEvent[] = [];
            arr.forEach((item: unknown) => { const ev = readPairEvent(item); if (ev) events.push(ev); });
            if (events.length > 0) pairs[key] = events.slice(-LIFE_STORY_PAIR_EVENTS_MAX);
        });
        capPairs(pairs, LIFE_STORY_PAIRS_MAX);

        // 前因位置：先記下每個原始位置對應的新位置（略過的項目不占位）
        const bigRaw: unknown[] = Array.isArray(raw.big) ? raw.big : [];
        const remap: Array<number | null> = [];
        const big: LifeStoryBigEvent[] = [];
        const causes: Array<number | null> = [];
        bigRaw.forEach((item: unknown, rawIdx: number) => {
            const ev = readBigEvent(item);
            remap[rawIdx] = ev ? big.length : null;
            if (!ev) return;
            big.push(ev);
            const c = isRecord(item) ? item.causeIndex : undefined;
            causes.push(typeof c === 'number' && Number.isInteger(c) && c >= 0 ? c : null);
        });
        const translated = big.map((ev, i): LifeStoryBigEvent => {
            const c = causes[i];
            const idx = c !== null && c < remap.length ? remap[c] : null;
            return { ...ev, causeIndex: idx === undefined ? null : idx };
        });
        return fitStory({ pairs, big: capBig(translated, LIFE_STORY_BIG_MAX) });
    } catch (_error) {
        return emptyLifeStory();
    }
}

/** 讀檔整理：壞資料略過、超量截斷、不丟例外 */
export function normalizeLifeGossip(raw: unknown): LifeGossipState {
    try {
        if (!isRecord(raw)) return emptyLifeGossip();
        const seenRaw: Record<string, unknown> = isRecord(raw.seen) ? raw.seen : {};
        const seen: Record<string, number> = {};
        Object.keys(seenRaw).forEach((k) => {
            const v = seenRaw[k];
            if (isId(k) && isSeason(v)) seen[k] = v;
        });
        capSeen(seen, LIFE_GOSSIP_SEEN_MAX);
        const claimed: string[] = [];
        if (Array.isArray(raw.claimed)) {
            raw.claimed.forEach((c: unknown) => {
                if (claimed.length < LIFE_GOSSIP_CLAIMED_MAX && isId(c) && claimed.indexOf(c) < 0) claimed.push(c);
            });
        }
        return fitGossip({ seen, claimed });
    } catch (_error) {
        return emptyLifeGossip();
    }
}

/**
 * 只在記憶體的對照（不存檔）：本次進場內大事的 happening.id → 它在 big 清單的位置。
 * 讀檔、重置時清空；清空後舊事件的前因一律查無，causeIndex 為 null。
 */
export class LifeStoryCauseMemory {
    private readonly positions = new Map<string, number>();

    /** 查前因在 big 的位置；查無回 null */
    public causeIndexOf(causeId: string | null): number | null {
        if (causeId === null) return null;
        const pos = this.positions.get(causeId);
        return pos === undefined ? null : pos;
    }

    /** 大事已寫入 big 後呼叫：dropped 為這次從最前面丟掉的筆數，newLength 為寫入後的長度 */
    public noted(happeningId: string, dropped: number, newLength: number): void {
        if (dropped > 0) {
            Array.from(this.positions.keys()).forEach((key) => {
                const next = (this.positions.get(key) ?? 0) - dropped;
                if (next < 0) this.positions.delete(key);
                else this.positions.set(key, next);
            });
        }
        this.positions.set(happeningId, newLength - 1);
    }

    public clear(): void {
        this.positions.clear();
    }
}

// ===== 同步旗標（資料檔 life-story-save.json，預設關；與結親旗標各自獨立） =====

/** 兩個選填存檔欄位（頂層鍵名）；旗標關閉時只留本機、不上傳 */
export const LIFE_STORY_SAVE_ROOTS: readonly string[] = ['lifeStory', 'lifeGossip'];

let syncOverride: boolean | null = null;

/** 同步旗標：預設讀 life-story-save.json 的 syncEnabled（缺值＝關）；測試可用 setLifeStorySyncEnabled 覆寫，傳 null 還原 */
export function isLifeStorySyncEnabled(): boolean {
    return syncOverride ?? (lifeStoryConfig as { syncEnabled?: boolean }).syncEnabled === true;
}

export function setLifeStorySyncEnabled(value: boolean | null): void {
    syncOverride = value;
}

/** 旗標關閉時，同步層要留在本機的頂層欄位；旗標開啟回空 */
export function lifeStoryHeldBackRoots(): readonly string[] {
    return isLifeStorySyncEnabled() ? [] : LIFE_STORY_SAVE_ROOTS;
}

/** 合併多份留本機欄位清單（去重、保留順序） */
export function unionHeldBackRoots(...lists: ReadonlyArray<readonly string[]>): string[] {
    const out: string[] = [];
    lists.forEach((list) => list.forEach((root) => { if (out.indexOf(root) < 0) out.push(root); }));
    return out;
}
