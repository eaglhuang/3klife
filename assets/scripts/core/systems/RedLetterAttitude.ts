/**
 * RedLetterAttitude — 紅顏書信「態度第二版」純邏輯（網頁與遊戲共用，不 import cc、不讀寫存檔）
 *
 * 範圍：
 * 1. 態度四級：cold（冷淡）／normal（普通）／friendly（友好）／close（親近），由交情、信任、最近互動、心情算出。
 * 2. 態度決定話題比例與長短（topicPlan）：冷淡 1～2 段、不提問、可能不回；普通多講自己；友好約一半講你；親近以你為主。
 * 3. 「玩家常做的事」：近 30 天同一種互動 ≥ 3 次才算習慣（沒有習慣就不寫）。
 * 4. 「重大事件」：發生在本季或上一季內，只取一件（依優先序）；提過（key 進 mentioned）就不再重提。
 *
 * 規則：
 * - 所有數值與時間以「遊戲日」計（整數 day）；rng 由呼叫端注入。
 * - 個性差異由段落池（tag 個性＋態度）承接；本檔只算等級與話題計畫，不寫台詞。
 */
import type { RedLetterInteraction, RedLetterInteractionKind } from './RedLetterLogic';

// ───────── 常數 ─────────

/** 一季的遊戲日數（沿用季節制） */
export const ATTITUDE_DAYS_PER_SEASON = 90;
/** 四季（360 天）：重大事件優先期、近期互動判定期 */
export const ATTITUDE_RECENT_DAYS = ATTITUDE_DAYS_PER_SEASON * 4;
/** 近況加分：最近互動幾天內給滿分／半分 */
export const ATTITUDE_RECENT_FULL_DAYS = 7;
export const ATTITUDE_RECENT_HALF_DAYS = 30;
/** 習慣判定：近 N 天、同一種互動次數 ≥ M */
export const HABIT_WINDOW_DAYS = 30;
export const HABIT_MIN_COUNT = 3;
/** 冷淡時可能不回信的機率（由呼叫端擲骰用，本檔只給數值） */
export const COLD_NO_REPLY_CHANCE = 0.3;

export const ATTITUDE_LEVELS = ['cold', 'normal', 'friendly', 'close'] as const;
export type RedLetterAttitudeLevel = (typeof ATTITUDE_LEVELS)[number];

export const ATTITUDE_LEVEL_LABEL: Record<RedLetterAttitudeLevel, string> = {
    cold: '冷淡',
    normal: '普通',
    friendly: '友好',
    close: '親近',
};

export type RedLetterAttitudeMood = 'high' | 'normal' | 'low';

export const MAJOR_EVENT_KINDS = [
    'battle-win',
    'battle-loss',
    'city-lost',
    'promotion',
    'wedding',
    'birth',
    'funeral',
    'school-enter',
    'school-grad',
    'other',
] as const;
export type RedLetterMajorKind = (typeof MAJOR_EVENT_KINDS)[number];

/** 重大事件（由遊戲或試玩情況注入）；day 為發生的遊戲日 */
export interface RedLetterMajorEvent {
    kind: RedLetterMajorKind;
    day: number;
    /** 事件的當事人（成婚的對象、過世的人）；沒有就不判防呆 */
    subjectId?: string;
}

/** 態度計算輸入 */
export interface RedLetterAttitudeInput {
    /** 交情 0～100（與 FriendshipService 同一本帳） */
    friendship: number;
    /** 基礎信任 0～100 */
    trust: number;
    mood: RedLetterAttitudeMood;
    /** 最近一次互動的遊戲日；從未互動為 null */
    lastInteractionDay: number | null;
    /** 今天的遊戲日 */
    today: number;
    /** 冷落或吵架（或冷落後未回暖）：態度降一級，最多到冷淡；交情高的人只是鬧脾氣 */
    recentNegative?: boolean;
}

export interface RedLetterAttitudeResult {
    level: RedLetterAttitudeLevel;
    /** 0～110 的綜合分（越高越親近） */
    score: number;
    /** 白話原因，給試玩工具顯示「為什麼是這個態度」 */
    reasons: string[];
}

/** 話題計畫：依態度決定段數上限、可否提問、自己／你的比例 */
export interface RedLetterTopicPlan {
    level: RedLetterAttitudeLevel;
    /** 段數上限（含開頭與結尾） */
    maxParagraphs: number;
    allowQuestion: boolean;
    /** 提問機率（allowQuestion 為 false 時無效） */
    questionChance: number;
    /** 講自己的比例（0～1；其餘講你） */
    selfShare: number;
    /** 冷淡才為 true：可能不回（由呼叫端依 COLD_NO_REPLY_CHANCE 擲骰） */
    mayNoReply: boolean;
    /** 親近才為 true：記得小事、主動關心 */
    caresFirst: boolean;
}

export interface RedLetterHabit {
    kind: RedLetterInteractionKind;
    count: number;
}

export interface RedLetterPendingMajor {
    kind: RedLetterMajorKind;
    day: number;
    /** 已提過記錄用的鍵：kind@day */
    key: string;
    /** 距今天數（today - day）；「當季有大事」以 90 天為界，90～360 天只用「前陣子」「今年」說法 */
    ageDays?: number;
    /** 當事人（同 RedLetterMajorEvent.subjectId） */
    subjectId?: string;
}

// ───────── 態度等級 ─────────

const CLASS_THRESHOLDS = { normal: 35, friendly: 60, close: 80 } as const;

/** 最近互動加分：0～30（7 天內滿分、30 天內半分、更久或從未為 0） */
function recencyPoints(lastDay: number | null, today: number): { points: number; ago: number | null } {
    if (lastDay === null) return { points: 0, ago: null };
    const ago = Math.max(0, today - lastDay);
    if (ago <= ATTITUDE_RECENT_FULL_DAYS) return { points: 30, ago };
    if (ago <= ATTITUDE_RECENT_HALF_DAYS) return { points: 15, ago };
    return { points: 0, ago };
}

/** 由交情、信任、最近互動、心情算出態度四級與原因 */
export function computeAttitude(input: RedLetterAttitudeInput): RedLetterAttitudeResult {
    const friendship = clampNum(input.friendship, 0, 100);
    const trust = clampNum(input.trust, 0, 100);
    const friendPts = friendship * 0.5;
    const trustPts = trust * 0.2;
    const { points: recentPts, ago } = recencyPoints(input.lastInteractionDay, input.today);
    const moodPts = input.mood === 'high' ? 10 : input.mood === 'low' ? -15 : 0;
    const score = friendPts + trustPts + recentPts + moodPts;

    const baseLevel: RedLetterAttitudeLevel = score < CLASS_THRESHOLDS.normal
        ? 'cold'
        : score < CLASS_THRESHOLDS.friendly
            ? 'normal'
            : score < CLASS_THRESHOLDS.close
                ? 'friendly'
                : 'close';
    const level: RedLetterAttitudeLevel = input.recentNegative
        ? ATTITUDE_LEVELS[Math.max(0, ATTITUDE_LEVELS.indexOf(baseLevel) - 1)]
        : baseLevel;

    const reasons = [
        `交情 ${friendship}（+${fmt(friendPts)}）`,
        `信任 ${trust}（+${fmt(trustPts)}）`,
        ago === null
            ? '最近沒有互動（+0）'
            : `最近一次互動 ${ago} 天前（+${recentPts}）`,
        `心情 ${input.mood === 'high' ? '好' : input.mood === 'low' ? '低落' : '平常'}（${moodPts >= 0 ? '+' : ''}${moodPts}）`,
        `綜合 ${fmt(score)} → ${ATTITUDE_LEVEL_LABEL[level]}`,
    ];
    if (input.recentNegative) reasons.push('冷落或吵架：態度降一級（最多到冷淡）');
    return { level, score: Math.round(score * 10) / 10, reasons };
}

// ───────── 話題計畫 ─────────

const PLANS: Record<RedLetterAttitudeLevel, Omit<RedLetterTopicPlan, 'level'>> = {
    cold: { maxParagraphs: 2, allowQuestion: false, questionChance: 0, selfShare: 1, mayNoReply: true, caresFirst: false },
    normal: { maxParagraphs: 4, allowQuestion: true, questionChance: 0.35, selfShare: 0.7, mayNoReply: false, caresFirst: false },
    friendly: { maxParagraphs: 5, allowQuestion: true, questionChance: 0.8, selfShare: 0.5, mayNoReply: false, caresFirst: false },
    close: { maxParagraphs: 5, allowQuestion: true, questionChance: 1, selfShare: 0.3, mayNoReply: false, caresFirst: true },
};

/** 態度對應的話題計畫（回傳新物件，呼叫端可自由改） */
export function topicPlanFor(level: RedLetterAttitudeLevel): RedLetterTopicPlan {
    return { level, ...PLANS[level] };
}

// ───────── 玩家常做的事（習慣） ─────────

const HABIT_TIE_ORDER: readonly RedLetterInteractionKind[] = ['work', 'battle', 'gift', 'festival'];

/**
 * 近 HABIT_WINDOW_DAYS 天內，同一種互動次數最多且 ≥ HABIT_MIN_COUNT 才算習慣；否則 null。
 * 同次數時依 work → battle → gift → festival 取先者（固定，便於重現）。
 */
export function playerHabit(
    interactions: readonly RedLetterInteraction[],
    today: number,
    windowDays: number = HABIT_WINDOW_DAYS,
    minCount: number = HABIT_MIN_COUNT,
): RedLetterHabit | null {
    const counts = new Map<RedLetterInteractionKind, number>();
    for (const it of interactions) {
        if (it.day > today || today - it.day > windowDays) continue;
        counts.set(it.kind, (counts.get(it.kind) ?? 0) + 1);
    }
    let best: RedLetterHabit | null = null;
    for (const kind of HABIT_TIE_ORDER) {
        const count = counts.get(kind) ?? 0;
        if (count < minCount) continue;
        if (best === null || count > best.count) best = { kind, count };
    }
    return best;
}

/** 最近一次互動的遊戲日（同一人）；沒有為 null */
export function lastInteractionDayOf(interactions: readonly RedLetterInteraction[], today: number): number | null {
    let last: number | null = null;
    for (const it of interactions) {
        if (it.day > today) continue;
        if (last === null || it.day > last) last = it.day;
    }
    return last;
}

/**
 * 最近一次互動（種類＋遊戲日）：取日期最近的一筆（同日取先出現者）；沒有為 null。
 * 信中「最近互動」一句以此為準（不加新欄位，直接用情境互動紀錄）。
 */
export function lastInteractionOf(
    interactions: readonly RedLetterInteraction[],
    today: number,
): { kind: RedLetterInteractionKind; day: number; id?: string } | null {
    let last: { kind: RedLetterInteractionKind; day: number; id?: string } | null = null;
    for (const it of interactions) {
        if (it.day > today) continue;
        if (last === null || it.day > last.day) last = { kind: it.kind, day: it.day, id: it.id };
    }
    return last;
}

// ───────── 重大事件 ─────────

/** 重大事件的鍵（用於「提過就不再重提」記錄） */
export function majorEventKey(ev: RedLetterMajorEvent): string {
    return `${ev.kind}@${ev.day}`;
}

/** 大事窗口：本季或上一季（以季為單位；day 以「季序 × 90」表示，見 majorSeasonOf） */
export const MAJOR_WINDOW_SEASONS = 2;

/** 大事優先序（數字大者優先）：喪事 > 成婚 > 失城／戰敗 > 勝仗 > 升遷；其餘種類最低 */
export const MAJOR_PRIORITY: Readonly<Record<RedLetterMajorKind, number>> = {
    funeral: 9,
    wedding: 8,
    'city-lost': 7,
    'battle-loss': 7,
    'battle-win': 5,
    promotion: 4,
    birth: 3,
    'school-enter': 2,
    'school-grad': 2,
    other: 1,
};

/** 大事發生的季序（day 以季序 × 90 表示） */
export function majorSeasonOf(day: number): number {
    return Math.floor(day / ATTITUDE_DAYS_PER_SEASON);
}

/**
 * 挑出待提的重大事件：發生在「本季或上一季」內（windowSeasons 季）、未提過；
 * 只取一件，依 MAJOR_PRIORITY 最重者，同級取最近者。mentioned 為已提過的鍵清單（majorEventKey）。
 */
export function pendingMajorEvent(
    events: readonly RedLetterMajorEvent[],
    today: number,
    mentioned: readonly string[],
    windowSeasons: number = MAJOR_WINDOW_SEASONS,
): RedLetterPendingMajor | null {
    const done = new Set(mentioned);
    const nowSeason = majorSeasonOf(today);
    let best: RedLetterMajorEvent | null = null;
    for (const ev of events) {
        if (ev.day > today || majorSeasonOf(ev.day) < nowSeason - (windowSeasons - 1)) continue;
        if (done.has(majorEventKey(ev))) continue;
        if (best === null || MAJOR_PRIORITY[ev.kind] > MAJOR_PRIORITY[best.kind]
            || (MAJOR_PRIORITY[ev.kind] === MAJOR_PRIORITY[best.kind] && ev.day > best.day)) best = ev;
    }
    return best ? { kind: best.kind, day: best.day, key: majorEventKey(best), ageDays: today - best.day, ...(best.subjectId ? { subjectId: best.subjectId } : {}) } : null;
}

/** 近四季內是否有互動（「近四季有互動就至少提到一段」的判定用） */
export function hasRecentInteraction(
    interactions: readonly RedLetterInteraction[],
    today: number,
    recentDays: number = ATTITUDE_RECENT_DAYS,
): boolean {
    return interactions.some((it) => it.day <= today && today - it.day <= recentDays);
}

// ───────── 語氣對照（細語氣 → 標準語氣） ─────────

/** 標準語氣（段落池的語氣鏈只用這 5 個） */
export const STANDARD_TONES = ['calm', 'warm', 'lively', 'dry', 'tender'] as const;
export type RedLetterStandardTone = (typeof STANDARD_TONES)[number];

/**
 * 細語氣 → 標準語氣（單一對照表）。細語氣保留在段落資料裡（那是人物個性），
 * 只在判斷「前後語氣能否相接」時換成標準語氣。一個細語氣最多對到 2 個標準語氣。
 */
export const FINE_TONE_MAP: Readonly<Record<string, readonly RedLetterStandardTone[]>> = {
    playful: ['lively'],
    dry_humor: ['dry'],
    gentle: ['calm', 'tender'],
};

/** 語氣的標準語氣集合：標準語氣回傳自己；細語氣查對照表；都不是回傳空陣列 */
export function standardTonesOf(tone: string): readonly RedLetterStandardTone[] {
    if ((STANDARD_TONES as readonly string[]).indexOf(tone) >= 0) return [tone as RedLetterStandardTone];
    return Object.prototype.hasOwnProperty.call(FINE_TONE_MAP, tone) ? FINE_TONE_MAP[tone] : [];
}

/** 資料檢查用：語氣是否為標準 5 個或在對照表內 */
export function isKnownTone(tone: string): boolean {
    return standardTonesOf(tone).length > 0;
}

// ───────── 小工具 ─────────

function clampNum(n: number, lo: number, hi: number): number {
    if (!Number.isFinite(n)) return lo;
    return Math.max(lo, Math.min(hi, n));
}

function fmt(n: number): string {
    return String(Math.round(n * 10) / 10);
}

// ───────── 態度第二版：冷淡 6 封與和好 3 封（整封固定信） ─────────

export interface RedLetterFixedLetter {
    id: string;
    attitude?: string;
    trigger?: string;
    bodyZh: string;
}

/** 冷淡整封：依「已寄出的冷淡封數」順序取，取完循環；沒有池則 null */
export function pickColdLetter(
    pool: readonly RedLetterFixedLetter[] | undefined,
    coldSent: number,
): RedLetterFixedLetter | null {
    if (!pool || pool.length === 0) return null;
    const n = Math.max(0, Math.floor(coldSent));
    return pool[n % pool.length];
}

/** 和好整封：依「已寄出的和好封數」順序取；沒有池則 null（觸發條件由呼叫端決定） */
export function pickReconcileLetter(
    pool: readonly RedLetterFixedLetter[] | undefined,
    reconcileSent: number,
): RedLetterFixedLetter | null {
    if (!pool || pool.length === 0) return null;
    const n = Math.max(0, Math.floor(reconcileSent));
    return pool[n % pool.length];
}
