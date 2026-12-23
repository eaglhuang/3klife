/**
 * LifeNewborn — 新生武將的起始人生檔案（純 TS，不依賴 cc）。
 *
 * 由父母的天賦（數值）與性格推出孩子的個性、外向、天生傾向、喜歡的地點與作息偏向。
 * 規則：父 40%、母 40%、自己 20%；缺一方父母時該方以中性值計。
 * 出生時把天生傾向、個性、外向度記成 11 字元快照（存檔由人生檔案的存取層管），之後父母變強也不影響孩子；
 * 沒有快照的（舊存檔、超過上限）照目前父母資料重算。其餘欄位由快照加孩子 id 推回。
 */
import {
    LIFE_TRAITS, childInnateTraits, innateTraits, personaFromStats, scheduleRoll, zeroTraits,
    type InnateFacts, type LifeTrait, type TraitVector,
} from './LifeSchedule';
import type { SchedulePersona } from './HeroScheduleTable';

export interface NewbornParent {
    str?: number;
    int?: number;
    pol?: number;
    cha?: number;
    /** 省略時由數值推 */
    persona?: SchedulePersona;
    /** 外向 0～100；省略＝50 */
    sociability?: number;
    /** 父母本身也是新生代時傳他的天生傾向；省略時由數值與個性推 */
    innate?: TraitVector;
}

export interface NewbornInput {
    childId: string;
    /** 存檔層級的固定種子；同一份輸入一定得到同一份結果 */
    seed: string;
    father?: NewbornParent;
    mother?: NewbornParent;
}

export type Chronotype = 'day' | 'night';

export interface NewbornBio {
    childId: string;
    source: NewbornSourceKind;
    persona: SchedulePersona;
    sociability: number;
    /** 天生傾向，可直接當 ScheduleSubject.innate */
    innate: TraitVector;
    /** 最明顯的兩種傾向，前面的較強 */
    favorTraits: LifeTrait[];
    /** 喜歡的地點代號（大人小孩都能去的），前面的較喜歡 */
    likedPlaces: string[];
    chronotype: Chronotype;
}

// ── 來源介面：公式已實作；玩家統計範本與 LLM 只留型別 ─────────────────

export type NewbornSourceKind = 'formula' | 'playerStats' | 'llm';

export interface NewbornBioSource {
    readonly kind: NewbornSourceKind;
    plan(input: NewbornInput): NewbornBio | Promise<NewbornBio>;
}

/** 本機直接算完的來源，也是連線來源失敗時的備援 */
export interface SyncNewbornBioSource extends NewbornBioSource {
    plan(input: NewbornInput): NewbornBio;
}

/** 玩家統計範本（未實作）：依父母個性組合，取全體玩家養出的傾向與地點 */
export interface PlayerStatsNewbornTemplate {
    fatherPersona: SchedulePersona | null;
    motherPersona: SchedulePersona | null;
    samples: number;
    traits: Partial<TraitVector>;
    likedPlaces: readonly string[];
}

export interface PlayerStatsNewbornSource extends NewbornBioSource {
    readonly kind: 'playerStats';
    templateFor(input: NewbornInput): PlayerStatsNewbornTemplate | null;
}

/** LLM（未實作）：只能回代號與數值，文字由中台產；回傳不合格時退回公式 */
export interface LlmNewbornSource extends NewbornBioSource {
    readonly kind: 'llm';
    plan(input: NewbornInput): Promise<NewbornBio>;
}

// ── 公式 ────────────────────────────────────────────────────────────────

const PERSONAS: readonly SchedulePersona[] = ['P_BOLD', 'P_CALM', 'P_WITTY', 'P_PROUD'];
const NEUTRAL_STAT = 60;
const NEUTRAL_SOCIABILITY = 50;

/** 每個地點吸引哪些傾向；同分時照這裡的順序 */
const LIKABLE_PLACES: ReadonlyArray<readonly [string, readonly LifeTrait[]]> = [
    ['home_lord_mansion', ['family', 'rest']], ['mkt_street', ['fun', 'social']], ['mkt_teahouse', ['social', 'rest']],
    ['mkt_bookshop', ['study']], ['edu_temple', ['study', 'rest']], ['mkt_smithy', ['work', 'martial']],
    ['mil_range', ['martial']], ['out_bamboo', ['adventure', 'rest']], ['mkt_grocery', ['work', 'fun']],
    ['mil_arena', ['martial', 'adventure']], ['mkt_guild', ['work', 'adventure']], ['mkt_theater', ['fun', 'social']],
];
const PLACE_PICKS = 3;

const finite = (v: number | undefined, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function parentTraits(p: NewbornParent | undefined): TraitVector {
    if (!p) return zeroTraits();
    if (p.innate) return p.innate;
    const facts: InnateFacts = {
        str: finite(p.str, NEUTRAL_STAT), int: finite(p.int, NEUTRAL_STAT), pol: finite(p.pol, NEUTRAL_STAT), cha: finite(p.cha, NEUTRAL_STAT),
        persona: parentPersona(p),
    };
    return innateTraits(facts);
}

function parentPersona(p: NewbornParent): SchedulePersona {
    return p.persona ?? personaFromStats({ str: finite(p.str, NEUTRAL_STAT), int: finite(p.int, NEUTRAL_STAT), cha: finite(p.cha, NEUTRAL_STAT) });
}

/** 個性不能混合：40% 像父、40% 像母、其餘自己長 */
function childPersona(input: NewbornInput, key: string): SchedulePersona {
    const roll = scheduleRoll(`${key}|persona`);
    if (roll < 0.4 && input.father) return parentPersona(input.father);
    if (roll >= 0.4 && roll < 0.8 && input.mother) return parentPersona(input.mother);
    return PERSONAS[Math.floor(scheduleRoll(`${key}|persona.own`) * PERSONAS.length)];
}

const keyOf = (childId: string, seed: string): string => `newborn|${seed}|${childId}`;

function formulaPlan(input: NewbornInput): NewbornBio {
    const key = keyOf(input.childId, input.seed);
    const innate = childInnateTraits(parentTraits(input.father), parentTraits(input.mother), key);
    const sociability = Math.max(0, Math.min(100, Math.floor(
        finite(input.father?.sociability, NEUTRAL_SOCIABILITY) * 0.4
        + finite(input.mother?.sociability, NEUTRAL_SOCIABILITY) * 0.4
        + scheduleRoll(`${key}|sociability`) * 100 * 0.2 + 0.5)));
    return bioOf(input.childId, key, childPersona(input, key), sociability, innate);
}

/** 由個性、外向、天生傾向推回喜歡的地點與偏向 */
function bioOf(childId: string, key: string, persona: SchedulePersona, sociability: number, innate: TraitVector): NewbornBio {
    // 同分時由種子決定先後
    const order = new Map(LIFE_TRAITS.map((t) => [t, innate[t] + scheduleRoll(`${key}|favor|${t}`) * 0.5]));
    const favorTraits = LIFE_TRAITS.slice().sort((a, b) => order.get(b)! - order.get(a)!).slice(0, 2);
    const scored = LIKABLE_PLACES.map(([id, traits]) => ({
        id,
        score: traits.reduce((sum, t) => sum + innate[t], 0) / traits.length + scheduleRoll(`${key}|place|${id}`) * 8,
    }));
    const likedPlaces = scored.sort((a, b) => b.score - a.score).slice(0, PLACE_PICKS).map((x) => x.id);
    const lean = innate.fun + innate.social + innate.adventure - innate.study - innate.work - innate.martial
        + (scheduleRoll(`${key}|chronotype`) * 30 - 15);
    return {
        childId, source: 'formula', persona, sociability, innate,
        favorTraits, likedPlaces, chronotype: lean > 0 ? 'night' : 'day',
    };
}

export const formulaNewbornSource: SyncNewbornBioSource = { kind: 'formula', plan: formulaPlan };

// ── 出生快照 ────────────────────────────────────────────────────────────

/** 快照固定長度：傾向 8＋個性 1＋外向度 2 */
export const NEWBORN_SNAPSHOT_LENGTH = 11;
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
const TRAIT_OFFSET = 32;

export function encodeNewbornSnapshot(bio: NewbornBio): string {
    const traits = LIFE_TRAITS.map((t) => DIGITS[Math.max(0, Math.min(63, bio.innate[t] + TRAIT_OFFSET))]).join('');
    return traits + DIGITS[PERSONAS.indexOf(bio.persona)] + (bio.sociability < 36 ? '0' : '') + bio.sociability.toString(36);
}

/** 由快照還原（種子固定用孩子 id）；格式不對回 null */
export function restoreNewborn(childId: string, snapshot: string): NewbornBio | null {
    if (snapshot.length !== NEWBORN_SNAPSHOT_LENGTH) return null;
    const persona = PERSONAS[DIGITS.indexOf(snapshot[8])];
    const sociability = parseInt(snapshot.slice(9), 36);
    const innate = zeroTraits();
    for (let i = 0; i < LIFE_TRAITS.length; i++) {
        const v = DIGITS.indexOf(snapshot[i]);
        if (v < 0) return null;
        innate[LIFE_TRAITS[i]] = v - TRAIT_OFFSET;
    }
    if (!persona || !Number.isFinite(sociability)) return null;
    return bioOf(childId, keyOf(childId, childId), persona, sociability, innate);
}
