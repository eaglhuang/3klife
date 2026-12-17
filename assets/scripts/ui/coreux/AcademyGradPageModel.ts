// @spec-source → 學府畢業成績（設計 academy-ux v4 06）；派工 12/17 16:10 傳承組（06 先接，07 支援卡編組待接）
/**
 * AcademyGradPageModel — 畢業成績頁的純資料轉換（不依賴 cc）。
 *
 * 輸入用現有結業結果 AcademyGraduationResult，加上呼叫端給的五維與評級分；輸出 coreux 版面要的 AcademyGradView。
 * 數值全用現有資料：評級沿用 result.grade、戰法用 result.newTactics、因子用 result.graduationFactors。
 * 名稱查不到時照實寫（戰法「一門戰法」、因子用 key），不編假名字。
 */
import type { AcademyGraduationResult } from '../../core/systems/nurture/AcademyGraduation';
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import { statLabelText, type AcademyFlowTextLookup } from '../core/AcademyFlowView';
import type { AcademyGradStat, AcademyGradView } from './AcademyGradLayout';

export const GRAD_TACTIC_LIMIT = 3;
export const GRAD_FACTOR_LIMIT = 2;

export interface GradPageFactor { key: string; stars: number }

export interface GradPageInput {
    result: Readonly<AcademyGraduationResult>;
    /** 五維現值（host 從 snapshot.stats 取） */
    stats: Readonly<Record<AcademyStatKey, number>>;
    /** 結業評級分（host 用 academyRatingScore 算好） */
    score: number;
    /** 結業回合（顯示用） */
    turn: number;
    heroName: string;
    heroId: string;
    /** 戰法 id → 名稱；查不到時顯示「一門戰法」 */
    tacticName?: (id: string) => string | undefined;
    /** 因子 → 顯示名；省略時用 key */
    factorName?: (f: GradPageFactor) => string | undefined;
}

/** 戰法格：有名的依序放，剩下的補「空位（還有 n 個）」一格 */
export function tacticCells(names: readonly string[], limit: number = GRAD_TACTIC_LIMIT): string[] {
    const cells = names.slice(0, limit);
    const left = limit - cells.length;
    if (left > 0) cells.push(`空位（還有 ${left} 個）`);
    return cells;
}

/** 因子格：有的依序放，沒有的補「未取得」一格 */
export function factorCells(names: readonly string[], limit: number = GRAD_FACTOR_LIMIT): string[] {
    const cells = names.slice(0, limit);
    const left = limit - cells.length;
    if (left > 0) cells.push('未取得');
    return cells;
}

export function gradPageView(input: GradPageInput, lookup: AcademyFlowTextLookup = (k) => k): AcademyGradView {
    const r = input.result;
    const stats: AcademyGradStat[] = ACADEMY_STAT_KEYS.map((key) => {
        const value = input.stats[key];
        return { label: statLabelText(lookup, key), value, pct: Math.max(0, Math.min(100, value)) };
    });
    const tacticNames = r.newTactics.map((id) => input.tacticName?.(id) ?? '一門戰法');
    const factorNames = (r.graduationFactors ?? []).map((f) => input.factorName?.(f) ?? f.key);
    return {
        title: '結業成績',
        subtitle: `學府・結業（第 ${input.turn} 回合）`,
        heroName: input.heroName,
        heroId: input.heroId,
        grade: r.grade,
        scoreLabel: `結業評級分 ${input.score}（${r.grade}）`,
        stats,
        tactics: tacticCells(tacticNames),
        tacticsLimit: `戰法（上限 ${GRAD_TACTIC_LIMIT}）`,
        factors: factorCells(factorNames),
        factorsLimit: `傳承因子（上限 ${GRAD_FACTOR_LIMIT}）`,
        closeLabel: '收下',
    };
}
