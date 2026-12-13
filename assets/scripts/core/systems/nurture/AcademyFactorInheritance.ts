// @spec-source → 家族傳承雙層規格書 shard-b §3.6（12/09 使用者裁定：學府結業因子傳給下一代）
/**
 * AcademyFactorInheritance — 父母的學府結業因子傳給子嗣（純邏輯，不依賴 cc；已由 AcademyGraduationSettle 結業結算時呼叫）。
 *
 * 規則（12/09 使用者裁定；機率係數放 academy-factor-inheritance.json）：
 * - 只有 3★ 以上的結業因子進傳承池；每顆獨立擲進池機率（3★ 15%、4★ 30%、5★ 50%）。
 * - 傳給子嗣時沿用傳承的「掉 1 星」規則：12/11 使用者裁定，維持 25% 機率掉 1 星（starDropChance，最少 1 星）。
 * - 綠色因子（戰法種子）不傳；只傳 inheritableColors（藍、紅）。
 * - 同色同鍵取最高星、不相加；與子嗣已有的同鍵因子也取最高，星數上限 stackStarCap（9）。
 * - 家學奧義不佔因子格，本檔不處理也不計入格數；子嗣只用已持有的因子數算剩餘格。
 * - 滿格（factorSlotCap）時，放不下的新鍵丟棄星數最低者（同星依色與鍵名以 codepoint 排序，與環境語系無關，結果穩定）。
 * - 亂數：每顆候選用 deriveRngSeed(rootSeedHex, 標籤, 子嗣 id, 來源 id, 色, 鍵) 導出獨立種子，
 *   與其他候選的順序無關，同輸入同結果。
 * - 輸入不被改動；不寫存檔、不寫紀事。
 *
 * Unity 對照：像一個只讀設定的抽卡器，每張卡用自己的種子擲骰，結果可重播。
 */
import { deriveRngSeed } from '../../../shared/foundation/DeterministicRng';
import { AcademyRng } from './AcademyDeterministicRng';
import type { AcademyFactorRecord, GraduationFactorColor } from './AcademyGraduationFactors';
import configJson from '../../../../resources/data/academy-factor-inheritance.json';

export interface AcademyFactorInheritanceConfig {
    /** 進池的最低星數（含） */
    readonly minStars: number;
    /** 各星數的進池機率（0～1）；星數高於表內最大值時沿用最大值 */
    readonly passChanceByStars: Readonly<Record<string, number>>;
    /** 傳承時掉 1 星的機率 */
    readonly starDropChance: number;
    /** 傳承後星數下限 */
    readonly minStar: number;
    /** 同鍵星數上限 */
    readonly stackStarCap: number;
    /** 因子格上限 */
    readonly factorSlotCap: number;
    /** 可傳的顏色（綠不在其中） */
    readonly inheritableColors: readonly GraduationFactorColor[];
}

export const DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG: Readonly<AcademyFactorInheritanceConfig> =
    configJson as unknown as AcademyFactorInheritanceConfig;

export interface AcademyFactorInheritanceSource {
    /** 來源（父或母）的武將 id，用於種子與標記來源 */
    readonly sourceId: string;
    /** 該來源的結業因子（academyGraduationFactors） */
    readonly factors: readonly AcademyFactorRecord[] | undefined;
    /** 該來源的傳承因子世代表（snapshot.factorGenerations）；省略視為全部第 1 代 */
    readonly generations?: Readonly<Record<string, number>>;
}

/** 子嗣已持有的因子（只需色、鍵、星數） */
export interface AcademyChildFactorRef {
    readonly color: string;
    readonly key: string;
    readonly stars: number;
}

export interface AcademyFactorInheritanceInput {
    /** 根種子（任意字串，建議為子嗣出生時的世界種子） */
    readonly rootSeedHex: string;
    /** 子嗣武將 id */
    readonly childId: string;
    /** 父母（或傳承來源）的結業因子 */
    readonly sources: readonly AcademyFactorInheritanceSource[];
    /** 子嗣已持有的因子；省略視為空 */
    readonly existing?: readonly AcademyChildFactorRef[];
    /** 過關率外加百分點（出身天賦）；省略視為 0，加完仍夾在 0～100% */
    readonly passBonusPct?: number;
}

export interface InheritedAcademyFactor {
    readonly color: GraduationFactorColor;
    readonly key: string;
    /** 合併後的最終星數（已取最高、已套上限） */
    readonly stars: number;
    /** 星數最高的來源 */
    readonly from: string;
    /** true＝子嗣已有同鍵、本次只是升星；false＝新佔一格 */
    readonly upgrade: boolean;
}

export interface AcademyFactorInheritanceResult {
    /** 給子嗣的因子（新鍵與升星），依星數高到低、同星依色與鍵排序 */
    readonly granted: InheritedAcademyFactor[];
    /** 因滿格被丟棄的新鍵 */
    readonly dropped: Array<{ color: GraduationFactorColor; key: string; stars: number; from: string }>;
}

const ROLL_TAG = 'academy-factor-inheritance';
const CHANCE_DENOMINATOR = 10000;

function passChance(stars: number, config: AcademyFactorInheritanceConfig): number {
    const table = config.passChanceByStars;
    let best = -1;
    for (const k of Object.keys(table)) {
        const n = Number(k);
        if (Number.isFinite(n) && n <= stars && n > best) best = n;
    }
    return best < 0 ? 0 : Math.max(0, Math.min(1, table[String(best)]));
}

function toPermille(p: number): number {
    return Math.round(Math.max(0, Math.min(1, p)) * CHANCE_DENOMINATOR);
}

interface Candidate {
    color: GraduationFactorColor;
    key: string;
    stars: number;
    from: string;
}

/** 計算父母結業因子傳給子嗣的結果。 */
export function inheritAcademyFactors(
    input: AcademyFactorInheritanceInput,
    config: AcademyFactorInheritanceConfig = DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG,
): AcademyFactorInheritanceResult {
    const colors = new Set<string>(config.inheritableColors);
    // 同色同鍵取最高星；同星保留先出現的來源（來源順序＝傳入順序）
    const best = new Map<string, Candidate>();

    for (const source of input.sources) {
        const list = source.factors ?? [];
        for (const f of list) {
            if (!f || !colors.has(f.color) || typeof f.key !== 'string' || f.key === '') continue;
            // 星數必須是整數（小數、NaN 視為異常資料略過）
            if (!Number.isInteger(f.stars) || f.stars < config.minStars) continue;

            const rng = new AcademyRng(
                // 種子只用色＋鍵（同色同鍵本來就會合併），不用陣列索引，來源因子重排或插入不改變擲骰
                deriveRngSeed(input.rootSeedHex, ROLL_TAG, input.childId, source.sourceId, f.color, f.key),
            );
            // 兩次擲骰一律都擲，結果只依該候選的種子決定
            const passed = rng.chance(toPermille(passChance(f.stars, config) + Math.max(0, input.passBonusPct ?? 0) / 100), CHANCE_DENOMINATOR, 'pass');
            const dropped = rng.chance(toPermille(config.starDropChance), CHANCE_DENOMINATOR, 'drop');
            if (!passed) continue;

            const stars = Math.max(config.minStar, f.stars - (dropped ? 1 : 0));
            const id = `${f.color}:${f.key}`;
            const prev = best.get(id);
            if (!prev || stars > prev.stars) {
                best.set(id, { color: f.color, key: f.key, stars, from: source.sourceId });
            }
        }
    }

    const existingByKey = new Map<string, number>();
    for (const e of input.existing ?? []) {
        const id = `${e.color}:${e.key}`;
        existingByKey.set(id, Math.max(existingByKey.get(id) ?? 0, e.stars));
    }

    const upgrades: InheritedAcademyFactor[] = [];
    const fresh: Candidate[] = [];
    for (const [id, c] of best) {
        const have = existingByKey.get(id);
        if (have === undefined) {
            fresh.push(c);
        } else {
            // 先夾到上限再比較：已在上限（或資料異常超過上限）不算升星
            const capped = Math.min(config.stackStarCap, c.stars);
            if (capped > have) upgrades.push({ ...c, stars: capped, upgrade: true });
        }
    }

    // 以 codepoint 比較（不用 localeCompare：結果會隨 ICU／語系而異）
    const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
    const byRank = (a: Candidate, b: Candidate): number =>
        b.stars - a.stars || cmp(a.color, b.color) || cmp(a.key, b.key);
    fresh.sort(byRank);

    const freeSlots = Math.max(0, config.factorSlotCap - existingByKey.size);
    const kept = fresh.slice(0, freeSlots);
    const dropped = fresh.slice(freeSlots).map((c) => ({ ...c }));

    const granted: InheritedAcademyFactor[] = [
        ...kept.map((c) => ({ ...c, stars: Math.min(config.stackStarCap, c.stars), upgrade: false })),
        ...upgrades,
    ].sort(byRank);
    return { granted, dropped };
}

/**
 * 把傳承結果寫進子嗣已有的因子清單：同色同鍵升到結果星數（granted.stars 已是合併後最終星數），新鍵加在後面。
 * 不改傳入陣列；結果重複套用不變（重入結算安全）。
 */
export function mergeInheritedFactors(
    existing: readonly AcademyFactorRecord[] | undefined,
    granted: readonly InheritedAcademyFactor[],
): AcademyFactorRecord[] {
    const out: AcademyFactorRecord[] = (existing ?? []).map((f) => ({ ...f }));
    for (const g of granted) {
        const same = out.filter((f) => f.color === g.color && f.key === g.key);
        if (same.length > 0) {
            for (const f of same) if (f.stars < g.stars) f.stars = g.stars as AcademyFactorRecord['stars'];
        } else {
            out.push({ color: g.color, key: g.key, stars: g.stars as AcademyFactorRecord['stars'] });
        }
    }
    return out;
}
