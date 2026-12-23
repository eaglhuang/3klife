/**
 * LifeSchedule — 作息接口與第一版公式（純 TS，不依賴 cc；手機離線可算，也是日後其他算法的備援）。
 *
 * 先排不能動的（任務、出征、出巡、學府、工時），空檔才算分數：
 *   天生 ＋ 養成 ＋ 大事 ＋ 朋友 ＋ 玩家 ＋ 季節 ＋ 固定種子的小隨機。
 * 同一份輸入一定得到同一份輸出；每格附原因代號。
 * 範本、全球統計、AI 等算法只留 ScheduleProvider 介面。
 */
import { LIFE_TRAITS, type LifeEventType, type LifeTrait, type TraitVector } from './LifeProfileCodec';
import { INVITE_ACCEPT, inviteFit, tasteOf, type PreferenceTables } from './LifePreference';
import type { ScheduleEntry, SchedulePeriod, SchedulePersona, ScheduleRole, ScheduleTable } from './HeroScheduleTable';

/** 傾向的代號表與型別（不含存檔資料），給只需要詞彙的模組用 */
export { LIFE_TRAITS, type LifeTrait, type TraitVector };

/** 半進位取整（determinism 檢查禁用 Math.round，見 tools_node/check-battle-determinism.js） */
const roundHalfUp = (v: number): number => Math.floor(v + 0.5);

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
    | 'friend.pull' | 'interlude' | 'grudge'
    | 'mourn.acute' | 'mourn.miss' | 'mourn.company' | 'mourn.remember'
    | 'joy.married' | 'joy.childBorn' | 'joy.sworn' | 'child.home' | 'child.withParent'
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
    /** 給玩家看的理由代號（文字在 i18n；固定種子挑說法）；provider 回傳時一定有 */
    whyKey?: string;
}

/** 發生過的一次撞上（節流用；呼叫端保存全城的紀錄） */
export interface EncounterRecord {
    selfId: string;
    enemyId: string;
    day: number;
    period: SchedulePeriod;
    /** 累計第幾季（ScheduleInput.seasonIndex） */
    season: number;
    /** 這一對本季撞上幾次（存檔每對只留最近一筆）；省略＝1 */
    count?: number;
}

/** 和仇人同場同時段的事件掛鉤：只給代號與雙方，台詞由中台產，不改任何數值 */
export interface ScheduleEncounter extends EncounterRecord {
    code: typeof GRUDGE_ENCOUNTER;
}

export const ENCOUNTER_LIMIT = { pairPerSeason: 2, pairGapDays: 5, cityPerDay: 1 } as const;

const samePair = (r: EncounterRecord, a: string, b: string): boolean => (r.selfId === a && r.enemyId === b) || (r.selfId === b && r.enemyId === a);

/** 這一對今天能不能撞上：全城一天一次；同一對每季兩次、至少隔 5 天 */
export function encounterAllowed(log: readonly EncounterRecord[], a: string, b: string, day: number, season: number): boolean {
    if (log.filter((r) => r.day === day).length >= ENCOUNTER_LIMIT.cityPerDay) return false;
    const pair = log.filter((r) => samePair(r, a, b));
    return pair.reduce((n, r) => n + (r.season === season ? r.count ?? 1 : 0), 0) < ENCOUNTER_LIMIT.pairPerSeason
        && pair.every((r) => Math.abs(r.day - day) >= ENCOUNTER_LIMIT.pairGapDays);
}
export const GRUDGE_ENCOUNTER = 'EVT_GRUDGE_ENCOUNTER';
/** 每種理由的說法數 */
export const WHY_VARIANTS = 2;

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
    /** 以下用來看他喜不喜歡要去的地方；省略當普通 */
    name?: string;
    persona?: SchedulePersona;
    role?: ScheduleRole;
    delta?: Partial<TraitVector>;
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
    events: ReadonlyArray<{ type: LifeEventType; day: number; targetId?: string; weight?: number; season?: number }>;
    /** 喜好分數與大事影響表；省略則只看地點傾向 */
    preferences?: PreferenceTables;
    /** 最近互動摘要 */
    player?: { trainOrders?: number; studyOrders?: number; workOrders?: number; daysSinceSeen?: number };
    friends?: readonly ScheduleFriend[];
    /** 目前的仇人（strength 為負）；-70 以下才會有行動 */
    grudges?: ReadonlyArray<{ targetId: string; strength: number }>;
    /** 目前在城的仇人同一段日子的行程：判定撞上與避開；不在城的不要放 */
    enemies?: ReadonlyArray<{ id: string; slots: readonly ScheduleSlot[] }>;
    /** 全城已發生的撞上紀錄（含其他人的）；省略＝還沒有。回傳的 encounters 由呼叫端併回 */
    encounterLog?: readonly EncounterRecord[];
    /** 累計第幾季，算「每季幾次」用；省略用 season */
    seasonIndex?: number;
    /** 長輩當天行程（小孩跟著走） */
    parents?: readonly ScheduleFriend[];
    fixed?: ReadonlyArray<{ day: number; period: SchedulePeriod; kind: FixedKind; locationId: string }>;
    /** 前幾天（至少 6 天）的行程：避免重複、每週上限都靠它 */
    previous?: readonly ScheduleSlot[];
    /** 可去的地點；省略表示全部可去 */
    locations?: readonly string[];
}

export interface ScheduleResult {
    slots: ScheduleSlot[];
    /** 被拉去做不熟的事而養出的傾向變化，由呼叫端寫回檔案 */
    nudges: Array<{ trait: LifeTrait; delta: number; by: string }>;
    encounters: ScheduleEncounter[];
    /** 好友邀約與答應與否 */
    invites: Array<{ day: number; period: SchedulePeriod; friendId: string; accepted: boolean }>;
}

export interface ScheduleProvider {
    readonly id: string;
    plan(input: ScheduleInput): ScheduleResult | Promise<ScheduleResult>;
}

/** 本機直接算完的提供者（公式版）；需要連線的其他算法才用上面的非同步形狀 */
export interface SyncScheduleProvider extends ScheduleProvider {
    plan(input: ScheduleInput): ScheduleResult;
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
    const scale = (v: number): number => roundHalfUp((v - 60) / 2);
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
    for (const k of LIFE_TRAITS) t[k] = roundHalfUp(father[k] * 0.4 + mother[k] * 0.4 + (scheduleRoll(`${seed}|${k}`) * 50 - 25) * 0.2);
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

// ── 大事分段 ────────────────────────────────────────────────────────────
type StagedType = 'kinDeath' | 'married' | 'childBorn' | 'sworn';
type StagePhase = 'acute' | 'middle' | 'after';
/** acute：反常的頭幾天；middle：到第幾天為止是餘波（分量＝1 時；親疏用 weight 縮放） */
export const EVENT_STAGES: Readonly<Record<StagedType, { acute: number; middle: number }>> = {
    kinDeath: { acute: 3, middle: 14 },
    married: { acute: 3, middle: 10 },
    childBorn: { acute: 3, middle: 10 },
    sworn: { acute: 3, middle: 7 },
};
const STAGE_ORDER: readonly StagedType[] = ['kinDeath', 'childBorn', 'married', 'sworn'];

export function eventPhase(type: StagedType, age: number, weight: number = 1): StagePhase {
    const acute = Math.max(1, roundHalfUp(EVENT_STAGES[type].acute * weight));
    const middle = Math.max(acute + 1, roundHalfUp(EVENT_STAGES[type].middle * weight));
    return age < acute ? 'acute' : age < middle ? 'middle' : 'after';
}

interface Stage {
    type: StagedType;
    phase: StagePhase;
    day: number;
    targetId: string | null;
    weight: number;
}

/** 目前最要緊的一件大事：先看頭幾天，再看餘波，喪事最後還會偶爾想起 */
function stageOf(input: ScheduleInput, day: number): Stage | null {
    let best: Stage | null = null;
    let bestRank = Infinity;
    for (const e of input.events) {
        const type = e.type as StagedType;
        const order = STAGE_ORDER.indexOf(type);
        if (order < 0 || day < e.day) continue;
        const weight = e.weight ?? 1;
        const phase = eventPhase(type, day - e.day, weight);
        if (phase === 'after' && type !== 'kinDeath') continue;
        const rank = (phase === 'acute' ? 0 : phase === 'middle' ? 10 : 20) + order;
        if (rank < bestRank || (rank === bestRank && e.day > best!.day)) {
            best = { type, phase, day: e.day, targetId: e.targetId ?? null, weight };
            bestRank = rank;
        }
    }
    return best;
}

/** 之後仍會想起：每 6～10 天一次，只看種子 */
export function isRememberDay(seed: string, id: string, since: number, day: number): boolean {
    let d = since;
    for (let n = 0; d < day; n++) d += 6 + Math.floor(scheduleRoll(`${seed}|${id}|remember|${since}|${n}`) * 5);
    return d === day && day > since;
}

/** OWN＝自己歇息的地方（已結親回家） */
const OWN = 'own';
type PoolItem = readonly [locationId: string, activity: string, periods: string];
const POOLS: Readonly<Record<StagedType, readonly PoolItem[]>> = {
    // m 早、n 午、a 下午、e 傍晚、g 夜
    kinDeath: [
        ['edu_temple', 'keep_vigil', 'mnaeg'], ['out_bamboo', 'sit_alone', 'mna'], [OWN, 'stare_memento', 'neg'], ['edu_temple', 'quiet_prayer', 'mae'],
        ['mil_arena', 'solo_training', 'ma'], ['mkt_tavern', 'drink_alone', 'eg'], ['mil_city', 'walk_alone', 'mna'], [OWN, 'silent_meal', 'ne'], [OWN, 'sleepless', 'g'],
    ],
    married: [
        [HOME_PLACE, 'newlywed_meal', 'ne'], ['mkt_street', 'stroll_together', 'mae'], ['mkt_tailor', 'furnish_home', 'ma'],
        [HOME_PLACE, 'time_with_family', 'mnaeg'], [HOME_PLACE, 'tea_together', 'mna'], [HOME_PLACE, 'moon_together', 'eg'], [HOME_PLACE, 'bedtime_talk', 'g'],
    ],
    childBorn: [
        [HOME_PLACE, 'hold_baby', 'mnae'], [HOME_PLACE, 'soothe_baby', 'naeg'], ['mkt_grocery', 'buy_baby_things', 'ma'],
        ['mkt_bookshop', 'pick_name', 'na'], [HOME_PLACE, 'time_with_family', 'mnaeg'], [HOME_PLACE, 'watch_baby_sleep', 'eg'], [HOME_PLACE, 'night_feeding', 'g'],
    ],
    sworn: [
        ['mkt_tavern', 'drink_sworn', 'neg'], ['mil_arena', 'spar_sworn', 'ma'], ['out_bamboo', 'ride_together', 'mna'],
        ['mkt_inn', 'oath_meal', 'ne'], ['mkt_street', 'stroll_together', 'mae'], ['mkt_tavern', 'night_talk', 'g'],
    ],
};
const PERIOD_LETTER: Readonly<Record<SchedulePeriod, string>> = { morning: 'm', noon: 'n', afternoon: 'a', evening: 'e', night: 'g' };

function ownPlace(s: ScheduleSubject): string {
    return s.married ? HOME_PLACE : s.role === 'warrior' ? 'mil_barracks' : 'mkt_inn';
}

/** 反常的那幾天：整天都從這件事的清單裡挑，不做工、不赴約 */
function acuteSlot(input: ScheduleInput, stage: Stage, day: number, period: SchedulePeriod, blocked: (activity: string) => boolean, used: ReadonlySet<string>, salt: number): ScheduleSlot | null {
    const fits = POOLS[stage.type].filter((x) => x[2].includes(PERIOD_LETTER[period]) && !used.has(x[1]));
    const open = fits.filter((x) => !blocked(x[1]));
    const pool = open.length > 0 ? open : fits;
    if (pool.length === 0) return null;
    const [place, activity] = pool[Math.floor(scheduleRoll(`${input.seed}|${input.subject.id}|${day}|${period}|stage|${salt}`) * pool.length)];
    const together = stage.type !== 'kinDeath' ? stage.targetId : null;
    return {
        day, period, locationId: place === OWN ? ownPlace(input.subject) : place, activity, companionId: together,
        reason: stage.type === 'kinDeath' ? 'mourn.acute' : `joy.${stage.type}`, reasonRef: stage.targetId,
    };
}

/** 餘波與偶爾想起：把幾個空格換成和這件事有關的事 */
function addAftermath(input: ScheduleInput, stage: Stage, day: number, slots: ScheduleSlot[], friends: readonly ScheduleFriend[], salt: number): void {
    const s = input.subject;
    const roll = (k: string): number => scheduleRoll(`${input.seed}|${s.id}|${day}|after|${k}|${salt}`);
    const put = (locationId: string, activity: string, periods: string, reason: ScheduleReason, companionId: string | null, ref: string | null): void => {
        // 已經在做同一件事：只把緣由記到這件大事上，也不再被別的蓋掉
        const same = slots.findIndex((x) => x.activity === activity);
        if (same >= 0) {
            if (!slots[same].reason.startsWith('fixed.') && slots[same].reason !== 'friend.pull') slots[same] = { ...slots[same], reason, reasonRef: ref };
            return;
        }
        const free = slots.filter((x) => periods.includes(PERIOD_LETTER[x.period]) && !x.reason.startsWith('fixed.') && !x.reason.startsWith('mourn.') && !x.reason.startsWith('joy.') && x.reason !== 'friend.pull');
        if (free.length === 0) return;
        const target = free[Math.floor(roll(activity) * free.length)];
        slots[slots.indexOf(target)] = { day, period: target.period, locationId, activity, companionId, reason, reasonRef: ref };
    };
    if (stage.phase === 'after') {
        if (!isRememberDay(input.seed, s.id, stage.day, day)) return;
        const what = roll('remember') < 0.5 ? ['edu_temple', 'quiet_prayer'] : ['out_bamboo', 'visit_grave'];
        put(what[0], what[1], 'mae', 'mourn.remember', null, stage.targetId);
        return;
    }
    if (stage.type === 'kinDeath') {
        put('edu_temple', 'quiet_prayer', 'mae', 'mourn.miss', null, stage.targetId);
        put('mil_arena', 'solo_training', 'mae', 'mourn.miss', null, stage.targetId);
        if (friends.length > 0 && roll('company') < 0.6) {
            const f = friends[Math.floor(roll('who') * friends.length)];
            put(s.married ? HOME_PLACE : 'mkt_teahouse', 'friend_company', 'nae', 'mourn.company', f.id, f.id);
        }
        return;
    }
    const pool = POOLS[stage.type].filter((x) => x[2] !== 'g' && !x[2].includes('g'));
    const item = pool[Math.floor(roll('joy') * pool.length)];
    put(item[0], item[1], item[2], `joy.${stage.type}`, stage.targetId, stage.targetId);
}

/** 理由代號：一般事用「做什麼」的說法，有特別緣由才用緣由 */
function whyKeyOf(input: ScheduleInput, x: ScheduleSlot): string {
    const n = Math.floor(scheduleRoll(`${input.seed}|${input.subject.id}|${x.day}|${x.period}|why`) * WHY_VARIANTS);
    const byActivity = x.reason === 'innate' || x.reason === 'named' || x.reason === 'rest' || x.reason === 'family' || x.reason === 'season'
        || x.reason === 'interlude' || x.reason.startsWith('mourn.acute') || x.reason.startsWith('joy.') || x.reason === 'grudge';
    if (byActivity) return `life.why.act.${x.activity}.${n}`;
    const p = input.player;
    const away = x.reason === 'player' && !(p?.trainOrders || p?.studyOrders || p?.workOrders);
    return `life.why.${away ? 'player.away' : x.reason}.${n}`;
}

/** 出征、出巡的格子人不在城裡 */
const isAway = (x: ScheduleSlot): boolean => x.reason === 'fixed.expedition' || x.reason === 'fixed.tour';

/** 這個時段在城的仇人各在哪裡 */
function enemyPlaces(input: ScheduleInput, day: number, period: SchedulePeriod): Array<{ id: string; locationId: string }> {
    return (input.enemies ?? []).reduce<Array<{ id: string; locationId: string }>>((out, e) =>
        out.concat(e.slots.filter((o) => o.day === day && o.period === period && !isAway(o)).map((o) => ({ id: e.id, locationId: o.locationId }))), []);
}

/** 盯人時待的地方（不和他同一處） */
const WATCH_SPOTS: readonly string[] = ['mkt_teahouse', 'mkt_street', 'mkt_guild'];

/** 沒觸發撞上時讓開：換一件不在仇人那裡做的事；大事頭幾天仍從同一件事裡挑 */
function stepAside(input: ScheduleInput, slots: readonly ScheduleSlot[], index: number): ScheduleSlot {
    const x = slots[index];
    const s = input.subject;
    const used = new Set(slots.filter((_, i) => i !== index).map((o) => o.activity));
    const pickOf = <T>(list: readonly T[]): T => list[Math.floor(scheduleRoll(`${input.seed}|${s.id}|${x.day}|${x.period}|aside`) * list.length)];
    if (s.age < ADULT_AGE) {
        const acts = (s.age < INFANT_AGE ? ['nap', 'sun_bath', 'lullaby'] : ['help_at_home', 'play_sword']).filter((a) => !used.has(a));
        return acts.length === 0 ? x : { ...x, locationId: HOME_PLACE, activity: pickOf(acts), companionId: null, reason: 'child.home', reasonRef: null };
    }
    const type: StagedType | null = x.reason === 'mourn.acute' ? 'kinDeath' : x.reason.startsWith('joy.') ? (x.reason.slice(4) as StagedType) : null;
    const pool: Array<readonly [string, string]> = type
        ? POOLS[type].filter((p) => p[2].includes(PERIOD_LETTER[x.period])).map((p) => [p[0] === OWN ? ownPlace(s) : p[0], p[1]] as const)
        : EXTRAS.filter((c) => c.periods.includes(x.period) && (c.entry.locationId !== HOME_PLACE || s.married)).map((c) => [c.entry.locationId, c.entry.activity] as const);
    const taken = new Set(enemyPlaces(input, x.day, x.period).map((o) => o.locationId));
    const free = pool.filter(([place, activity]) => (place === HOME_PLACE || !taken.has(place)) && (!input.locations || input.locations.includes(place)) && !used.has(activity));
    if (free.length === 0) return x;
    const [locationId, activity] = pickOf(free);
    return type ? { ...x, locationId, activity } : { ...x, locationId, activity, companionId: null, reason: 'innate', reasonRef: null };
}

/** 一天的撞上：准了就發掛鉤，不准就讓開（派定的差事挪不動，只是不發） */
function settleEncounters(input: ScheduleInput, slots: ScheduleSlot[], log: EncounterRecord[], found: ScheduleEncounter[]): void {
    const self = input.subject.id;
    const season = input.seasonIndex ?? input.season;
    for (let i = 0; i < slots.length; i++) {
        const x = slots[i];
        if (x.period === 'night' || x.locationId === HOME_PLACE || isAway(x)) continue;
        const there = enemyPlaces(input, x.day, x.period).filter((o) => o.locationId === x.locationId);
        if (there.length === 0) continue;
        // 紀錄裡已有的那一次（重排時）：照舊，不重複發
        if (there.every((o) => log.some((r) => samePair(r, self, o.id) && r.day === x.day && r.period === x.period))) continue;
        if (there.length === 1 && encounterAllowed(log, self, there[0].id, x.day, season)) {
            const record: EncounterRecord = { selfId: self, enemyId: there[0].id, day: x.day, period: x.period, season };
            log.push(record);
            found.push({ code: GRUDGE_ENCOUNTER, ...record });
            continue;
        }
        if (!x.reason.startsWith('fixed.')) slots[i] = stepAside(input, slots, i);
    }
}

const SCORE = { table: 30, named: 55, noise: 22, yesterday: 15, dayBefore: 8, pickFloor: 0.4, friendWeekly: 3, namedWeekly: 5, nightRest: 45, friendThreshold: 30, outing: 12, eventSlotsPerDay: 2, liked: 0.25, likedMiddle: 60, eventTable: 0.4 };

const traitValue = (s: ScheduleSubject, t: LifeTrait): number => s.innate[t] + (s.delta[t] ?? 0);
const average = (traits: readonly LifeTrait[], f: (t: LifeTrait) => number): number => (traits.length === 0 ? 0 : traits.reduce((a, t) => a + f(t), 0) / traits.length);

interface Scored {
    entry: ScheduleEntry;
    score: number;
    reason: ScheduleReason;
    ref: string | null;
}

function scoreCandidate(input: ScheduleInput, day: number, period: SchedulePeriod, entry: ScheduleEntry, base: number, named: boolean, recent: Recent, salt: number): Scored {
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
        if (age < 0) continue;
        const near = effect && age < effect.fadeDays ? 1 - age / effect.fadeDays : 0;
        const habit = effect ? effect.bonus(entry, s.persona) * near : 0;
        const table = input.preferences?.eventTendency(e.type);
        // 表上按季淡去的照季算；標永久的（喪親、結親）作息影響照原本的天數
        const past = table && table.fadeSeasons > 0 && e.season !== undefined ? (input.seasonIndex ?? input.season) - e.season : null;
        const fade = !table ? 0 : past === null ? near : past >= 0 && past < table.fadeSeasons ? 1 - past / table.fadeSeasons : 0;
        const tendency = input.preferences?.tendencyOf(entry.activity);
        const v = (habit + (tendency ? (table?.deltas[tendency] ?? 0) * fade * SCORE.eventTable : 0)) * (e.weight ?? 1);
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
    const noise = scheduleRoll(`${input.seed}|${s.id}|${day}|${period}|${entry.locationId}|${entry.activity}|${salt}`) * SCORE.noise;
    const repeat = (recent.yesterday.has(entry.activity) ? SCORE.yesterday : 0) + (recent.dayBefore.has(entry.activity) ? SCORE.dayBefore : 0);
    const tendency = input.preferences?.tendencyOf(entry.activity);
    const liked = tendency ? input.preferences!.score(input.season, s.persona, s.role, period, tendency) : null;
    // 史實招牌固定給滿分，分數表不把它壓下去
    const preference = liked === null ? 0 : ((named ? 100 : liked) - SCORE.likedMiddle) * SCORE.liked;
    const score = base + preference + innate * 0.6 + grown + event + player + season + nightRest + noise - repeat;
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

/** 最近兩天做過的事 */
interface Recent {
    yesterday: ReadonlySet<string>;
    dayBefore: ReadonlySet<string>;
    /** 昨天各時段做什麼 */
    sameTime: ReadonlyMap<SchedulePeriod, string>;
}

function recentOf(history: readonly ScheduleSlot[], day: number): Recent {
    const on = (d: number): ScheduleSlot[] => history.filter((x) => x.day === d);
    const last = on(day - 1);
    return {
        yesterday: new Set(last.map((x) => x.activity)),
        dayBefore: new Set(on(day - 2).map((x) => x.activity)),
        sameTime: new Map(last.map((x) => [x.period, x.activity] as const)),
    };
}

function childSlot(input: ScheduleInput, day: number, period: SchedulePeriod, recent: Recent, salt: number, used: ReadonlySet<string>): ScheduleSlot {
    const s = input.subject;
    const key = `${input.seed}|${s.id}|${day}|${period}|${salt}`;
    const roll = scheduleRoll(`${key}|child`);
    const last = recent.sameTime.get(period);
    const slot = (locationId: string, activity: string, reason: ScheduleReason, companionId: string | null): ScheduleSlot =>
        ({ day, period, locationId, activity, companionId, reason, reasonRef: companionId });
    const parents = input.parents ?? [];
    const carer = parents.length > 0 ? parents[Math.floor(scheduleRoll(`${input.seed}|${s.id}|${day}|carer`) * parents.length)].id : null;
    if (period === 'night') return slot(HOME_PLACE, 'sleep', 'child.home', carer);
    const theirs = parents.find((x) => x.id === carer)?.slots.find((x) => x.day === day && x.period === period);
    if (theirs && CHILD_PLACES.has(theirs.locationId) && last !== 'follow_elder' && !used.has('follow_elder') && roll < 0.45) return slot(theirs.locationId, 'follow_elder', 'child.withParent', carer);
    if (s.age < INFANT_AGE) {
        const acts = ['nap', 'nurse_and_play', 'babble_play', 'crawl_play', 'sun_bath', 'lullaby'].filter((a) => a !== last && !used.has(a));
        return slot(HOME_PLACE, acts[Math.floor(scheduleRoll(`${key}|act`) * acts.length)], 'child.home', carer);
    }
    const kid: ReadonlyArray<[string, string, LifeTrait]> = [
        ['edu_temple', 'child_study', 'study'], ['mkt_street', 'child_play', 'fun'], [HOME_PLACE, 'help_at_home', 'family'],
        [HOME_PLACE, 'play_sword', 'martial'], ['mkt_street', 'child_kite', 'adventure'], ['mkt_bookshop', 'child_picture_book', 'study'],
    ];
    let best = kid[0];
    let bestScore = -Infinity;
    for (const k of kid) {
        if (k[1] === last || used.has(k[1])) continue;
        const score = traitValue(s, k[2]) * 0.5 + scheduleRoll(`${key}|${k[1]}`) * 40 - (recent.yesterday.has(k[1]) ? SCORE.yesterday : 0);
        if (score > bestScore) { best = k; bestScore = score; }
    }
    return slot(best[0], best[1], 'trait', null);
}

/** 每 5～7 天一次小插曲；只看種子，分段呼叫也得到同一批日子 */
export function isInterludeDay(seed: string, id: string, day: number): boolean {
    let d = 1 + Math.floor(scheduleRoll(`${seed}|${id}|interlude|0`) * 5);
    for (let n = 1; d < day; n++) d += 5 + Math.floor(scheduleRoll(`${seed}|${id}|interlude|${n}`) * 3);
    return d === day;
}

const SHOPS: readonly string[] = ['mkt_tailor', 'mkt_pharmacy', 'mkt_grocery', 'mkt_guild', 'mkt_pawn', 'mkt_carpenter', 'mkt_smithy', 'mkt_bookshop', 'mkt_clinic'];

function addInterlude(input: ScheduleInput, day: number, slots: ScheduleSlot[], history: readonly ScheduleSlot[], open: ReadonlySet<string> | null): void {
    const s = input.subject;
    if (!isInterludeDay(input.seed, s.id, day)) return;
    const roll = (k: string): number => scheduleRoll(`${input.seed}|${s.id}|${day}|interlude|${k}`);
    const free = slots.filter((x) => x.period !== 'night' && !/^(fixed|event|mourn|joy)\./.test(x.reason) && x.reason !== 'grudge' && x.reason !== 'friend.pull');
    if (free.length === 0) return;
    let target = free[Math.floor(roll('period') * free.length)];
    let kind = Math.floor(roll('kind') * 3);
    let next: Partial<ScheduleSlot> | null = null;
    if (kind === 1) {
        const morning = free.find((x) => x.period === 'morning');
        if (morning) {
            target = morning;
            const bed = history.find((x) => x.day === day - 1 && x.period === 'night')?.locationId ?? (s.married ? HOME_PLACE : 'mkt_inn');
            next = { locationId: bed === 'mkt_tavern' ? 'mkt_inn' : bed, activity: 'oversleep', companionId: null, reasonRef: null };
        }
    } else if (kind === 2) {
        const hosts = (input.friends ?? [])
            .map((f) => ({ id: f.id, at: f.slots.find((x) => x.day === day && x.period === target.period)?.locationId }))
            .filter((h): h is { id: string; at: string } => !!h.at && (!open || open.has(h.at)));
        if (hosts.length > 0) {
            const host = hosts[Math.floor(roll('host') * hosts.length)];
            next = { locationId: host.at, activity: 'visit_friend', companionId: host.id, reasonRef: host.id };
        }
    }
    if (next && slots.some((x) => x !== target && x.activity === next!.activity)) next = null;
    if (!next) {
        if (slots.some((x) => x !== target && x.activity === 'explore_shop')) return;
        const been = new Set(history.map((x) => x.locationId));
        const all = SHOPS.filter((p) => !open || open.has(p));
        const fresh = all.filter((p) => !been.has(p));
        const pool = fresh.length > 0 ? fresh : all;
        if (pool.length === 0) return;
        next = { locationId: pool[Math.floor(roll('shop') * pool.length)], activity: 'explore_shop', companionId: null, reasonRef: null };
    }
    slots[slots.indexOf(target)] = { ...target, ...next, reason: 'interlude' };
}

/** 排一天；history 是今天以前的行程，salt 只在整天撞到前幾天時換一組亂數 */
function planDay(input: ScheduleInput, day: number, history: readonly ScheduleSlot[], salt: number, habitSlot?: ScheduleSlot | null): ScheduleResult {
    const s = input.subject;
    const child = s.age < ADULT_AGE;
    const open = input.locations ? new Set(input.locations) : null;
    const named = input.table.named(s.name);
    const recent = recentOf(history, day);
    const week = history.filter((x) => x.day < day && x.day > day - 7);
    const habit = named?.entry.activity;
    const habitFull = !!habit && week.filter((x) => x.activity === habit).length >= SCORE.namedWeekly;
    const pullsOf = (id: string): number => week.filter((x) => x.reason === 'friend.pull' && x.reasonRef === id).length;
    // 次數少的朋友先輪到
    const friends = (input.friends ?? []).map((f) => ({ f, key: pullsOf(f.id) + scheduleRoll(`${input.seed}|${s.id}|${day}|turn|${f.id}|${salt}`) }))
        .sort((a, b) => a.key - b.key).map((x) => x.f);
    const out: ScheduleResult = { slots: [], nudges: [], encounters: [], invites: [] };
    const stage = child ? null : stageOf(input, day);
    const acute = stage?.phase === 'acute' ? stage : null;
    const foe = (input.grudges ?? []).filter((g) => g.strength <= -70).sort((a, b) => a.strength - b.strength)[0];
    // 仇人今天在城就盯著，不在城才打聽
    const foeHere = !!foe && SCHEDULE_PERIODS.some((p) => enemyPlaces(input, day, p).some((o) => o.id === foe.targetId));
    // 同一件事一天最多一次（玩家派的固定格除外）
    const used = new Set<string>();
    // 招牌習慣今天做不做照「沒有後天偏移」的結果，其他時段不搶
    if (habitSlot !== undefined && habit) used.add(habit);
    // 一天最多一次邀約；只約兩人都不討厭且至少一人喜歡的事，兩人都喜歡優先
    let invites: Array<{ id: string; period: SchedulePeriod; fit: number; outing: number }> = [];
    if (!child) {
        for (const f of friends) {
            if (f.friendship < SCORE.friendThreshold || pullsOf(f.id) >= SCORE.friendWeekly) continue;
            const theirHabit = f.name ? input.table.named(f.name)?.entry.activity : undefined;
            const free: Array<{ period: SchedulePeriod; fit: number; weight: number }> = [];
            for (const x of f.slots) {
                if (x.day !== day || x.period === 'night' || x.reason.startsWith('fixed.') || x.reason.startsWith('child.') || x.locationId === HOME_PLACE
                    || x.locationId === 'mkt_inn' || input.fixed?.some((o) => o.day === day && o.period === x.period)) continue;
                const prefs = input.preferences;
                const fit = prefs ? inviteFit(tasteOf(prefs, input.season, s, x.period, x.activity, habit), tasteOf(prefs, input.season, f, x.period, x.activity, theirHabit)) : 1;
                const tendency = prefs?.tendencyOf(x.activity);
                // 約人多半是出門玩樂、聊天
                if (fit > 0) free.push({ period: x.period, fit, weight: tendency === 'social' || tendency === 'fun' ? SCORE.outing : 1 });
            }
            if (free.length === 0) continue;
            const best = free.reduce((a, x) => Math.max(a, x.fit), 0);
            const pool = free.filter((x) => x.fit === best);
            let dart = scheduleRoll(`${input.seed}|${s.id}|${day}|invite-at|${f.id}|${salt}`) * pool.reduce((a, x) => a + x.weight, 0);
            const pick = pool.find((x) => (dart -= x.weight) < 0) ?? pool[0];
            invites.push({ id: f.id, period: pick.period, fit: pick.fit, outing: pick.weight > 1 ? 1 : 0 });
        }
        // 兩人都喜歡的優先；有人約出門玩樂聊天，就不約操練幹活
        if (invites.some((x) => x.fit === 2)) invites = invites.filter((x) => x.fit === 2);
        if (invites.some((x) => x.outing === 1)) invites = invites.filter((x) => x.outing === 1);
    }
    // 大事最多左右一天兩格，其餘照常過日子
    let eventSlots = 0;
    // 白天最多一格跟昨天同時段一樣
    let same = 0;
    for (const period of SCHEDULE_PERIODS) {
        const fixed = child ? undefined : input.fixed?.find((f) => f.day === day && f.period === period);
        if (fixed) {
            out.slots.push({ day, period, locationId: fixed.locationId, activity: fixed.kind, companionId: null, reason: `fixed.${fixed.kind}`, reasonRef: null });
            continue;
        }
        if (child) {
            const kid = childSlot(input, day, period, recent, salt, used);
            used.add(kid.activity);
            out.slots.push(kid);
            continue;
        }
        const candidates: Array<{ entry: ScheduleEntry; base: number; named: boolean }> = [];
        const table = input.table.base(s.persona, s.role, period, input.season);
        if (habitSlot && habitSlot.period === period) {
            out.slots.push({ ...habitSlot });
            continue;
        }
        if (table) candidates.push({ entry: table, base: SCORE.table, named: false });
        if (named && named.period === period) candidates.push({ entry: named.entry, base: SCORE.named, named: true });
        for (const c of EXTRAS) {
            if (!c.periods.includes(period)) continue;
            if (c.entry.locationId === HOME_PLACE && !s.married) continue;
            candidates.push({ entry: c.entry, base: 0, named: false });
        }
        const before = recent.sameTime.get(period);
        const blocked = (activity: string): boolean => (habitFull && activity === habit) || (period !== 'night' && same >= 1 && activity === before);
        if (foe) {
            const base = foe.strength <= -90 ? 40 : 25;
            if (foeHere) {
                const taken = enemyPlaces(input, day, period).map((o) => o.locationId);
                const spots = WATCH_SPOTS.filter((p) => !taken.includes(p) && (!open || open.has(p)));
                if (period !== 'night' && spots.length > 0) {
                    const spot = spots[Math.floor(scheduleRoll(`${input.seed}|${s.id}|${day}|${period}|watch`) * spots.length)];
                    candidates.push({ entry: { locationId: spot, activity: 'watch_enemy', companionRule: 'solo' }, base, named: false });
                }
            } else if (period !== 'night') {
                const ask = period === 'morning' || period === 'afternoon' ? 'mkt_guild' : 'mkt_teahouse';
                candidates.push({ entry: { locationId: ask, activity: 'ask_enemy', companionRule: 'solo' }, base, named: false });
            }
            if (period === 'morning' || period === 'afternoon' || period === 'evening') candidates.push({ entry: { locationId: 'mil_arena', activity: 'hit_dummy', companionRule: 'solo' }, base, named: false });
        }
        if (acute) {
            const own = acuteSlot(input, acute, day, period, blocked, used, salt);
            if (own) {
                used.add(own.activity);
                if (period !== 'night' && own.activity === before) same += 1;
                out.slots.push(own);
                continue;
            }
        }
        const scored: Scored[] = [];
        for (const c of candidates) {
            // 資料表的「回營」「宿客棧」：已結親者改回家
            const entry = s.married && period === 'night' && c.entry.activity.startsWith('rest_') ? { locationId: HOME_PLACE, activity: 'rest_home', companionRule: 'solo' } : c.entry;
            if ((open && !open.has(entry.locationId)) || blocked(entry.activity) || used.has(entry.activity)) continue;
            const one = scoreCandidate(eventSlots < SCORE.eventSlotsPerDay ? input : { ...input, events: [] }, day, period, entry, c.base, c.named, recent, salt);
            const dup = scored.findIndex((x) => x.entry.activity === entry.activity);
            if (one.entry.activity === 'ask_enemy' || one.entry.activity === 'watch_enemy' || one.entry.activity === 'hit_dummy') { one.reason = 'grudge'; one.ref = foe!.targetId; }
            if (dup < 0) scored.push(one);
            else if (one.score > scored[dup].score) scored[dup] = one;
        }
        // 最高分前三名按分數比例抽（太低分的不進抽籤，免得荒唐）
        scored.sort((a, b) => b.score - a.score);
        const top = scored.slice(0, 3).filter((x, i) => i === 0 || x.score >= scored[0].score * SCORE.pickFloor);
        const weightOf = (x: Scored): number => Math.max(1, x.score);
        let dart = scheduleRoll(`${input.seed}|${s.id}|${day}|${period}|pick|${salt}`) * top.reduce((a, x) => a + weightOf(x), 0);
        const best: Scored = top.find((x) => (dart -= weightOf(x)) < 0) ?? top[0]
            ?? { entry: { locationId: 'mkt_inn', activity: 'rest_inn', companionRule: 'solo' }, score: 0, reason: 'rest', ref: null };
        let slot: ScheduleSlot = { day, period, locationId: best.entry.locationId, activity: best.entry.activity, companionId: null, reason: best.reason, reasonRef: best.ref };
        for (const f of friends) {
            const theirs = f.slots.find((x) => x.day === day && x.period === period);
            if (!theirs || theirs.reason.startsWith('fixed.') || theirs.reason.startsWith('child.')) continue;
            if (theirs.locationId === slot.locationId) {
                if (best.entry.companionRule !== 'solo' && theirs.locationId !== HOME_PLACE && slot.reason !== 'friend.pull') slot = { ...slot, companionId: f.id };
                continue;
            }
            // 好友邀約：服喪練劍時不找；答不答應看個性
            if (out.invites.length > 0 || !invites.some((x) => x.id === f.id && x.period === period)) continue;
            if (slot.reason === 'event.kinDeath' || (open && !open.has(theirs.locationId))) continue;
            if (blocked(theirs.activity) || used.has(theirs.activity)) continue;
            const accepted = scheduleRoll(`${input.seed}|${s.id}|${day}|accept|${f.id}`) < INVITE_ACCEPT[s.persona];
            out.invites.push({ day, period, friendId: f.id, accepted });
            if (!accepted) continue;
            slot = { day, period, locationId: theirs.locationId, activity: theirs.activity, companionId: f.id, reason: 'friend.pull', reasonRef: f.id };
            const tendency = input.preferences?.tendencyOf(theirs.activity);
            const traits = tendency ? [tendency] : PLACE_TRAITS[theirs.locationId] ?? [];
            // 不太喜歡的事，常被拉去就會慢慢喜歡
            if (average(traits, (t) => traitValue(s, t)) <= 10) for (const t of traits.slice(0, 1)) out.nudges.push({ trait: t, delta: 1, by: f.id });
        }
        if (slot.reason.startsWith('event.')) eventSlots += 1;
        if (period !== 'night' && slot.activity === before) same += 1;
        used.add(slot.activity);
        out.slots.push(slot);
    }
    if (stage && !acute) addAftermath(input, stage, day, out.slots, friends, salt);
    if (!child && !acute) addInterlude(input, day, out.slots, history, open);
    return out;
}

const signature = (slots: readonly ScheduleSlot[]): string => slots.map((x) => `${x.period}:${x.locationId}/${x.activity}`).join(',');

export const formulaScheduleProvider: SyncScheduleProvider = {
    id: 'formula.v1',
    plan(input: ScheduleInput): ScheduleResult {
        const out: ScheduleResult = { slots: [], nudges: [], encounters: [], invites: [] };
        const history: ScheduleSlot[] = (input.previous ?? []).filter((x) => x.day < input.startDay);
        const log: EncounterRecord[] = (input.encounterLog ?? []).slice();
        // 史實招牌不受偏移：有偏移時先排一次沒有偏移的，招牌那幾天照抄
        const named = input.table.named(input.subject.name);
        const plain = named && Object.values(input.subject.delta).some((v) => !!v)
            ? formulaScheduleProvider.plan({ ...input, subject: { ...input.subject, delta: {} } }).slots : null;
        for (let day = input.startDay; day < input.startDay + input.days; day++) {
            const habitSlot = plain ? plain.find((x) => x.day === day && x.period === named!.period && x.activity === named!.entry.activity) ?? null : undefined;
            const taken = new Set<string>();
            for (let d = day - 6; d < day; d++) taken.add(signature(history.filter((x) => x.day === d)));
            let result = planDay(input, day, history, 0, habitSlot);
            for (let salt = 1; salt <= 8 && taken.has(signature(result.slots)); salt++) result = planDay(input, day, history, salt, habitSlot);
            settleEncounters(input, result.slots, log, out.encounters);
            for (const x of result.slots) x.whyKey = whyKeyOf(input, x);
            history.push(...result.slots);
            out.slots.push(...result.slots);
            out.nudges.push(...result.nudges);
            out.invites.push(...result.invites);
        }
        return out;
    },
};
