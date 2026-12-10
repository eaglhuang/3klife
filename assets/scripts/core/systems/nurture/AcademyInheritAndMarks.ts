// @spec-source → 學府培育三十六回合三階段推進與訓練效果公式規格書.md (doc_spec_1127)、PROG-2-9182 雙年先祖遺風開獎＋生平白因子印記
/**
 * AcademyInheritAndMarks — 學府雙年繼承開獎（期中與弱冠回合，見 academy-growth-rules.json）與結業生平白因子印記（純邏輯，不依賴 cc）。
 *
 * 數值與門檻對應 assets/resources/data/academy-inherit-marks.json：
 * 1. 雙年先祖遺風開獎：
 *    - P_inherit = clamp(0.15 + S_blue * 0.006 + (midtermMissed ? 0.10 : 0), 0.15, 0.65)
 *    - ΔStat = clamp(round(4 + S_blue * 0.35), 4, 28)
 *    - P_apt = R_pink >= 1 ? clamp(0.08 * R_pink, 0.08, 0.24) : 0（受常規 S 階上限約束）
 * 2. 結業生平白因子印記：
 *    - P_mark = min(1.0, baseByGrade(grade) + min(0.20, resonanceHits * 0.05))
 *    - 星等：C/B→1★、A→2★、S→3★；結構精簡僅存 { id, stars }。
 *    - 無限累積，但子代配種抽樣只取最高星前 2 枚；TP 折扣 5%/★（單印記上限 15%，合併總上限 60%）。
 */
import type { AcademyGrade } from './AcademyGraduation';
import { ACADEMY_STAT_KEYS, type AcademyId, type AcademyLegacySupport, type AcademyStatKey, type IDeterministicRng } from './AcademyTypes';
import type { GeneralGeneConfig } from '../../models/GeneralUnit';
import { resolveFactorColor } from '../FactorInheritance';
import { GREEN_FACTOR_TP_MULTIPLIER } from '../FactorTacticLinkage';

export interface CareerMarkRecord {
    id: string;
    stars: 1 | 2 | 3;
}

export interface AncestralInheritEventRecord {
    turn: number;
    triggered: boolean;
    probability: number;
    targetStat: AcademyStatKey;
    statDelta: number;
    aptitudeBoostTarget?: string;
}

export interface AcademyInheritMarksConfig {
    doubleInheritance: {
        blueStarsCap: number;
        inheritProbBase: number;
        inheritProbPerStar: number;
        inheritProbMax: number;
        midtermFailRiteBonus: number;
        statDeltaBase: number;
        statDeltaPerStar: number;
        statDeltaMin: number;
        statDeltaMax: number;
        pinkAptProbPerStar: number;
        pinkAptProbMin: number;
        pinkAptProbMax: number;
        pinkMaxStars: number;
    };
    careerMarks: {
        gradeBaseProb: Record<AcademyGrade, number>;
        resonanceBonusPerHit: number;
        resonanceBonusMax: number;
        gradeStars: Record<AcademyGrade, 1 | 2 | 3>;
        tpDiscountPerStar: number;
        maxSingleMarkDiscount: number;
        maxTotalTpDiscount: number;
        maxBreedingSampleMarks: number;
        markIdByAcademy: Record<AcademyId, string>;
    };
    ancestry: {
        /** 父母、祖父母、曾祖父母每席的權重 */
        generationWeights: readonly number[];
        /** 藍因子 id → 對應五維（決定先祖主修） */
        statByFactor: Record<string, AcademyStatKey>;
        /** 藍因子 id 查不到時，看武將資料上的中文類型 */
        statByGeneType: Record<string, AcademyStatKey>;
        /** 粉因子 id → 適性升階目標（AcademyGraduation 的寫法） */
        pinkTargetByFactor: Record<string, string>;
    };
}

export const ACADEMY_INHERIT_MARKS_JSON = 'data/academy-inherit-marks';

export const DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG: Readonly<AcademyInheritMarksConfig> = {
    doubleInheritance: {
        blueStarsCap: 70,
        inheritProbBase: 0.15,
        inheritProbPerStar: 0.006,
        inheritProbMax: 0.65,
        midtermFailRiteBonus: 0.1,
        statDeltaBase: 4,
        statDeltaPerStar: 0.35,
        statDeltaMin: 4,
        statDeltaMax: 28,
        pinkAptProbPerStar: 0.08,
        pinkAptProbMin: 0.08,
        pinkAptProbMax: 0.24,
        pinkMaxStars: 3,
    },
    careerMarks: {
        gradeBaseProb: { C: 0.1, B: 0.25, A: 0.5, S: 0.8 },
        resonanceBonusPerHit: 0.05,
        resonanceBonusMax: 0.2,
        gradeStars: { C: 1, B: 1, A: 2, S: 3 },
        tpDiscountPerStar: 0.05,
        maxSingleMarkDiscount: 0.15,
        maxTotalTpDiscount: 0.6,
        maxBreedingSampleMarks: 2,
        markIdByAcademy: {
            ACAD_YINGCHUAN: 'mark_yingchuan_scholar',
            ACAD_YOUZHOU: 'mark_youzhou_cavalry',
            ACAD_JIANGDONG: 'mark_jiangdong_navy',
            ACAD_LUOYANG: 'mark_luoyang_court',
            ACAD_LONGZHONG: 'mark_longzhong_strategy',
        },
    },
    ancestry: {
        generationWeights: [1, 0.5, 0.25],
        statByFactor: {
            gene_command: 'lea', gene_discipline: 'lea', gene_politics: 'pol', gene_halberd: 'str',
            gene_bravery: 'str', gene_courage: 'str', gene_overpower: 'str',
        },
        statByGeneType: { 戰鬥: 'str', 武裝: 'str', 統率: 'lea', 謀略: 'int', 內政: 'pol' },
        pinkTargetByFactor: {
            gene_cavalry: 'cavalry', gene_dash: 'cavalry',
            gene_naval: 'terrain:water', gene_mountain: 'terrain:mountain', gene_forest: 'terrain:forest',
        },
    },
};

let _config: AcademyInheritMarksConfig = DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG;

export function getAcademyInheritMarksConfig(): AcademyInheritMarksConfig {
    return _config;
}

export function configureAcademyInheritMarks(raw: Partial<AcademyInheritMarksConfig> | null | undefined): void {
    if (!raw) return;
    _config = {
        doubleInheritance: { ...DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG.doubleInheritance, ...(raw.doubleInheritance ?? {}) },
        careerMarks: {
            ...DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG.careerMarks,
            ...(raw.careerMarks ?? {}),
            gradeBaseProb: { ...DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG.careerMarks.gradeBaseProb, ...(raw.careerMarks?.gradeBaseProb ?? {}) },
            gradeStars: { ...DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG.careerMarks.gradeStars, ...(raw.careerMarks?.gradeStars ?? {}) },
            markIdByAcademy: { ...DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG.careerMarks.markIdByAcademy, ...(raw.careerMarks?.markIdByAcademy ?? {}) },
        },
        ancestry: { ...DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG.ancestry, ...(raw.ancestry ?? {}) },
    };
}

export function resetAcademyInheritMarks(): void {
    _config = DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG;
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

/** 祖位計算用到的武將欄位 */
export interface AncestorRecord {
    fatherId?: string;
    motherId?: string;
    genes?: readonly GeneralGeneConfig[];
}

export type AncestralStars = Pick<AcademyLegacySupport, 'weightedBlueStars' | 'primaryStat' | 'pinkStars' | 'pinkAptitudeTarget'>;

/**
 * 14 祖位（父母 2、祖父母 4、曾祖父母 8）的因子星數：
 * - weightedBlueStars：每席藍因子星數合計 × 世代權重，加總後不超過 blueStarsCap。
 * - primaryStat：加權星數最多的五維；藍因子都對不到五維時不給（開獎改用學府偏重屬性）。
 * - pinkStars／pinkAptitudeTarget：父母與祖父母中星數最高的一個粉因子。
 * 查不到的祖位略過（只有父母資料就只算父母）；一位祖先都查不到回 null。
 */
export function computeAncestralStars(
    childId: string,
    lookup: (id: string) => AncestorRecord | undefined,
    config: AcademyInheritMarksConfig = _config,
): AncestralStars | null {
    const rules = config.ancestry;
    const byStat: Partial<Record<AcademyStatKey, number>> = {};
    let blue = 0;
    let pinkStars = 0;
    let pinkAptitudeTarget: string | undefined;
    let found = 0;
    const parentsOf = (r: AncestorRecord | undefined): string[] =>
        [r?.fatherId, r?.motherId].filter((id): id is string => !!id);
    let ids = parentsOf(lookup(childId));
    rules.generationWeights.forEach((weight, depth) => {
        const next: string[] = [];
        for (const id of ids) {
            const ancestor = lookup(id);
            if (!ancestor) continue;
            found++;
            next.push(...parentsOf(ancestor));
            for (const gene of ancestor.genes ?? []) {
                const level = gene.level ?? 0;
                if (!gene.id || level <= 0) continue;
                const color = resolveFactorColor(gene.id, undefined, gene);
                if (color === 'blue') {
                    blue += level * weight;
                    const stat = rules.statByFactor[gene.id] ?? rules.statByGeneType[gene.type ?? ''];
                    if (stat) byStat[stat] = (byStat[stat] ?? 0) + level * weight;
                } else if (color === 'pink' && depth < 2) {
                    const target = rules.pinkTargetByFactor[gene.id];
                    const stars = Math.min(config.doubleInheritance.pinkMaxStars, level);
                    if (target && stars > pinkStars) {
                        pinkStars = stars;
                        pinkAptitudeTarget = target;
                    }
                }
            }
        }
        ids = next;
    });
    if (found === 0) return null;
    let primaryStat: AcademyStatKey | undefined;
    for (const key of ACADEMY_STAT_KEYS) {
        if ((byStat[key] ?? 0) > (primaryStat ? byStat[primaryStat] ?? 0 : 0)) primaryStat = key;
    }
    return {
        weightedBlueStars: Math.min(config.doubleInheritance.blueStarsCap, blue),
        ...(primaryStat ? { primaryStat } : {}),
        ...(pinkAptitudeTarget ? { pinkStars, pinkAptitudeTarget } : {}),
    };
}

export function computeInheritProbability(
    weightedBlueStars: number,
    midtermMissedBonus = false,
    config: AcademyInheritMarksConfig = DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG,
): number {
    const d = config.doubleInheritance;
    const stars = clamp(weightedBlueStars, 0, d.blueStarsCap);
    const raw = d.inheritProbBase + stars * d.inheritProbPerStar + (midtermMissedBonus ? d.midtermFailRiteBonus : 0);
    return Number(clamp(raw, d.inheritProbBase, d.inheritProbMax).toFixed(4));
}

export function computeInheritStatDelta(
    weightedBlueStars: number,
    config: AcademyInheritMarksConfig = DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG,
): number {
    const d = config.doubleInheritance;
    const stars = clamp(weightedBlueStars, 0, d.blueStarsCap);
    return clamp(Math.round(d.statDeltaBase + stars * d.statDeltaPerStar), d.statDeltaMin, d.statDeltaMax);
}

export function computePinkAptitudeProbability(
    pinkStars: number,
    config: AcademyInheritMarksConfig = DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG,
): number {
    const d = config.doubleInheritance;
    if (pinkStars < 1) return 0;
    const stars = clamp(pinkStars, 1, d.pinkMaxStars);
    return Number(clamp(d.pinkAptProbPerStar * stars, d.pinkAptProbMin, d.pinkAptProbMax).toFixed(4));
}

export function rollAncestralInheritEvent(
    input: {
        turn: number;
        weightedBlueStars: number;
        targetStat: AcademyStatKey;
        midtermMissedBonus?: boolean;
        pinkStars?: number;
        pinkAptitudeTarget?: string;
    },
    rng: IDeterministicRng,
    config: AcademyInheritMarksConfig = DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG,
): AncestralInheritEventRecord {
    const probability = computeInheritProbability(input.weightedBlueStars, !!input.midtermMissedBonus, config);
    const triggered = rng.chance(Math.round(probability * 10000), 10000, `ancestral-inherit-t${input.turn}`);
    if (!triggered) {
        return {
            turn: input.turn,
            triggered: false,
            probability,
            targetStat: input.targetStat,
            statDelta: 0,
        };
    }
    const statDelta = computeInheritStatDelta(input.weightedBlueStars, config);
    let aptitudeBoostTarget: string | undefined;
    const pinkProb = computePinkAptitudeProbability(input.pinkStars ?? 0, config);
    if (pinkProb > 0 && input.pinkAptitudeTarget) {
        if (rng.chance(Math.round(pinkProb * 10000), 10000, `ancestral-pink-t${input.turn}`)) {
            aptitudeBoostTarget = input.pinkAptitudeTarget;
        }
    }
    return {
        turn: input.turn,
        triggered: true,
        probability,
        targetStat: input.targetStat,
        statDelta,
        ...(aptitudeBoostTarget ? { aptitudeBoostTarget } : {}),
    };
}

export function computeCareerMarkProbability(
    grade: AcademyGrade,
    resonanceHits: number,
    config: AcademyInheritMarksConfig = DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG,
): number {
    const cm = config.careerMarks;
    const base = cm.gradeBaseProb[grade] ?? cm.gradeBaseProb.C;
    const bonus = Math.min(cm.resonanceBonusMax, Math.max(0, resonanceHits) * cm.resonanceBonusPerHit);
    return Number(Math.min(1, base + bonus).toFixed(4));
}

export function rollGraduationCareerMark(
    input: {
        academyId: AcademyId;
        grade: AcademyGrade;
        resonanceHits: number;
    },
    rng: IDeterministicRng,
    config: AcademyInheritMarksConfig = DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG,
): CareerMarkRecord | null {
    const prob = computeCareerMarkProbability(input.grade, input.resonanceHits, config);
    if (!rng.chance(Math.round(prob * 10000), 10000, 'graduation-career-mark')) {
        return null;
    }
    const cm = config.careerMarks;
    return {
        id: cm.markIdByAcademy[input.academyId] ?? `mark_${input.academyId.toLowerCase()}`,
        stars: cm.gradeStars[input.grade] ?? 1,
    };
}

/** 選擇題 2C：印記無限累積，但子代配種只取最高星前 N 枚（預設 2 枚）參與抽樣 */
export function topCareerMarksForBreeding(
    marks: readonly CareerMarkRecord[] | undefined,
    limit: number = DEFAULT_ACADEMY_INHERIT_MARKS_CONFIG.careerMarks.maxBreedingSampleMarks,
): CareerMarkRecord[] {
    if (!marks || marks.length === 0 || limit <= 0) return [];
    return [...marks]
        .sort((a, b) => b.stars - a.stars)
        .slice(0, limit);
}

/** 計算印記提供的戰法 TP 折扣（5%/★，單印記上限 15%，與綠因子合併總上限 60%） */
export function careerMarkTpDiscount(
    marks: readonly CareerMarkRecord[] | undefined,
    matchingMarkId: string,
    greenFactorDiscount = 0,
    config: AcademyInheritMarksConfig = _config,
): number {
    const cm = config.careerMarks;
    const matched = topCareerMarksForBreeding(marks, cm.maxBreedingSampleMarks).find((m) => m.id === matchingMarkId);
    const singleDiscount = matched
        ? Math.min(cm.maxSingleMarkDiscount, matched.stars * cm.tpDiscountPerStar)
        : 0;
    return Number(Math.min(cm.maxTotalTpDiscount, Math.max(0, greenFactorDiscount) + singleDiscount).toFixed(4));
}

const MARK_TAG_PATTERNS: ReadonlyArray<{ markId: string; keywords: readonly string[] }> = [
    { markId: 'mark_youzhou_cavalry', keywords: ['cavalry', '騎兵', '騎術', '突擊', 'mark_youzhou_cavalry'] },
    { markId: 'mark_jiangdong_navy', keywords: ['navy', 'water', '水戰', '水軍', '水師', 'mark_jiangdong_navy'] },
    { markId: 'mark_longzhong_strategy', keywords: ['strategy', 'tactic', '計謀', '奇策', '軍師', '火攻', 'mark_longzhong_strategy'] },
    { markId: 'mark_yingchuan_scholar', keywords: ['scholar', 'politics', '內政', '經學', '治國', 'mark_yingchuan_scholar'] },
    { markId: 'mark_luoyang_court', keywords: ['court', 'diplomacy', 'command', '朝政', '外交', '統率', 'mark_luoyang_court'] },
];

/** 依戰法標籤比對同流派的生平白因子印記 ID（沒有相符則回傳 null） */
export function matchingCareerMarkIdForTags(
    tags: readonly string[],
    marks?: readonly CareerMarkRecord[],
): string | null {
    if (!tags || tags.length === 0) return null;
    const normalized = tags.map((t) => t.toLowerCase());
    for (const entry of MARK_TAG_PATTERNS) {
        if (entry.keywords.some((kw) => normalized.some((t) => t.includes(kw.toLowerCase())))) {
            if (!marks || marks.some((m) => m.id === entry.markId)) {
                return entry.markId;
            }
        }
    }
    return null;
}

/**
 * 結合綠因子基礎折扣與同流派印記折扣計算學習戰法最終 TP 成本（總折扣上限 60%）。
 */
export function applyCareerMarkTpDiscountToCost(
    baseCost: number,
    marks: readonly CareerMarkRecord[] | undefined,
    tacticTags: readonly string[],
    hasGreenFactor: boolean,
    config: AcademyInheritMarksConfig = _config,
): { finalCost: number; totalDiscount: number; matchedMarkId: string | null } {
    const greenDiscount = hasGreenFactor ? 1 - GREEN_FACTOR_TP_MULTIPLIER : 0;
    const matchedMarkId = matchingCareerMarkIdForTags(tacticTags, marks);
    const totalDiscount = matchedMarkId
        ? careerMarkTpDiscount(marks, matchedMarkId, greenDiscount, config)
        : Math.min(config.careerMarks.maxTotalTpDiscount, greenDiscount);
    const finalCost = baseCost <= 0 ? 0 : Math.max(1, Math.ceil(baseCost * (1 - totalDiscount)));
    return { finalCost, totalDiscount, matchedMarkId };
}

/**
 * 配種抽樣雙親生平白因子印記（只取父母各自最高星前 maxBreedingSampleMarks 枚參與抽樣）。
 * 為避免影響既有測試的亂數序列，父母皆無印記時不消耗 random()。
 */
export function inheritCareerMarks(
    fatherMarks: readonly CareerMarkRecord[] | undefined,
    motherMarks: readonly CareerMarkRecord[] | undefined,
    random: () => number,
    config: AcademyInheritMarksConfig = _config,
): CareerMarkRecord[] {
    const limit = config.careerMarks.maxBreedingSampleMarks;
    const pool = [
        ...topCareerMarksForBreeding(fatherMarks, limit),
        ...topCareerMarksForBreeding(motherMarks, limit),
    ];
    if (pool.length === 0) return [];
    const byId = new Map<string, CareerMarkRecord>();
    for (const mark of pool) {
        const prob = Math.min(0.6, Math.max(0.1, mark.stars * 0.15));
        if (random() < prob) {
            const existing = byId.get(mark.id);
            if (!existing || mark.stars > existing.stars) {
                byId.set(mark.id, { id: mark.id, stars: mark.stars });
            }
        }
    }
    return Array.from(byId.values());
}
