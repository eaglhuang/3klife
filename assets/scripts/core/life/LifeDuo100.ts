/**
 * LifeDuo100.ts — 生活圈「小互動 100」的挑選純函式（無 cc、無中文、不存檔、不做冷卻）。
 * 資料：resources/data/life-duo100.json（呼叫端讀入後傳進來）。
 *
 * 規則（總PM 裁定）：
 * - 感情類雙方 18 歲以上；打鬧、幫忙類雙方 16 歲以上；學府學生不進這套。
 * - 「認識」＝有互動紀錄或好感紀錄（由呼叫端用參數傳入）。
 * - 已故者不出現（沿用 isGeneralDead）。
 * - 以季序與武將 id 決定性挑選；同樣輸入永遠得到同一則。
 */
import type { GeneralConfig } from '../models/GeneralUnit';
import { ADULT_ONLY_AGE } from '../../shared/rules/AgeGate';
import { isGeneralDead } from '../systems/GeneralAging';
import { hashSeed } from './LifeSeedRng';

export type Duo100Relation = 'stranger' | 'acquaintance' | 'friend' | 'rival' | 'spouse' | 'sworn' | 'family';
/** 由呼叫端給的基礎關係（不含「認識」；認識由好感／互動紀錄推得） */
export type Duo100BaseRelation = 'stranger' | 'friend' | 'rival' | 'spouse' | 'sworn' | 'family';

/** 感情類與提親、婚配、書信同一門檻（共用 ADULT_ONLY_AGE） */
export const DUO100_ROMANCE_MIN_AGE = ADULT_ONLY_AGE;
export const DUO100_PLAY_MIN_AGE = 16;

export interface Duo100Choice { textKey: string; resultKey: string; affinity: number }
export interface Duo100Item {
    id: string;
    place: string;
    /** null＝任何時段都可 */
    period: string | null;
    rel: Duo100Relation;
    romance: boolean;
    /** 情境旁白的文字鍵；原稿沒有描述的筆不帶 */
    introKey?: string;
    gestureA: string;
    gestureB: string;
    /** 二選一：[選得好, 搞笑] */
    choices: readonly Duo100Choice[];
}

export interface Duo100Person {
    id: string;
    /** 沒有年齡資料＝不出現 */
    age: number | null;
    /** 學府學生不進這套 */
    student: boolean;
    /** 已故者不出現 */
    dead: boolean;
}

/** 兩人之間的事實：基礎關係、好感紀錄（null＝沒有）、是否有互動紀錄 */
export interface Duo100PairFacts {
    base: Duo100BaseRelation;
    affinity: number | null;
    interacted: boolean;
}

export interface Duo100Pick { item: Duo100Item; a: string; b: string; relation: Duo100Relation }

/** 同一場所每生活日最多幾則、全天最多幾則 */
export const DUO100_PER_PLACE_DAY = 1;
export const DUO100_PER_DAY = 2;

/** 出過的紀錄（只在記憶體，不進存檔）：當天每出一則記一個場所 */
export interface Duo100Quota { day: number; places: readonly string[] }

export function duo100QuotaAllows(q: Duo100Quota, day: number, place: string): boolean {
    if (q.day !== day) return true;
    return q.places.length < DUO100_PER_DAY && q.places.filter((p) => p === place).length < DUO100_PER_PLACE_DAY;
}

/** 出了一則（之後略過也算） */
export function duo100QuotaUse(q: Duo100Quota, day: number, place: string): Duo100Quota {
    return { day, places: q.day === day ? q.places.concat([place]) : [place] };
}

/** 從武將資料建出挑選用的人（年齡、學生由呼叫端給） */
export function duo100PersonOf(general: GeneralConfig, age: number | null, student: boolean): Duo100Person {
    return { id: general.id, age, student, dead: isGeneralDead(general) };
}

/** 有好感紀錄或互動紀錄就算「認識」；基礎是陌生才會變成認識 */
export function duo100RelationOf(facts: Duo100PairFacts): Duo100Relation {
    if (facts.base !== 'stranger') return facts.base;
    return facts.affinity !== null || facts.interacted ? 'acquaintance' : 'stranger';
}

/** 選第幾個（0＝選得好，1＝搞笑）的好感加成；越界回 0 */
export function duo100AffinityGain(item: Duo100Item, choiceIndex: number): number {
    const c = item.choices[choiceIndex];
    return c ? c.affinity : 0;
}

function minAgeOf(item: Duo100Item): number {
    return item.romance ? DUO100_ROMANCE_MIN_AGE : DUO100_PLAY_MIN_AGE;
}

function eligiblePair(item: Duo100Item, a: Duo100Person, b: Duo100Person, relation: Duo100Relation): boolean {
    if (relation !== item.rel) return false;
    const need = minAgeOf(item);
    return a.age !== null && b.age !== null && a.age >= need && b.age >= need;
}

/**
 * 從在場的人裡挑一則：場所、時段要對；兩人都要過年齡、非學生、未故；關係與好感／互動紀錄要符合。
 * seasonIndex＝目前季序；同一季、同一場所、同一群人，結果固定。沒有可演的回 null。
 */
export function pickDuo100(
    items: readonly Duo100Item[], placeId: string, period: string | null, seasonIndex: number,
    people: readonly Duo100Person[], pairOf: (a: string, b: string) => Duo100PairFacts,
): Duo100Pick | null {
    const sortedItems = items.slice().sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    const alive = people.filter((p) => !p.dead && !p.student && p.age !== null)
        .slice().sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    const cands: Duo100Pick[] = [];
    for (let x = 0; x < alive.length; x++) {
        for (let y = x + 1; y < alive.length; y++) {
            const a = alive[x];
            const b = alive[y];
            const relation = duo100RelationOf(pairOf(a.id, b.id));
            for (let k = 0; k < sortedItems.length; k++) {
                const item = sortedItems[k];
                if (item.place !== placeId) continue;
                if (item.period !== null && item.period !== period) continue;
                if (!eligiblePair(item, a, b, relation)) continue;
                cands.push({ item, a: a.id, b: b.id, relation });
            }
        }
    }
    if (cands.length === 0) return null;
    const ids = alive.map((p) => p.id).join(',');
    const idx = hashSeed(`${seasonIndex}|${placeId}|${ids}`) % cands.length;
    return cands[idx];
}
