// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §10 傳承評級、§9 相性表、§3.5 因子星數（PROG-2-10432）
/**
 * LineageRating — 傳承評級純函式（純邏輯，不依賴 cc）
 *
 * 評分公式（§10）：因子星數總和 ＋ 雙師相性加權 ＋ 師徒羈絆（傳承師好感度）＋ 名師加成。
 * 門檻 S 30、A 20、B 10，其餘為 C。數值來源為 data/lineage-rating.json；
 * 加權係數與好感度換算為暫定值（provisional），此處保留同內容預設值供 headless 測試使用。
 */

export type LineageRatingGrade = 'S' | 'A' | 'B' | 'C';
export type LineageCompatSymbol = '◎' | '○' | '△' | '×';

export interface LineageRatingConfig {
    thresholds: { S: number; A: number; B: number };
    compatPointsPerUnit: number;
    bond: { pointsPerLevel: number; maxLevel: number };
    teacherBonusPointsPerUnit: number;
    compatSymbolThresholds: { '◎': number; '○': number; '△': number };
}

export interface LineageRatingInput {
    /** 兩位傳承師的因子星數總和（呼叫端已完成儀式抽取後加總）。 */
    factorStarSum: number;
    /** §9 相性總修正，已夾 ±compatCap。 */
    compatTotal: number;
    /** 師徒羈絆（傳承師好感度等級，0 起算）。 */
    bondLevel: number;
    /** 名師加成（即 teacherEpBonus 小數，例如 0.02 代表 2%）。 */
    teacherEpBonus: number;
}

export interface LineageRatingResult {
    grade: LineageRatingGrade;
    score: number;
    compatSymbol: LineageCompatSymbol;
    breakdown: {
        factorStars: number;
        compatPoints: number;
        bondPoints: number;
        teacherPoints: number;
    };
}

export const DEFAULT_LINEAGE_RATING_CONFIG: LineageRatingConfig = {
    thresholds: { S: 30, A: 20, B: 10 },
    compatPointsPerUnit: 50,
    bond: { pointsPerLevel: 1, maxLevel: 5 },
    teacherBonusPointsPerUnit: 100,
    compatSymbolThresholds: { '◎': 0.08, '○': 0.03, '△': -0.02 },
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

function isFiniteNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v);
}

/**
 * 解析評級設定（缺欄位或型別錯誤即 fail-fast 拋錯，依 §18 慣例）。
 */
export function parseLineageRatingConfig(raw: unknown): LineageRatingConfig {
    const r = raw as Partial<Record<string, any>> | null | undefined;
    if (!r || typeof r !== 'object') throw new Error('lineage-rating: 設定不是物件');
    const t = r.thresholds;
    const b = r.bond;
    const s = r.compatSymbolThresholds;
    const check = (cond: boolean, msg: string) => { if (!cond) throw new Error(`lineage-rating: ${msg}`); };
    check(!!t && isFiniteNumber(t.S) && isFiniteNumber(t.A) && isFiniteNumber(t.B), 'thresholds 缺 S/A/B');
    check(t.S >= t.A && t.A >= t.B && t.B >= 0, 'thresholds 須 S ≥ A ≥ B ≥ 0');
    check(isFiniteNumber(r.compatPointsPerUnit) && r.compatPointsPerUnit >= 0, 'compatPointsPerUnit 缺少或非負');
    check(!!b && isFiniteNumber(b.pointsPerLevel) && b.pointsPerLevel >= 0, 'bond.pointsPerLevel 缺少或非負');
    check(!!b && isFiniteNumber(b.maxLevel) && b.maxLevel >= 0, 'bond.maxLevel 缺少或非負');
    check(isFiniteNumber(r.teacherBonusPointsPerUnit) && r.teacherBonusPointsPerUnit >= 0, 'teacherBonusPointsPerUnit 缺少或非負');
    check(!!s && isFiniteNumber(s['◎']) && isFiniteNumber(s['○']) && isFiniteNumber(s['△']), 'compatSymbolThresholds 缺 ◎/○/△');
    return {
        thresholds: { S: t.S, A: t.A, B: t.B },
        compatPointsPerUnit: r.compatPointsPerUnit,
        bond: { pointsPerLevel: b.pointsPerLevel, maxLevel: b.maxLevel },
        teacherBonusPointsPerUnit: r.teacherBonusPointsPerUnit,
        compatSymbolThresholds: { '◎': s['◎'], '○': s['○'], '△': s['△'] },
    };
}

/** §9 預覽符號：◎（≥ +0.08）、○（+0.03～+0.07）、△（−0.02～+0.02）、×（< −0.02）。 */
export function compatSymbolOf(compatTotal: number, cfg: LineageRatingConfig = DEFAULT_LINEAGE_RATING_CONFIG): LineageCompatSymbol {
    const th = cfg.compatSymbolThresholds;
    if (compatTotal >= th['◎']) return '◎';
    if (compatTotal >= th['○']) return '○';
    if (compatTotal >= th['△']) return '△';
    return '×';
}

/**
 * 計算傳承評級。輸入非有限數值視為 0；好感度與星數不為負。
 */
export function evaluateLineageRating(
    input: LineageRatingInput,
    cfg: LineageRatingConfig = DEFAULT_LINEAGE_RATING_CONFIG,
): LineageRatingResult {
    const stars = isFiniteNumber(input.factorStarSum) ? Math.max(0, input.factorStarSum) : 0;
    const compat = isFiniteNumber(input.compatTotal) ? input.compatTotal : 0;
    const bondLv = isFiniteNumber(input.bondLevel) ? Math.min(Math.max(0, input.bondLevel), cfg.bond.maxLevel) : 0;
    const teacher = isFiniteNumber(input.teacherEpBonus) ? Math.max(0, input.teacherEpBonus) : 0;

    const breakdown = {
        factorStars: round2(stars),
        compatPoints: round2(compat * cfg.compatPointsPerUnit),
        bondPoints: round2(bondLv * cfg.bond.pointsPerLevel),
        teacherPoints: round2(teacher * cfg.teacherBonusPointsPerUnit),
    };
    const score = round2(breakdown.factorStars + breakdown.compatPoints + breakdown.bondPoints + breakdown.teacherPoints);

    let grade: LineageRatingGrade = 'C';
    if (score >= cfg.thresholds.S) grade = 'S';
    else if (score >= cfg.thresholds.A) grade = 'A';
    else if (score >= cfg.thresholds.B) grade = 'B';

    return { grade, score, compatSymbol: compatSymbolOf(compat, cfg), breakdown };
}
