/**
 * RedLetterComposer — 紅顏書信「拼信」純邏輯（B 段網頁試玩與遊戲共用，不 import cc、不讀寫存檔）
 *
 * 範圍：
 * 1. 第 1～6 封走主線（sample 原文；無往事時走 alternateOpening 替代開頭）。
 * 2. 第 7 封起走六段拼湊：開頭、近況、提往事、回應上封回法、提問、結尾。
 * 3. 每段有 tone；相鄰段 tone 不相容就不接。近兩封用過的段落不重複（放寬時計數）。
 * 4. 往事只來自 situation.events（有勾才會出現）；沒勾的往事字句絕不出現。
 * 5. 信任由「基礎信任＋過去回法的加減」算出；tender 段需信任達門檻；mood low 不用 lively 段。
 * 6. 同樣的 situation、history、recent、rng 序列 → 輸出逐字相同（網頁與遊戲共用，parity 測試會比對）。
 *
 * 內容（sample、段落池、數值）全由呼叫端以 RedLetterContent 注入，本檔不內嵌任何台詞。
 */
import {
    allowedRedLetterKinds,
    RED_LETTER_MIN_BOND,
    type RedLetterEntry,
    type RedLetterKind,
} from './RedLetterLogic';

// ───────── 型別 ─────────

export type RedLetterSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type RedLetterMood = 'high' | 'normal' | 'low';
export type RedLetterEventKind = 'work' | 'gift' | 'battle' | 'festival' | 'neglect' | 'quarrel';
export type RedLetterTone = 'calm' | 'warm' | 'lively' | 'dry' | 'tender';
export type RedLetterSlot = 'open' | 'status' | 'memory' | 'reply' | 'question' | 'close';
export type RedLetterChoiceId = 'a' | 'b' | 'c';

/** 情況設定：網頁「情況設定」與遊戲接線共用的同一組欄位 */
export interface RedLetterSituation {
    personId: string;
    /** 第幾封（從 1 起） */
    seq: number;
    season: RedLetterSeason;
    /** 交情 0～100（與 FriendshipService 同一本帳） */
    friendship: number;
    /** 基礎信任 0～100；回法會加減 */
    trust: number;
    mood: RedLetterMood;
    /** 發生過的事（可複選；沒勾的往事不得出現在信裡） */
    events: RedLetterEventKind[];
    /** 年齡（null 為不明） */
    playerAge: number | null;
    personAge: number | null;
}

export interface RedLetterSegmentEntry {
    id: string;
    tone: RedLetterTone;
    text: string;
    /** memory 槽：none／event；reply 槽：prev／none；其餘槽不用 */
    needs?: 'none' | 'event' | 'prev';
    /** 以下為網頁日常段落才有的欄位（舊資料沒有就不限） */
    season?: RedLetterSeason | 'any';
    trustRange?: [number, number];
    /** 可接在哪些語氣之後（取代 toneCompat 的逐段判斷） */
    canFollowTones?: string[];
    /** memory 槽：此段對應的往事（沒有則任一往事皆可） */
    event?: RedLetterEventKind;
    /** question 槽：此段自帶的回法（沒有則用人物通用回法） */
    choices?: RedLetterChoiceText[];
}

export interface RedLetterChoiceText {
    id: RedLetterChoiceId;
    choiceZh: string;
    reactZh: string;
}

export interface RedLetterContent {
    sample: {
        characters: Array<{
            characterId: string;
            letters: Array<{
                letterNo: number;
                bodyZh: string;
                alternateOpening?: { altWhen: 'no-work' | 'no-gift'; bodyZh: string };
                choices: Array<{ id: RedLetterChoiceId; choiceZh: string; reactZh: string }>;
            }>;
        }>;
    };
    segments: {
        toneCompat: Record<RedLetterTone, RedLetterTone[]>;
        seasonWords: Record<RedLetterSeason, string>;
        trust: { base: number; min: number; max: number; tenderMin: number; choiceDelta: Record<RedLetterChoiceId, number> };
        events: Record<RedLetterEventKind, { label: string; fill: string; tone: RedLetterTone }>;
        noPrevLine: Record<string, string>;
        genericChoices: Record<string, RedLetterChoiceText[]>;
        people: Record<string, Record<RedLetterSlot, RedLetterSegmentEntry[]>>;
    };
}

/** 輸入紀錄：該人的歷來信（需含 choice）；recent 為近幾封用過的段落 id（舊→新，每封一組） */
export interface RedLetterComposeInput {
    content: RedLetterContent;
    situation: RedLetterSituation;
    history: readonly RedLetterEntry[];
    recent: readonly (readonly string[])[];
    rng: () => number;
    /** 網頁試玩用：強制走主線或拼信（遊戲不傳，維持依第幾封決定） */
    mode?: 'main' | 'composed';
}

export interface RedLetterComposedLine {
    slot: RedLetterSlot | 'body';
    segId: string;
    text: string;
    /** 「為什麼選這段」的白話說明（給「看這封怎麼拼的」用） */
    reason: string;
}

export interface RedLetterComposeResult {
    personId: string;
    seq: number;
    mode: 'main' | 'composed';
    lines: RedLetterComposedLine[];
    /** 信文：段落以換行相接，已替換所有佔位符 */
    text: string;
    /** 本封實際提到的往事（只會是 situation.events 的子集） */
    usedEvents: RedLetterEventKind[];
    segIds: string[];
    choices: RedLetterChoiceText[];
    trust: number;
    /** 寫信種類（年齡門檻）；浪漫類目前無段落池，只標示 */
    kinds: RedLetterKind[];
    /** 統計：放寬近期不重複、tone 放寬（不應發生，發生即要審） */
    recentRelaxed: number;
    toneFallback: number;
}

// ───────── 常數 ─────────

export const RED_LETTER_COMPOSE_MAIN_LINE_MAX = 6;
const RECENT_WINDOW = 2;
const EVENT_PICK_CHANCE = 0.6;
const CHOICE_IDS: readonly RedLetterChoiceId[] = ['a', 'b', 'c'];
const SLOT_ORDER: readonly RedLetterSlot[] = ['open', 'status', 'memory', 'reply', 'question', 'close'];

// ───────── 亂數 ─────────

/** 可重現的亂數（mulberry32）；回傳 [0,1) */
export function makeRedLetterRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ───────── 小工具 ─────────

function pick<T>(items: readonly T[], rng: () => number): T {
    return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

function clamp(n: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, n));
}

function toneOk(content: RedLetterContent, a: RedLetterTone, b: RedLetterTone): boolean {
    return content.segments.toneCompat[a]?.includes(b) === true;
}

function findCharacter(content: RedLetterContent, personId: string) {
    return content.sample.characters.find((c) => c.characterId === personId) ?? null;
}

/** 信任 = 基礎信任 + 過去每封回法的加減（只計有 choice 的信），夾在 min～max */
export function computeRedLetterTrust(
    base: number,
    history: readonly RedLetterEntry[],
    content: RedLetterContent,
): number {
    const t = content.segments.trust;
    let v = Number.isFinite(base) ? base : t.base;
    for (const e of history) {
        if (e.choice === undefined) continue;
        const id = CHOICE_IDS[e.choice];
        if (id) v += t.choiceDelta[id] ?? 0;
    }
    return clamp(Math.round(v), t.min, t.max);
}

/** 上一封已回答的 choice（seq 小於本封、最大者）；沒有則 null */
function previousAnswer(history: readonly RedLetterEntry[], seq: number): RedLetterEntry | null {
    let best: RedLetterEntry | null = null;
    for (const e of history) {
        if (e.seq < seq && e.choice !== undefined && (best === null || e.seq > best.seq)) best = e;
    }
    return best;
}

/** 上一封的回法對應的反應句；主線與拼信共用同一份 choices（主線取 sample，拼信取 genericChoices） */
function reactLineFor(content: RedLetterContent, personId: string, prev: RedLetterEntry | null): string | null {
    if (!prev || prev.choice === undefined) return null;
    const id = CHOICE_IDS[prev.choice];
    if (!id) return null;
    // 上一封若是拼信（網頁主線與日常交錯），回法對應的是 genericChoices，不是主線原文的選項
    const prevExt = prev as RedLetterEntry & { mode?: 'main' | 'composed'; react?: string };
    // 網頁試玩會把上一封實際選的回法反應存進 history.react，優先用它
    if (typeof prevExt.react === 'string') return prevExt.react;
    const prevMode = prevExt.mode;
    const fromMain = prevMode !== undefined ? prevMode === 'main' : prev.seq <= RED_LETTER_COMPOSE_MAIN_LINE_MAX;
    if (fromMain) {
        const ch = findCharacter(content, personId);
        const letter = ch?.letters.find((l) => l.letterNo === prev.seq);
        const choice = letter?.choices.find((c) => c.id === id);
        if (choice) return choice.reactZh;
    }
    const generic = content.segments.genericChoices[personId]?.find((c) => c.id === id);
    return generic ? generic.reactZh : null;
}

function fillPrev(text: string, prevLine: string): string {
    return text.split('{prevReplyLine}').join(prevLine);
}

// ───────── 主線（第 1～6 封） ─────────

function composeMainLine(input: RedLetterComposeInput): RedLetterComposeResult {
    const { content, situation, history } = input;
    const ch = findCharacter(content, situation.personId);
    const letter = ch?.letters.find((l) => l.letterNo === situation.seq);
    if (!ch || !letter) throw new Error(`red-letter: no main line for ${situation.personId} #${situation.seq}`);

    const prev = previousAnswer(history, situation.seq);
    const noPrev = content.segments.noPrevLine[situation.personId] ?? '';
    const prevLine = reactLineFor(content, situation.personId, prev) ?? noPrev;

    const usedEvents: RedLetterEventKind[] = [];
    let body = letter.bodyZh;
    let reason = '主線原文';
    if (letter.alternateOpening) {
        const need = letter.alternateOpening.altWhen === 'no-work' ? 'work' : 'gift';
        if (!situation.events.includes(need)) {
            body = letter.alternateOpening.bodyZh;
            reason = `替代開頭（未勾「${content.segments.events[need].label}」）`;
        }
    }
    if (body.includes('{lastWork}')) {
        if (situation.events.includes('work')) {
            body = body.split('{lastWork}').join(content.segments.events.work.fill);
            usedEvents.push('work');
        } else {
            body = body.split('{lastWork}').join('');
        }
    }
    if (body.includes('{lastGift}')) {
        if (situation.events.includes('gift')) {
            body = body.split('{lastGift}').join(content.segments.events.gift.fill);
            usedEvents.push('gift');
        } else {
            body = body.split('{lastGift}').join('');
        }
    }
    body = fillPrev(body, prevLine);

    const trust = computeRedLetterTrust(situation.trust, history, content);
    return {
        personId: situation.personId,
        seq: situation.seq,
        mode: 'main',
        lines: [{ slot: 'body', segId: `main.${situation.personId}.${situation.seq}`, text: body, reason }],
        text: body,
        usedEvents,
        segIds: [`main.${situation.personId}.${situation.seq}`],
        choices: letter.choices.map((c) => ({ id: c.id, choiceZh: c.choiceZh, reactZh: c.reactZh })),
        trust,
        kinds: allowedRedLetterKinds(situation.playerAge, situation.personAge),
        recentRelaxed: 0,
        toneFallback: 0,
    };
}

// ───────── 六段拼信（第 7 封起） ─────────

interface Pick {
    seg: RedLetterSegmentEntry;
    reason: string;
}

function composeSixSegments(input: RedLetterComposeInput): RedLetterComposeResult {
    const { content, situation, history, recent, rng } = input;
    const people = content.segments.people[situation.personId];
    if (!people) throw new Error(`red-letter: no segment pool for ${situation.personId}`);

    const trust = computeRedLetterTrust(situation.trust, history, content);
    const prev = previousAnswer(history, situation.seq);
    const prevLine = reactLineFor(content, situation.personId, prev);
    const noPrev = content.segments.noPrevLine[situation.personId] ?? '';
    const recentIds = new Set<string>();
    for (const group of recent.slice(-RECENT_WINDOW)) for (const id of group) recentIds.add(id);
    const eventTone = (k: RedLetterEventKind): RedLetterTone => content.segments.events[k].tone;
    const tenderMin = content.segments.trust.tenderMin;

    // 往事：有勾才有機會挑；挑到哪一件就只用那一件
    let memoryEvent: RedLetterEventKind | null = null;
    if (situation.events.length > 0 && rng() < EVENT_PICK_CHANCE) {
        memoryEvent = pick(situation.events, rng);
    }

    const picks: Pick[] = [];
    let memoryDropped = false;
    let recentRelaxed = 0;
    let toneFallback = 0;
    let prevTone: RedLetterTone | null = null;

    for (const slot of SLOT_ORDER) {
        const pool = people[slot] ?? [];
        const needsOk = (s: RedLetterSegmentEntry): boolean => {
            if (slot === 'memory') {
                return memoryEvent ? s.needs === 'event' && (!s.event || s.event === memoryEvent) : s.needs === 'none';
            }
            if (slot === 'reply') return prevLine !== null ? s.needs === 'prev' : s.needs !== 'prev';
            return true;
        };
        // 季節與信任區間（網頁日常段落才有；舊資料沒有這兩欄就不限）
        const seasonOk = (s: RedLetterSegmentEntry): boolean => !s.season || s.season === 'any' || s.season === situation.season;
        const trustOk = (s: RedLetterSegmentEntry): boolean => !s.trustRange || (trust >= s.trustRange[0] && trust <= s.trustRange[1]);
        const toneOkHere = (s: RedLetterSegmentEntry): boolean => {
            if (prevTone === null) return true;
            return s.canFollowTones ? s.canFollowTones.includes(prevTone) : toneOk(content, prevTone, s.tone);
        };
        const baseOk = (s: RedLetterSegmentEntry, useRecent: boolean): boolean => {
            if (!needsOk(s) || !seasonOk(s) || !trustOk(s)) return false;
            if (s.tone === 'tender' && trust < tenderMin) return false;
            if (situation.mood === 'low' && s.tone === 'lively') return false;
            if (useRecent && recentIds.has(s.id)) return false;
            if (slot === 'memory' && memoryEvent && !s.canFollowTones && !toneOk(content, s.tone, eventTone(memoryEvent))) return false;
            if (!toneOkHere(s)) return false;
            return true;
        };

        let cands = pool.filter((s) => baseOk(s, true));
        if (slot === 'memory' && memoryEvent !== null && cands.length === 0) {
            // 往事段在近期不重複與語氣下已無可用段：本封改不提往事，不重複用段
            memoryDropped = true;
            memoryEvent = null;
            cands = pool.filter((s) => baseOk(s, true));
        }
        if (cands.length === 0) {
            recentRelaxed++;
            cands = pool.filter((s) => baseOk(s, false));
        }
        if (cands.length === 0) {
            // tone 無解時放寬 tone（計數，理應為 0；發生即要審）；季節與信任仍守住
            toneFallback++;
            cands = pool.filter((s) => needsOk(s) && seasonOk(s) && trustOk(s) && (s.tone !== 'tender' || trust >= tenderMin));
        }
        let seg: RedLetterSegmentEntry | null = null;
        if (cands.length > 0) seg = pick(cands, rng);
        else if (slot === 'memory') {
            // 這封沒有可用的往事段：整段留空（不硬塞往事），信文略過空段
            seg = { id: `nomemory.${situation.personId}`, tone: prevTone ?? 'calm', text: '', needs: 'none' };
        } else if (slot === 'reply') {
            // 上一封沒回、池裡又沒有「不提回法」的接法：用沒回的口氣當這一段
            seg = { id: `noprev.${situation.personId}`, tone: prevTone ?? 'calm', text: '{prevReplyLine}', needs: 'none' };
        }
        if (seg === null) throw new Error(`red-letter: empty slot ${situation.personId}/${slot}`);

        let reason: string;
        if (slot === 'memory') {
            reason = memoryEvent
                ? `往事=${memoryEvent}（已勾；語氣 ${seg.tone} 與往事語氣相合）`
                : memoryDropped
                    ? '往事段近期已用且語氣不合，本封改不提往事'
                    : '沒提往事（未勾或沒擲中）';
        } else if (slot === 'reply') {
            reason = prevLine !== null ? '接上一封的回法' : '上一封沒回，用不提回法的接法';
        } else {
            reason = `語氣 ${seg.tone}${prevTone ? `，與前段 ${prevTone} 相合` : ''}`;
        }
        picks.push({ seg, reason });
        prevTone = seg.tone;
    }

    // 問題段若自帶回法（網頁日常段落），回法以它為準；否則用人物的通用回法
    const questionPick = picks[SLOT_ORDER.indexOf('question')];
    const choices = questionPick?.seg.choices ?? content.segments.genericChoices[situation.personId] ?? [];

    const usedEvents: RedLetterEventKind[] = memoryEvent ? [memoryEvent] : [];
    const lines: RedLetterComposedLine[] = picks.map((p, i) => {
        let text = p.seg.text;
        if (text.includes('{seasonWord}')) text = text.split('{seasonWord}').join(content.segments.seasonWords[situation.season]);
        if (memoryEvent) {
            const fill = content.segments.events[memoryEvent].fill;
            for (const ph of ['{lastWork}', '{lastGift}', '{lastBattle}', '{lastFestival}']) text = text.split(ph).join(fill);
            if (text.includes('{memoryLabel}')) text = text.split('{memoryLabel}').join(content.segments.events[memoryEvent].label);
        }
        // 上一封的反應：有佔位就填；沒有佔位（網頁日常段落）就接在本段最前面，只出現這一次
        if (SLOT_ORDER[i] === 'reply' && prevLine !== null && !p.seg.text.includes('{prevReplyLine}')) {
            text = `${prevLine} ${text}`;
        }
        text = fillPrev(text, prevLine ?? noPrev);
        return { slot: SLOT_ORDER[i], segId: p.seg.id, text, reason: p.reason };
    });
    const bodyLines = lines.filter((l) => l.text.length > 0);

    return {
        personId: situation.personId,
        seq: situation.seq,
        mode: 'composed',
        lines,
        text: bodyLines.map((l) => l.text).join('\n'),
        usedEvents,
        segIds: picks.map((p) => p.seg.id),
        choices,
        trust,
        kinds: allowedRedLetterKinds(situation.playerAge, situation.personAge),
        recentRelaxed,
        toneFallback,
    };
}

// ───────── 入口 ─────────

/** 拼一封信：第 1～6 封主線，7 起六段拼湊 */
export function composeRedLetter(input: RedLetterComposeInput): RedLetterComposeResult {
    const mode = input.mode ?? (input.situation.seq <= RED_LETTER_COMPOSE_MAIN_LINE_MAX ? 'main' : 'composed');
    if (mode === 'main') return composeMainLine(input);
    return composeSixSegments(input);
}

/** 交情是否達寄信門檻（沿用 A 段 RED_LETTER_MIN_BOND，供 UI 顯示用） */
export function bondAllowsLetter(friendship: number): boolean {
    return friendship >= RED_LETTER_MIN_BOND;
}
