/**
 * LifeCivilianIdentity.ts — 市井路人身分（civilian-wire）
 *
 * 純函式，不依賴 cc：
 *  - validateCivilianPool：驗證 assets/resources/data/life-civilian-pool.json（schema life-civilian-pool.v1），
 *    不合法或空的資料回傳 null，呼叫端退回舊做法（life-street-civilians.json 的台詞）；
 *  - pickCivilianIdentity：依季節×時段權重抽職業，再抽姓與名，回傳姓名、職業與冒泡短語。
 * 出現機率＝season 權重 × period 權重（權重 0 表示該時段不出現）。
 */

export type CivilianSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type CivilianPeriod = 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';
export type CivilianLocale = 'zh-TW' | 'zh-CN' | 'ja' | 'en';

export type CivilianRng = () => number;

export interface CivilianNameEntry {
    id: string;
    'zh-TW': string;
    'zh-CN'?: string;
    ja?: string;
    en?: string;
}

export interface CivilianOccupation {
    id: string;
    name: Partial<Record<CivilianLocale, string>> & { 'zh-TW': string };
    bubble: Partial<Record<CivilianLocale, string>> & { 'zh-TW': string };
    weight: Partial<Record<CivilianSeason, number>>;
    period: Partial<Record<CivilianPeriod, number>>;
}

export interface CivilianPool {
    schema: 'life-civilian-pool.v1';
    surnames: CivilianNameEntry[];
    givenNames: CivilianNameEntry[];
    occupations: CivilianOccupation[];
}

export interface CivilianIdentity {
    name: string;
    job: string;
    bubble: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

function validNameList(raw: unknown): raw is CivilianNameEntry[] {
    return Array.isArray(raw) && raw.length > 0 && raw.every((e) => isObject(e) && isNonEmptyString(e.id) && isNonEmptyString(e['zh-TW']));
}

function validOccupation(raw: unknown): raw is CivilianOccupation {
    if (!isObject(raw) || !isNonEmptyString(raw.id)) return false;
    const name = raw.name;
    const bubble = raw.bubble;
    if (!isObject(name) || !isNonEmptyString(name['zh-TW'])) return false;
    if (!isObject(bubble) || !isNonEmptyString(bubble['zh-TW'])) return false;
    return isObject(raw.weight) && isObject(raw.period);
}

/** 驗證路人名池；不合法回傳 null（呼叫端退回舊做法）。 */
export function validateCivilianPool(raw: unknown): CivilianPool | null {
    if (!isObject(raw) || raw.schema !== 'life-civilian-pool.v1') return null;
    if (!validNameList(raw.surnames) || !validNameList(raw.givenNames)) return null;
    if (!Array.isArray(raw.occupations) || raw.occupations.length === 0 || !raw.occupations.every(validOccupation)) return null;
    return {
        schema: 'life-civilian-pool.v1',
        surnames: raw.surnames,
        givenNames: raw.givenNames,
        occupations: raw.occupations,
    };
}

/** 職業在某季節、某時段的出現權重（season × period；缺欄位視為 0）。 */
export function occupationWeight(occ: CivilianOccupation, season: CivilianSeason, period: CivilianPeriod): number {
    const s = occ.weight[season] ?? 0;
    const p = occ.period[period] ?? 0;
    return s > 0 && p > 0 ? s * p : 0;
}

/** 依權重抽一項；總權重為 0 回傳 null。 */
export function pickWeighted<T>(items: readonly T[], weightOf: (item: T) => number, rng: CivilianRng): T | null {
    const weights = items.map((it) => Math.max(0, weightOf(it)));
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) return null;
    let r = rng() * total;
    for (let i = 0; i < items.length; i++) {
        r -= weights[i];
        if (r < 0 && weights[i] > 0) return items[i];
    }
    // 浮點誤差保護：退到最後一個權重大於 0 的項目
    for (let i = items.length - 1; i >= 0; i--) if (weights[i] > 0) return items[i];
    return null;
}

function textOf(obj: Partial<Record<CivilianLocale, string>> & { 'zh-TW': string }, locale: CivilianLocale): string {
    const v = obj[locale];
    return isNonEmptyString(v) ? v : obj['zh-TW'];
}

function nameOf(entry: CivilianNameEntry, locale: CivilianLocale): string {
    const v = entry[locale];
    return isNonEmptyString(v) ? v : entry['zh-TW'];
}

/** 抽一位路人：職業依季節×時段加權，姓名由姓與名隨機組成；權重全 0 時回傳 null。 */
export function pickCivilianIdentity(
    pool: CivilianPool,
    season: CivilianSeason,
    period: CivilianPeriod,
    rng: CivilianRng,
    locale: CivilianLocale = 'zh-TW',
): CivilianIdentity | null {
    const occ = pickWeighted(pool.occupations, (o) => occupationWeight(o, season, period), rng);
    if (!occ) return null;
    const sur = pool.surnames[Math.min(pool.surnames.length - 1, Math.floor(rng() * pool.surnames.length))];
    const giv = pool.givenNames[Math.min(pool.givenNames.length - 1, Math.floor(rng() * pool.givenNames.length))];
    const sn = nameOf(sur, locale);
    const gn = nameOf(giv, locale);
    return {
        name: locale === 'en' ? `${sn} ${gn}` : `${sn}${gn}`,
        job: textOf(occ.name, locale),
        bubble: textOf(occ.bubble, locale),
    };
}
