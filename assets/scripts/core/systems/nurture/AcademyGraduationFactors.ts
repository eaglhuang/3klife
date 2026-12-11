// @spec-source → 學府 G09 結業產出藍／紅／綠因子接線設計（第 3、6 節；建議預設值，待 PM 裁定）
/**
 * AcademyGraduationFactors — 學府結業產出藍／紅／綠因子（純邏輯，不依賴 cc，本檔尚未接線）。
 *
 * - 只產出藍（屬性）、紅（壽命）、綠（戰法種子）三色，不產白色（白色由生平白因子印記負責）。
 * - 綠色因子只從呼叫端傳入的「尚未學會的戰法」候選中挑，避免與 skill.grant 重複。
 * - 數量、色權、星等權重全部讀設定，程式不寫死數值（數值由 PM 設計，見 assets/resources/data/academy-graduation-factors.json）。
 * - 冪等：呼叫端若已有結果（existing 不是 undefined），直接回傳副本、不擲骰。
 *
 * Unity 對照：像一個只讀 ScriptableObject 設定的抽獎器，吃注入的隨機來源，結果可重播。
 */
import type { AcademyGrade } from './AcademyGraduation';
import type { IDeterministicRng } from './AcademyTypes';

export type GraduationFactorColor = 'blue' | 'red' | 'green';

export const GRADUATION_FACTOR_COLORS: readonly GraduationFactorColor[] = ['blue', 'red', 'green'];

export type GraduationFactorStars = 1 | 2 | 3 | 4 | 5;

export interface AcademyFactorRecord {
    color: GraduationFactorColor;
    /** 藍＝屬性鍵（str/lea/int/pol/cha）；紅＝壽命鍵；綠＝戰法 id */
    key: string;
    stars: GraduationFactorStars;
}

export interface AcademyGraduationFactorConfig {
    /** 各評級固定產出數 ＋ 額外擲一顆的機率（0～1） */
    countByGrade: Record<AcademyGrade, { fixed: number; chance: number }>;
    /** 三色權重；權重 0 或無候選池的色不參與抽取 */
    colorWeights: Record<GraduationFactorColor, number>;
    /** 各評級的 1～5 星權重（索引 0 對應 1 星） */
    starWeightsByGrade: Record<AcademyGrade, readonly number[]>;
    /** 藍、紅的鍵池；綠色鍵由呼叫端傳入候選戰法 */
    keyPools: { blue: readonly string[]; red: readonly string[] };
}

export const DEFAULT_ACADEMY_GRADUATION_FACTOR_CONFIG: Readonly<AcademyGraduationFactorConfig> = {
    countByGrade: {
        S: { fixed: 2, chance: 0 },
        A: { fixed: 1, chance: 0 },
        B: { fixed: 0, chance: 0.5 },
        C: { fixed: 0, chance: 0.2 },
    },
    colorWeights: { blue: 1, red: 1, green: 1 },
    starWeightsByGrade: {
        S: [0, 0, 1, 3, 6],
        A: [0, 2, 5, 3, 0],
        B: [3, 5, 2, 0, 0],
        C: [6, 3, 1, 0, 0],
    },
    keyPools: {
        blue: ['str', 'lea', 'int', 'pol', 'cha'],
        red: ['lifespan'],
    },
};

export interface RollGraduationFactorsInput {
    grade: AcademyGrade;
    /** 尚未學會的戰法 id（綠色因子候選） */
    greenCandidates?: readonly string[];
    /** 已擲過的結果；不是 undefined 時直接回傳副本、不擲骰（冪等） */
    existing?: readonly AcademyFactorRecord[];
}

function copyFactors(factors: readonly AcademyFactorRecord[]): AcademyFactorRecord[] {
    return factors.map((f) => ({ color: f.color, key: f.key, stars: f.stars }));
}

function dedupeCandidates(candidates: readonly string[] | undefined): string[] {
    const out: string[] = [];
    for (const raw of candidates ?? []) {
        const id = typeof raw === 'string' ? raw.trim() : '';
        if (id && out.indexOf(id) < 0) out.push(id);
    }
    return out;
}

function sum(values: readonly number[]): number {
    let total = 0;
    for (const v of values) total += v;
    return total;
}

/** 結業因子擲骰；純函式（輸入不被改動），同種子同結果 */
export function rollGraduationFactors(
    input: RollGraduationFactorsInput,
    rng: IDeterministicRng,
    config: AcademyGraduationFactorConfig = DEFAULT_ACADEMY_GRADUATION_FACTOR_CONFIG,
): AcademyFactorRecord[] {
    if (input.existing !== undefined) return copyFactors(input.existing);

    const countRule = config.countByGrade[input.grade] ?? config.countByGrade.C;
    let count = Math.max(0, Math.floor(countRule.fixed));
    if (countRule.chance > 0) {
        const num = Math.round(Math.min(1, countRule.chance) * 10000);
        if (rng.chance(num, 10000, 'graduation-factor:count')) count += 1;
    }

    const greenPool = dedupeCandidates(input.greenCandidates);
    const pools: Record<GraduationFactorColor, readonly string[]> = {
        blue: config.keyPools.blue,
        red: config.keyPools.red,
        green: greenPool,
    };
    const out: AcademyFactorRecord[] = [];
    for (let i = 0; i < count; i++) {
        const colorWeights = GRADUATION_FACTOR_COLORS.map((c) =>
            pools[c].length > 0 ? Math.max(0, config.colorWeights[c]) : 0,
        );
        if (sum(colorWeights) <= 0) break;
        const color = GRADUATION_FACTOR_COLORS[rng.pickWeighted(colorWeights, `graduation-factor:color:${i}`)];

        const pool = pools[color];
        const key = pool[rng.nextInt(pool.length, `graduation-factor:key:${i}`)];

        const starWeights = config.starWeightsByGrade[input.grade] ?? config.starWeightsByGrade.C;
        if (sum(starWeights) <= 0) break;
        const stars = (rng.pickWeighted(starWeights, `graduation-factor:star:${i}`) + 1) as GraduationFactorStars;

        out.push({ color, key, stars });
    }
    return out;
}
