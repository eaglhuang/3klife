/**
 * LifeSchedule — 作息接口與第一版公式（純 TS，不依賴 cc；手機離線可算，也是日後其他算法的備援）。
 *
 * 先排不能動的（任務、出征、出巡、學府、工時），空檔才算分數：
 *   天生 ＋ 養成 ＋ 大事 ＋ 朋友 ＋ 玩家 ＋ 季節 ＋ 固定種子的小隨機。
 * 同一份輸入一定得到同一份輸出；每格附原因代號。
 * 範本、全球統計、AI 等算法只留 ScheduleProvider 介面。
 */
import { LIFE_TRAITS, type LifeEventType, type LifeTrait, type TraitVector } from './LifeProfileCodec';
import type { ScheduleEntry, SchedulePeriod, SchedulePersona, ScheduleRole, ScheduleTable } from './HeroScheduleTable';

export const SCHEDULE_PERIODS: readonly SchedulePeriod[] = ['morning', 'noon', 'afternoon', 'evening', 'night'];
export const HOME_PLACE = 'home_lord_mansion';
/** 未滿此齡不喝酒、不出征、不打工 */
export const ADULT_AGE = 16;
/** 未滿此齡是幼兒：只在家或跟著長輩 */
export const INFANT_AGE = 6;

export type FixedKind = 'quest' | 'expedition' | 'tour' | 'academy' | 'work';

export type ScheduleReason =
    | `fixed.${FixedKind}`
    | 'innate' | 'named' | 'trait' | 'season' | 'player' | 'family' | 'rest'
    | 'friend.pull' | 'child.home' | 'child.withParent'
    | `event.${LifeEventType}`;

export interface ScheduleSlot {
    /** 遊戲內第幾天 */
    day: number;
    period: SchedulePeriod;
    locationId: string;
    activity: string;
    companionId: string | null;
    reason: ScheduleReason;
    /** 原因相關對象（拉人的朋友、過世的親人…） */
    reasonRef: string | null;
}

export interface ScheduleSubject {
    id: string;
    name: string;
    persona: SchedulePersona;
    role: ScheduleRole;
    age: number;
    married: boolean;
    /** 外向程度 0～100 */
    sociability: number;
    /** 天生傾向（不存檔） */
    innate: TraitVector;
    /** 養成差值（存檔） */
    delta: Partial<TraitVector>;
}

export interface ScheduleFriend {
    id: string;
    /** 好感 0～100 */
    friendship: number;
    sociability: number;
    /** 朋友同一段日子的行程 */
    slots: readonly ScheduleSlot[];
}

export interface ScheduleInput {
    seed: string;
    startDay: number;
    days: number;
    /** 0 春、1 夏、2 秋、3 冬 */
    season: number;
    subject: ScheduleSubject;
    table: ScheduleTable;
    /** 最近大事；day 為發生日，weight 為分量（省略＝1，例如好友過世給 0.4） */
    events: ReadonlyArray<{ type: LifeEventType; day: number; targetId?: string; weight?: number }>;
    /** 最近互動摘要 */
    player?: { trainOrders?: number; studyOrders?: number; workOrders?: number; daysSinceSeen?: number };
    friends?: readonly ScheduleFriend[];
    /** 長輩當天行程（小孩跟著走） */
    parents?: readonly ScheduleFriend[];
    fixed?: ReadonlyArray<{ day: number; period: SchedulePeriod; kind: FixedKind; locationId: string }>;
    /** 前一天的行程（避免天天做一樣的事） */
    previous?: readonly ScheduleSlot[];
    /** 可去的地點；省略表示全部可去 */
    locations?: readonly string[];
}

export interface ScheduleResult {
    slots: ScheduleSlot[];
    /** 被拉去做不熟的事而養出的傾向變化，由呼叫端寫回檔案 */
    nudges: Array<{ trait: LifeTrait; delta: number; by: string }>;
}

export interface ScheduleProvider {
    readonly id: string;
    plan(input: ScheduleInput): ScheduleResult | Promise<ScheduleResult>;
}

/** 固定種子亂數：同一組鍵永遠同一個 0～1 */
export function scheduleRoll(key: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < key.length; i++) {
        h ^= key.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    return (h >>> 0) / 4294967296;
}

export function zeroTraits(): TraitVector {
    return { work: 0, martial: 0, study: 0, social: 0, fun: 0, family: 0, adventure: 0, rest: 0 };
}

export interface InnateFacts {
    str: number;
    int: number;
    pol: number;
    cha: number;
    persona: SchedulePersona;
}

const PERSONA_BIAS: Readonly<Record<SchedulePersona, Partial<TraitVector>>> = {
    P_BOLD: { martial: 10, fun: 8, adventure: 8, study: -8 },
    P_CALM: { study: 10, rest: 5, fun: -5 },
    P_WITTY: { social: 10, fun: 8, work: -3 },
    P_PROUD: { martial: 6, adventure: 6, social: -6 },
};

export function innateTraits(f: InnateFacts): TraitVector {
    const t = zeroTraits();
    const scale = (v: number): number => Math.round((v - 60) / 2);
    t.martial = scale(f.str);
    t.study = scale(f.int);
    t.work = scale(f.pol);
    t.social = scale(f.cha);
    for (const k of LIFE_TRAITS) t[k] = Math.max(-25, Math.min(25, t[k] + (PERSONA_BIAS[f.persona][k] ?? 0)));
    return t;
}

/** 新生兒天生傾向：父 40%、母 40%、自己的隨機 20% */
export function childInnateTraits(father: TraitVector, mother: TraitVector, seed: string): TraitVector {
    const t = zeroTraits();
    for (const k of LIFE_TRAITS) t[k] = Math.round(father[k] * 0.4 + mother[k] * 0.4 + (scheduleRoll(`${seed}|${k}`) * 50 - 25) * 0.2);
    return t;
}

/** 沒有特例時由數值推個性與定位 */
export function personaFromStats(f: { str: number; int: number; cha: number }): SchedulePersona {
    if (f.str >= 95) return 'P_PROUD';
    if (f.str > f.int + 8) return 'P_BOLD';
    return f.cha >= f.int ? 'P_WITTY' : 'P_CALM';
}

export function roleFromStats(f: { str: number; int: number; pol: number; female: boolean; combat: boolean }): ScheduleRole {
    if (f.female && f.combat) return 'female_general';
    if (f.combat || f.str >= Math.max(f.int, f.pol)) return 'warrior';
    return f.int >= f.pol ? 'strategist' : 'official';
}

const PLACE_TRAITS: Readonly<Record<string, readonly LifeTrait[]>> = {
    mil_barracks: ['martial'], mil_arena: ['martial', 'adventure'], mil_range: ['martial'], mil_city: ['work'], mil_granary: ['work'],
    gov_office: ['work'], gov_strategy: ['work', 'study'], gov_library: ['study'], gov_hall: ['work', 'social'], gov_stable: ['work'], gov_vault: ['work'],
    mkt_tavern: ['social', 'fun'], mkt_teahouse: ['social', 'rest'], mkt_inn: ['rest'], mkt_street: ['fun', 'social'], mkt_smithy: ['work', 'martial'],
    mkt_tailor: ['fun'], mkt_bookshop: ['study'], mkt_pharmacy: ['work'], mkt_grocery: ['fun'], mkt_clinic: ['work'], mkt_theater: ['fun'],
    mkt_guild: ['work', 'adventure'], mkt_pawn: ['fun'], mkt_carpenter: ['work'], mkt_bath: ['rest'],
    edu_temple: ['study'], out_bamboo: ['adventure', 'rest'], home_lord_mansion: ['family', 'rest'],
};
/** 小孩可以跟著大人去的地方（其餘一律不帶） */
const CHILD_PLACES: ReadonlySet<string> = new Set([HOME_PLACE, 'mkt_street', 'mkt_teahouse', 'mkt_bookshop', 'mkt_tailor', 'mkt_grocery', 'mkt_clinic', 'mkt_bath', 'edu_temple']);

interface Candidate {
    entry: ScheduleEntry;
    periods: readonly SchedulePeriod[];
}

const DAY: readonly SchedulePeriod[] = ['morning', 'noon', 'afternoon'];
const AWAKE: readonly SchedulePeriod[] = ['morning', 'noon', 'afternoon', 'evening'];
const extra = (locationId: string, activity: string, periods: readonly SchedulePeriod[], companionRule = 'solo'): Candidate => ({ entry: { locationId, activity, companionRule }, periods });

/** 資料表以外的一般選項，讓傾向與大事改得了作息 */
const EXTRAS: readonly Candidate[] = [
    extra('mil_arena', 'solo_training', ['morning', 'afternoon', 'evening', 'night']),
    extra('mil_range', 'archery_practice', DAY),
    extra('mkt_bookshop', 'read_scrolls', ['afternoon', 'evening']),
    extra('edu_temple', 'quiet_prayer', ['morning', 'evening']),
    extra('mkt_tavern', 'drink_alone', ['evening', 'night']),
    extra('mkt_tavern', 'drink_social', ['noon', 'evening'], 'friend'),
    extra('mkt_teahouse', 'tea_and_chat', ['noon', 'afternoon'], 'friend'),
    extra('mkt_street', 'stroll_market', AWAKE, 'friend'),
    extra('mkt_theater', 'watch_opera', ['evening'], 'friend'),
    extra('mkt_bath', 'relax_bath', ['afternoon', 'evening']),
    extra('mkt_smithy', 'parttime_work', ['morning', 'afternoon']),
    extra('out_bamboo', 'walk_outside', ['morning', 'afternoon']),
    extra(HOME_PLACE, 'time_with_family', ['noon', 'evening', 'night']),
];

/** 大事影響：地點或活動 → 加分；fadeDays 內線性淡去 */
const EVENT_EFFECTS: Readonly<Partial<Record<LifeEventType, { fadeDays: number; bonus: (c: ScheduleEntry, persona: SchedulePersona) => number }>>> = {
    kinDeath: {
        fadeDays: 60,
        bonus: (c, persona) => {
            if (c.activity === 'solo_training') return persona === 'P_CALM' ? 35 : 55;
            if (c.activity === 'quiet_prayer') return persona === 'P_CALM' ? 55 : 35;
            if (c.activity === 'drink_alone') return persona === 'P_BOLD' ? 40 : 15;
            return PLACE_TRAITS[c.locationId]?.includes('fun') ? -30 : 0;
        },
    },
    defeat: {
        fadeDays: 12,
        bonus: (c, persona) => {
            if (c.activity === 'drink_alone') return 35;
            if (c.activity === 'relax_bath' || c.locationId === 'mkt_inn') return 20;
            return c.activity === 'solo_training' && (persona === 'P_PROUD' || persona === 'P_BOLD') ? 30 : 0;
        },
    },
    bigWin: { fadeDays: 8, bonus: (c) => (c.activity === 'drink_social' ? 30 : 0) },
    married: { fadeDays: 45, bonus: (c) => (c.locationId === HOME_PLACE ? 45 : 0) },
    childBorn: { fadeDays: 45, bonus: (c) => (c.locationId === HOME_PLACE ? 50 : 0) },
    sworn: { fadeDays: 20, bonus: (c) => (c.activity === 'drink_social' ? 20 : 0) },
    captured: { fadeDays: 20, bonus: (c) => (c.locationId === 'mkt_inn' || c.activity === 'relax_bath' ? 20 : 0) },
    promoted: { fadeDays: 12, bonus: (c) => (PLACE_TRAITS[c.locationId]?.includes('work') ? 18 : 0) },
};

const SCORE = { table: 30, named: 55, noise: 22, repeat: 14, nightRest: 45, friendThreshold: 30, nudgeChance: 1 / 3, eventSlotsPerDay: 2 };

const traitValue = (s: ScheduleSubject, t: LifeTrait): number => s.innate[t] + (s.delta[t] ?? 0);
const average = (traits: readonly LifeTrait[], f: (t: LifeTrait) => number): number => (traits.length === 0 ? 0 : traits.reduce((a, t) => a + f(t), 0) / traits.length);

interface Scored {
    entry: ScheduleEntry;
    score: number;
    reason: ScheduleReason;
    ref: string | null;
}

function scoreCandidate(input: ScheduleInput, day: number, period: SchedulePeriod, entry: ScheduleEntry, base: number, named: boolean, last: string): Scored {
    const s = input.subject;
    const traits = PLACE_TRAITS[entry.locationId] ?? [];
    const innate = average(traits, (t) => s.innate[t]);
    const grown = average(traits, (t) => s.delta[t] ?? 0);
    let event = 0;
    let eventType: LifeEventType | null = null;
    let eventRef: string | null = null;
    for (const e of input.events) {
        const effect = EVENT_EFFECTS[e.type];
        const age = day - e.day;
        if (!effect || age < 0 || age >= effect.fadeDays) continue;
        const v = effect.bonus(entry, s.persona) * (1 - age / effect.fadeDays) * (e.weight ?? 1);
        event += v;
        if (v > 0 && (eventType === null || e.type === 'kinDeath')) { eventType = e.type; eventRef = e.targetId ?? null; }
    }
    const p = input.player;
    let player = 0;
    if (p) {
        if (traits.includes('martial')) player += Math.min(20, (p.trainOrders ?? 0) * 4);
        if (traits.includes('study')) player += Math.min(20, (p.studyOrders ?? 0) * 4);
        if (traits.includes('work')) player += Math.min(20, (p.workOrders ?? 0) * 4);
        if (traits.includes('social') && (p.daysSinceSeen ?? 0) > 5) player += 14;
    }
    // 冬天少往外跑、夏天傍晚愛出門
    let season = 0;
    if (input.season === 3 && (entry.locationId === 'out_bamboo' || entry.locationId === 'mil_range')) season = -10;
    if (input.season === 1 && period === 'evening' && entry.locationId === 'mkt_street') season = 8;
    const nightRest = period === 'night' && traits.includes('rest') ? SCORE.nightRest : 0;
    const noise = scheduleRoll(`${input.seed}|${s.id}|${day}|${period}|${entry.locationId}|${entry.activity}`) * SCORE.noise;
    const repeat = last === entry.activity && period !== 'night' ? SCORE.repeat : 0;
    const score = base + innate * 0.6 + grown + event + player + season + nightRest + noise - repeat;
    let reason: ScheduleReason = 'innate';
    let ref: string | null = null;
    if (eventType && event >= 10) { reason = `event.${eventType}`; ref = eventRef; }
    else if (player >= 10) reason = 'player';
    else if (grown >= 4) reason = 'trait';
    else if (named) reason = 'named';
    else if (season !== 0) reason = 'season';
    else if (entry.locationId === HOME_PLACE) reason = 'family';
    else if (nightRest > 0) reason = 'rest';
    return { entry, score, reason, ref };
}

function childSlot(input: ScheduleInput, day: number, period: SchedulePeriod): ScheduleSlot {
    const s = input.subject;
    const roll = scheduleRoll(`${input.seed}|${s.id}|${day}|${period}|child`);
    const slot = (locationId: string, activity: string, reason: ScheduleReason, companionId: string | null): ScheduleSlot =>
        ({ day, period, locationId, activity, companionId, reason, reasonRef: companionId });
    const parents = input.parents ?? [];
    const carer = parents.length > 0 ? parents[Math.floor(scheduleRoll(`${input.seed}|${s.id}|${day}|carer`) * parents.length)].id : null;
    if (period === 'night') return slot(HOME_PLACE, 'sleep', 'child.home', carer);
    const theirs = parents.find((x) => x.id === carer)?.slots.find((x) => x.day === day && x.period === period);
    if (theirs && CHILD_PLACES.has(theirs.locationId) && roll < 0.45) return slot(theirs.locationId, 'follow_elder', 'child.withParent', carer);
    if (s.age < INFANT_AGE) {
        const acts = ['nap', 'nurse_and_play', 'babble_play'];
        return slot(HOME_PLACE, acts[Math.floor(roll * acts.length)], 'child.home', carer);
    }
    const kid: ReadonlyArray<[string, string, LifeTrait]> = [['edu_temple', 'child_study', 'study'], ['mkt_street', 'child_play', 'fun'], [HOME_PLACE, 'help_at_home', 'family'], [HOME_PLACE, 'play_sword', 'martial']];
    let best = kid[0];
    let bestScore = -Infinity;
    for (const k of kid) {
        const score = traitValue(s, k[2]) + scheduleRoll(`${input.seed}|${s.id}|${day}|${period}|${k[1]}`) * 40;
        if (score > bestScore) { best = k; bestScore = score; }
    }
    return slot(best[0], best[1], 'trait', null);
}

export const formulaScheduleProvider: ScheduleProvider & { plan(input: ScheduleInput): ScheduleResult } = {
    id: 'formula.v1',
    plan(input: ScheduleInput): ScheduleResult {
        const s = input.subject;
        const child = s.age < ADULT_AGE;
        const open = input.locations ? new Set(input.locations) : null;
        const named = input.table.named(s.name);
        const out: ScheduleResult = { slots: [], nudges: [] };
        const lastByPeriod: Partial<Record<SchedulePeriod, string>> = {};
        for (const x of input.previous ?? []) lastByPeriod[x.period] = x.activity;
        for (let day = input.startDay; day < input.startDay + input.days; day++) {
            let pulled = false;
            // 大事最多左右一天兩格，其餘照常過日子
            let eventSlots = 0;
            for (const period of SCHEDULE_PERIODS) {
                const fixed = child ? undefined : input.fixed?.find((f) => f.day === day && f.period === period);
                if (fixed) {
                    out.slots.push({ day, period, locationId: fixed.locationId, activity: fixed.kind, companionId: null, reason: `fixed.${fixed.kind}`, reasonRef: null });
                    continue;
                }
                if (child) { out.slots.push(childSlot(input, day, period)); continue; }
                const last = lastByPeriod[period] ?? '';
                const candidates: Array<{ entry: ScheduleEntry; base: number; named: boolean }> = [];
                const table = input.table.base(s.persona, s.role, period);
                if (table) candidates.push({ entry: table, base: SCORE.table, named: false });
                if (named && named.period === period) candidates.push({ entry: named.entry, base: SCORE.named, named: true });
                for (const c of EXTRAS) {
                    if (!c.periods.includes(period)) continue;
                    if (c.entry.locationId === HOME_PLACE && !s.married) continue;
                    candidates.push({ entry: c.entry, base: 0, named: false });
                }
                let best: Scored | null = null;
                for (const c of candidates) {
                    // 資料表的「回營」「宿客棧」：已結親者改回家
                    const entry = s.married && period === 'night' && c.entry.activity.startsWith('rest_') ? { locationId: HOME_PLACE, activity: 'rest_home', companionRule: 'solo' } : c.entry;
                    if (open && !open.has(entry.locationId)) continue;
                    const scored = scoreCandidate(eventSlots < SCORE.eventSlotsPerDay ? input : { ...input, events: [] }, day, period, entry, c.base, c.named, last);
                    if (!best || scored.score > best.score) best = scored;
                }
                if (!best) best = { entry: { locationId: 'mkt_inn', activity: 'rest_inn', companionRule: 'solo' }, score: 0, reason: 'rest', ref: null };
                let slot: ScheduleSlot = { day, period, locationId: best.entry.locationId, activity: best.entry.activity, companionId: null, reason: best.reason, reasonRef: best.ref };
                for (const f of input.friends ?? []) {
                    const theirs = f.slots.find((x) => x.day === day && x.period === period);
                    if (!theirs || theirs.reason.startsWith('fixed.') || theirs.reason.startsWith('child.')) continue;
                    if (theirs.locationId === slot.locationId) {
                        if (best.entry.companionRule !== 'solo' && theirs.locationId !== HOME_PLACE) slot = { ...slot, companionId: f.id };
                        continue;
                    }
                    // 好友拉人：一天最多一次；深夜、回家、服喪練劍時拉不動
                    if (pulled || period === 'night' || f.friendship < SCORE.friendThreshold || theirs.locationId === HOME_PLACE || theirs.locationId === 'mkt_inn') continue;
                    if (slot.reason === 'event.kinDeath' || (open && !open.has(theirs.locationId))) continue;
                    const traits = PLACE_TRAITS[theirs.locationId] ?? [];
                    const liking = average(traits, (t) => traitValue(s, t));
                    const chance = (f.friendship / 100) * 0.2 + (f.sociability / 100) * 0.15 + (s.sociability / 100) * 0.1 + Math.max(-0.2, Math.min(0.1, liking / 100));
                    if (scheduleRoll(`${input.seed}|${s.id}|${day}|${period}|pull|${f.id}`) >= chance) continue;
                    pulled = true;
                    slot = { day, period, locationId: theirs.locationId, activity: theirs.activity, companionId: f.id, reason: 'friend.pull', reasonRef: f.id };
                    for (const t of traits) {
                        // 不太喜歡的事，常被拉去就會慢慢喜歡
                        if (liking <= 10 && scheduleRoll(`${input.seed}|${s.id}|${day}|nudge|${t}`) < SCORE.nudgeChance) out.nudges.push({ trait: t, delta: 1, by: f.id });
                    }
                }
                if (slot.reason.startsWith('event.')) eventSlots += 1;
                lastByPeriod[period] = slot.activity;
                out.slots.push(slot);
            }
        }
        return out;
    },
};
