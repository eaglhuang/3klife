/**
 * AcademyAptitude — 學府五維適性（純邏輯，不依賴 cc）。
 *
 * 每個孩子入學時依種子抽一組適性：五維各得 S／A／B／C／D 一個等級，訓練成功的成長乘上該等級倍率，
 * 擅長的維度練起來快、不擅長的慢，「練什麼」才有取捨。數值在 assets/resources/data/academy-aptitude.json。
 * 缺資料（舊存檔、欄位不存在、等級看不懂）一律倍率 100，成長與舊版逐位相同。
 * 抽取只用自己的雜湊，不碰引擎亂數流，所以不會改變其他抽籤結果。
 */
import aptitudeJson from '../../../../resources/data/academy-aptitude.json';
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from './AcademyTypes';

export type AcademyAptitudeGrade = 'S' | 'A' | 'B' | 'C' | 'D';
/** 快照上的適性欄位；缺值或缺某維＝不變 */
export type AcademyAptitude = Partial<Record<AcademyStatKey, AcademyAptitudeGrade>>;

interface AptitudeRules {
    enabled?: boolean;
    maxTotalPct?: number;
    minGain?: number;
    gradePct: Record<string, number>;
    patterns: string[][];
}

const RULES = aptitudeJson as unknown as AptitudeRules;
const NEUTRAL_PCT = 100;

const hasGrade = (g: string): boolean => Object.prototype.hasOwnProperty.call(RULES.gradePct, g);

/** 旗標：false 時不抽適性、不乘倍率（缺值視為開啟） */
export function isAcademyAptitudeEnabled(): boolean {
    return RULES.enabled !== false;
}

/** 等級對應倍率（百分比）；看不懂的等級回 100 */
export function aptitudePctOfGrade(grade: string | undefined): number {
    const pct = grade && hasGrade(grade) ? RULES.gradePct[grade] : undefined;
    return typeof pct === 'number' && pct > 0 ? pct : NEUTRAL_PCT;
}

/** 某維的適性倍率（百分比）；沒有適性資料回 100 */
export function aptitudePctFor(aptitude: AcademyAptitude | undefined, stat: AcademyStatKey): number {
    return aptitudePctOfGrade(aptitude?.[stat]);
}

/** 把訓練成功的成長乘上適性倍率（無條件捨去）；倍率 100 時原值回傳 */
export function applyAptitudeGain(gain: number, aptitude: AcademyAptitude | undefined, stat: AcademyStatKey): number {
    if (!isAcademyAptitudeEnabled()) return gain;
    const pct = aptitudePctFor(aptitude, stat);
    if (pct === NEUTRAL_PCT) return gain;
    const floored = Math.floor((gain * pct) / 100);
    const minGain = Number.isFinite(RULES.minGain) ? Math.max(0, RULES.minGain as number) : 0;
    return gain >= 1 ? Math.max(floored, Math.min(minGain, gain)) : floored;
}

/**
 * 總倍率封頂的上限值：成長不超過 baseGain（未乘適性前）的 maxTotalPct%。
 * 旗標關閉、快照沒有適性資料（舊存檔）或缺封頂值時回 Infinity（不封頂）。
 * 適性 B/C/D 也一律封頂（不分等級），避免低適性維度疊倍率後反而比 S 高。
 */
export function aptitudeGainCeiling(baseGain: number, aptitude: AcademyAptitude | undefined): number {
    if (!isAcademyAptitudeEnabled() || !aptitude) return Number.POSITIVE_INFINITY;
    const cap = RULES.maxTotalPct;
    if (typeof cap !== 'number' || !Number.isFinite(cap) || cap <= 0) return Number.POSITIVE_INFINITY;
    return Math.floor((baseGain * cap) / 100);
}

/**
 * 總倍率封頂：適性疊上其他倍率（學堂、夏訓、傷病、彩圈、頓悟、校訓）後，成長不超過 baseGain 的 maxTotalPct%。
 * 沒有適性資料或缺封頂值時原值回傳。封頂只管訓練成功路徑；外出與季事件是固定 delta，不封頂。
 */
export function capAptitudeTotalGain(finalGain: number, baseGain: number, aptitude: AcademyAptitude | undefined, _stat?: AcademyStatKey): number {
    return Math.min(finalGain, aptitudeGainCeiling(baseGain, aptitude));
}

function hashSeed(text: string): number {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

/** 依種子抽一組適性：先挑一個等級組合，再把等級洗牌分給五維；同種子同結果 */
export function rollAcademyAptitude(seedText: string): AcademyAptitude {
    if (!isAcademyAptitudeEnabled()) return {};
    const patterns = RULES.patterns;
    let state = hashSeed(`aptitude|${seedText}`) || 1;
    const next = (): number => {
        state = (Math.imul(state, 1103515245) + 12345) >>> 0;
        return (state >>> 8) / 0x1000000;
    };
    const grades = [...patterns[Math.floor(next() * patterns.length)]];
    for (let i = grades.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const t = grades[i]; grades[i] = grades[j]; grades[j] = t;
    }
    const out: AcademyAptitude = {};
    ACADEMY_STAT_KEYS.forEach((k, idx) => { out[k] = grades[idx] as AcademyAptitudeGrade; });
    return out;
}

/** 讀快照上的適性欄位：只留看得懂的等級，其餘丟掉（舊存檔／壞資料回空物件） */
export function readAcademyAptitude(raw: unknown): AcademyAptitude {
    const out: AcademyAptitude = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const k of ACADEMY_STAT_KEYS) {
        const g = (raw as Record<string, unknown>)[k];
        if (typeof g === 'string' && hasGrade(g)) out[k] = g as AcademyAptitudeGrade;
    }
    return out;
}
