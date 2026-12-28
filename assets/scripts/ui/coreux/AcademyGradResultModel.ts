// @spec-source → 學府手機版（使用者裁定 2026-12-23）；結業結算直式入口接線，派工 2026-12-24；期末新版面 2026-12-28
/**
 * AcademyGradResultModel — 把結業控制器寫進彈窗的同一份文字，整理成手機版結業頁的 AcademyGradView（純 TS）。
 *
 * 評級分一律走 AcademyGraduation.ts 的 academyRatingScore／academyGradeOf（進度條、名牌分數、規則說明共用），不在這裡另算。
 * 進度條從「本級起點」算：C 從 0、B 從 574、A 從 609；S 不畫條、改寫「已達最高」。
 */
import { generalStatsOf } from '../../core/systems/nurture/AcademyFinalAllocApply';
import { academyCapLine } from '../../core/systems/StatLayers';
import {
    ACADEMY_GRADE_SCORE_MIN, academyGradeOf, academyRatingScore, midtermMissRatingDeduction,
    type AcademyGrade, type AcademyGraduationResult,
} from '../../core/systems/nurture/AcademyGraduation';
import { ACADEMY_GROWTH_RULES } from '../../core/systems/nurture/AcademyGrowthRules';
import {
    FINAL_ALLOC_OUGI_MIN_GRADE, FINAL_ALLOC_PER_STAT_CAP, FINAL_ALLOC_POINT_TO_STAT,
} from '../../core/systems/nurture/AcademyFinalAllocation';
import type { AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import type { AcademyGradProgress, AcademyGradStat, AcademyGradView } from './AcademyGradLayout';

/** 與結業彈窗的戰法購買列數一致（ACADEMY_GRADUATION_SHOP_ROWS） */
const SHOP_ROWS = 4;

const STAT_FALLBACK: Readonly<Record<string, string>> = { str: '武力', lea: '統率', int: '智力', pol: '政治', cha: '魅力' };

/** 控制器給的評級輸入：評級當時的五維（已入帳快照）與期中扣分；同一組數字算評級分與等級 */
export interface AcademyGradRating {
    stats: Readonly<Record<AcademyStatKey, number>>;
    deduction: number;
}

type LookupT = (key: string, fallback: string) => string;

/** 依 {0}、{1} 填入參數（與彈窗文字同一寫法） */
function fill(template: string, ...args: (string | number)[]): string {
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

/** 各級起點（本級門檻）：C 沒有下限，從 0 起算 */
const GRADE_FLOOR: Readonly<Record<AcademyGrade, number>> = {
    C: 0,
    B: ACADEMY_GRADE_SCORE_MIN.B,
    A: ACADEMY_GRADE_SCORE_MIN.A,
    S: ACADEMY_GRADE_SCORE_MIN.S,
};

/** 進度條：score 落在 grade 的區間內；S 不畫條 */
function progressOf(score: number, grade: AcademyGrade, t: LookupT): AcademyGradProgress {
    if (grade === 'S') return { kind: 'max', caption: t('academy.grad.progress_max', '已達最高') };
    const next = grade === 'C' ? 'B' : grade === 'B' ? 'A' : 'S';
    const from = GRADE_FLOOR[grade];
    const to = ACADEMY_GRADE_SCORE_MIN[next];
    const ratio = Math.max(0, Math.min(1, (score - from) / (to - from)));
    return {
        kind: 'bar',
        ratio,
        caption: fill(t('academy.grad.progress', '{0} 級，再 {1} 分升 {2}'), grade, Math.max(0, to - score), next),
        from: String(from),
        to: String(to),
    };
}

/** 「？」評級說明：門檻、沒達標後果、過了得什麼、期末加點都從規則表讀，不手寫 */
function rulesOf(t: LookupT): { title: string; lines: string[] } {
    const r = ACADEMY_GROWTH_RULES.rating;
    const lines = [
        fill(t('academy.grad.rules_point', '五維每 {0} 點算 1 分；超過 {1} 的部分每 {2} 點算 1 分。'), r.perStatDivisor, r.softCapStat, r.overSlopeDivisor),
        fill(t('academy.grad.rules_grades', '評級分 S ≥ {0}、A ≥ {1}、B ≥ {2}，其餘為 C。'), ACADEMY_GRADE_SCORE_MIN.S, ACADEMY_GRADE_SCORE_MIN.A, ACADEMY_GRADE_SCORE_MIN.B),
        fill(t('academy.grad.rules_midterm', '期中未達標：精力 {0}、心情 {1}、評級 -{2}（不補考）。'), ACADEMY_GROWTH_RULES.midtermGoal.missPenalty.energyDelta, ACADEMY_GROWTH_RULES.mood.midtermGoalMissDelta, midtermMissRatingDeduction(true)),
        t('academy.grad.rules_train_fail', '失敗的訓練仍扣精力。'),
        fill(t('academy.grad.rules_pass', '期中達標：五維 +{0}；評級 {1} 以上解鎖 1 個奧義。'), ACADEMY_GROWTH_RULES.midtermGoal.metReward.statDelta, FINAL_ALLOC_OUGI_MIN_GRADE),
        fill(t('academy.grad.rules_final', '期末加點：{0} 點換 1 屬性，單項上限 {1}。'), FINAL_ALLOC_POINT_TO_STAT, FINAL_ALLOC_PER_STAT_CAP),
        t('academy.grad.rules_c', '評級 C 也能結業。'),
        t('academy.grad.rules_not_sum', '評級分不是五維原始加總，兩者數字不同。'),
    ];
    return { title: t('academy.grad.rules_title', '評級怎麼算'), lines };
}

export function buildAcademyGradResultView(
    result: Readonly<AcademyGraduationResult>,
    texts: Readonly<Record<string, string>>,
    actives: Readonly<Record<string, boolean>>,
    lookup: (key: string) => string = (key) => key,
    rating: Readonly<AcademyGradRating> | null = null,
): AcademyGradView {
    const t: LookupT = (key, fallback) => {
        const v = lookup(key);
        return v && v !== key ? v : fallback;
    };
    const present = (list: (string | undefined)[]): string[] => list.filter((s): s is string => !!s);
    const rows: string[] = [];
    for (let i = 0; i < SHOP_ROWS; i++) {
        if (actives[`btnAcademyGradBuy${i}`]) rows.push(texts[`academyGradShopRow${i}`] ?? '');
    }
    const statName = (key: string): string => t(`ui.academy.ceremony.stat.${key}`, STAT_FALLBACK[key] ?? key);
    const shown = generalStatsOf(result.general);
    const stats: AcademyGradStat[] = Object.entries(shown).map(([key, value]) => ({ label: statName(key), value, pct: value, key }));
    // 五維最低的一項（同分取先出現的）：畫面標出來，下面一行建議多練它
    let weakestIdx = -1;
    stats.forEach((s, i) => { if (weakestIdx < 0 || s.value < stats[weakestIdx].value) weakestIdx = i; });
    if (weakestIdx >= 0) stats[weakestIdx] = { ...stats[weakestIdx], weakest: true };
    // 評級分只在等級與快照一致時給（同一個函式算分與等級；對不上就不畫進度，免得分數與等級打架）
    const ok = !!rating && academyGradeOf(rating.stats, rating.deduction) === result.grade;
    const score = ok && rating ? academyRatingScore(rating.stats, rating.deduction) : null;
    return {
        title: texts.academyGradTitle ?? '',
        subtitle: texts.academyGradGrade ?? '',
        heroName: result.general.name,
        heroId: result.general.id,
        grade: result.grade,
        scoreLabel: score === null ? '' : fill(t('academy.grad.score_label', '評級分 {0}'), score),
        progress: score === null ? null : progressOf(score, result.grade, t),
        practiceHint: weakestIdx >= 0 ? fill(t('academy.grad.practice_hint', '可以多練{0}'), stats[weakestIdx].label) : undefined,
        practiceLabel: t('academy.grad.practice_btn', '回去練習'),
        // 監考一行由控制器算好寫進 texts（只是演出，不進評級分）
        proctor: texts.academyGradProctor || undefined,
        stats,
        tactics: [],
        tacticsLimit: '',
        factors: [],
        factorsLimit: '',
        closeLabel: t('ui.common.confirm', '收下'),
        backLabel: t('academy.grad.back', '返回'),
        result: {
            lines: present([academyCapLine(shown, statName, lookup), texts.academyGradTactics, texts.academyGradTraits, texts.academyGradCareerMark]),
            recapLabel: t('academy.grad.recap_btn', '回顧與典禮'),
            gainsLabel: t('academy.grad.gains', '本年收穫'),
            moreLabel: t('academy.grad.more', '看全部'),
            recap: present([texts.academyGradRecap, texts.academyGradCeremony]),
            // 查得到餘額字才代表有戰法可買區（沒接商店或帳本時不顯示）
            shop: texts.academyGradShopBalance
                ? { label: t('academy.grad.shop_btn', '買戰法'), balance: texts.academyGradShopBalance, rows, empty: texts.academyGradShopRow0 ?? '' }
                : null,
            rules: ok && rating ? rulesOf(t) : null,
        },
    };
}
