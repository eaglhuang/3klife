// @spec-source → 女神祈禱畫面稿 50～59＋分鏡逐格表 69b（academy-flow-1209，12/09）；數值全部來自 computeGoddessPrayer 的結果，本檔不重算
/**
 * AcademyGoddessPrayerView — 女神祈禱 9 格分鏡的純資料檢視模型（純邏輯，不依賴 cc，不做畫面）。
 *
 * 只把 AcademyGoddessPrayerResult（＋選填的教官清單）整理成 9 格的時間軸與每格要顯示的數字、
 * 光環階級、虛影亮度、小成就與評級預告。文案一律給 i18n key（ui.academy.prayer.*），由畫面層翻譯。
 * 不改傳入物件、不改引擎；演出只讀結果，不做任何祈禱運算。
 *
 * 接點（由呼叫端負責，本檔不接）：FlowView／Controller 取得結果後呼叫 buildAcademyGoddessPrayerView。
 */
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from './AcademyTypes';
import {
    ACADEMY_GODDESS_PRAYER_CONFIG as DEFAULT_CFG,
    type AcademyGoddessPrayerConfig,
    type AcademyGoddessPrayerResult,
    type AcademyPrayerAchievement,
    type AcademyPrayerMentor,
    type AcademyPrayerStatResult,
    prayerCreditedStats,
} from './AcademyGoddessPrayer';
import {
    ACADEMY_GRADE_SCORE_MIN,
    academyGradeOf,
    academyRatingScore,
    midtermMissRatingDeduction,
    midtermPenaltyNoteOf,
    type AcademyGrade,
} from './AcademyGraduation';

/** 分鏡總長（秒） */
export const ACADEMY_PRAYER_TOTAL_SEC = 55;

/** 五維標籤文案 key（與畫面稿一致：武力、統率、智力、政治、魅力） */
export const ACADEMY_PRAYER_STAT_LABEL_KEYS: Readonly<Record<AcademyStatKey, string>> = {
    str: 'ui.academy.prayer.stat.str',
    lea: 'ui.academy.prayer.stat.lea',
    int: 'ui.academy.prayer.stat.int',
    pol: 'ui.academy.prayer.stat.pol',
    cha: 'ui.academy.prayer.stat.cha',
};

/** 彩圈光環階級 → 文案 key（白／青／紫／金／虹） */
export const ACADEMY_PRAYER_RING_LABEL_KEYS: Readonly<Record<string, string>> = {
    WHITE: 'ui.academy.prayer.ring.WHITE',
    CYAN: 'ui.academy.prayer.ring.CYAN',
    PURPLE: 'ui.academy.prayer.ring.PURPLE',
    GOLD: 'ui.academy.prayer.ring.GOLD',
    RAINBOW: 'ui.academy.prayer.ring.RAINBOW',
};

/** 小成就徽章（畫面五枚，固定順序） */
export const ACADEMY_PRAYER_BADGE_ORDER = ['STAR_RESONANCE', 'FIVE_STAR_CHAIN', 'MENTOR_MOUNTAIN', 'CROSS_PASS', 'AUSPICIOUS'] as const;
export type AcademyPrayerBadgeId = (typeof ACADEMY_PRAYER_BADGE_ORDER)[number];

/** 略過方式：free＝隨時可略過；long-press＝長按 1 秒才略過（高潮格）；none＝不可略過 */
export type AcademyPrayerSkipPolicy = 'free' | 'long-press' | 'none';

/** 教官虛影亮度分層（畫面稿 55：85 大放光、66 明亮、52 中、31 微光） */
export type AcademyPrayerMentorGlow = 'BLAZE' | 'BRIGHT' | 'MID' | 'FAINT';

export interface AcademyPrayerFrameTiming {
    readonly index: number;
    readonly id: string;
    readonly titleKey: string;
    readonly startSec: number;
    readonly endSec: number;
    readonly skip: AcademyPrayerSkipPolicy;
    /** 自動往下一格的秒數；null 表示等玩家操作 */
    readonly autoAdvanceSec: number | null;
    /** 點擊加速（每條時間縮為 0.5 秒）；只有第 4 格有 */
    readonly tapToSpeedUp: boolean;
}

/** 9 格固定時間軸（69b 逐格表：0–5、5–11、11–18、18–26、26–32、32–41、41–46、46–52、52–55） */
export const ACADEMY_PRAYER_TIMELINE: readonly AcademyPrayerFrameTiming[] = [
    { index: 1, id: 'EVE', titleKey: 'ui.academy.prayer.frame.1', startSec: 0, endSec: 5, skip: 'free', autoAdvanceSec: null, tapToSpeedUp: false },
    { index: 2, id: 'DESCEND', titleKey: 'ui.academy.prayer.frame.2', startSec: 5, endSec: 11, skip: 'free', autoAdvanceSec: null, tapToSpeedUp: false },
    { index: 3, id: 'PRAYER', titleKey: 'ui.academy.prayer.frame.3', startSec: 11, endSec: 18, skip: 'free', autoAdvanceSec: null, tapToSpeedUp: false },
    { index: 4, id: 'WAVE_1', titleKey: 'ui.academy.prayer.frame.4', startSec: 18, endSec: 26, skip: 'free', autoAdvanceSec: null, tapToSpeedUp: true },
    { index: 5, id: 'WAVE_2', titleKey: 'ui.academy.prayer.frame.5', startSec: 26, endSec: 32, skip: 'free', autoAdvanceSec: null, tapToSpeedUp: false },
    { index: 6, id: 'WAVE_3', titleKey: 'ui.academy.prayer.frame.6', startSec: 32, endSec: 41, skip: 'long-press', autoAdvanceSec: null, tapToSpeedUp: false },
    { index: 7, id: 'ACHIEVE', titleKey: 'ui.academy.prayer.frame.7', startSec: 41, endSec: 46, skip: 'free', autoAdvanceSec: null, tapToSpeedUp: false },
    { index: 8, id: 'SETTLE', titleKey: 'ui.academy.prayer.frame.8', startSec: 46, endSec: 52, skip: 'none', autoAdvanceSec: 6, tapToSpeedUp: false },
    { index: 9, id: 'NEW_YEAR', titleKey: 'ui.academy.prayer.frame.9', startSec: 52, endSec: 55, skip: 'none', autoAdvanceSec: 3, tapToSpeedUp: false },
];

/** 第 1 格：修業紀錄（訓練次數、彩圈圈數，由結果反推，與 computeGoddessPrayer 同一套係數） */
export interface AcademyPrayerLedgerRow {
    readonly statKey: AcademyStatKey;
    readonly labelKey: string;
    readonly trains: number;
    readonly circles: number;
}

/** 第 3 格：訓練榜條形圖 */
export interface AcademyPrayerTrainBar {
    readonly statKey: AcademyStatKey;
    readonly labelKey: string;
    readonly trains: number;
    readonly isMain: boolean;
}

/** 第 4、5、6 格共用：每維的數字階梯（舊值 → 新值），數字由結果提供 */
export interface AcademyPrayerStepRow {
    readonly statKey: AcademyStatKey;
    readonly labelKey: string;
    readonly before: number;
    /** 祈禱前的階梯數字：[現值, 第一波後, 加師恩後, 祈禱後（已套壓縮與上限）] */
    readonly steps: readonly number[];
    readonly wave1: number;
    readonly mentor: number;
    readonly isMain: boolean;
    readonly ringTier: string;
    readonly ringLabelKey: string;
    /** 金／虹光環才疊一層鈴音（畫面用） */
    readonly extraChime: boolean;
    readonly compressed: boolean;
    readonly capped: boolean;
    readonly applied: number;
    readonly after: number;
}

/** 第 5 格：教官／支援卡虛影 */
export interface AcademyPrayerMentorCard {
    readonly id: string | null;
    readonly specialty: AcademyStatKey;
    readonly specialtyLabelKey: string;
    readonly bond: number;
    readonly glow: AcademyPrayerMentorGlow;
    /** 只有羈絆達門檻才會加持；未達者為 false */
    readonly blessing: boolean;
    /** 羈絆 ≥80 者出場輕震 */
    readonly shake: boolean;
}

/** 第 6 格：主屬性大爆發 */
export interface AcademyPrayerMainBurst {
    readonly statKey: AcademyStatKey;
    readonly labelKey: string;
    readonly before: number;
    readonly steps: readonly number[];
    readonly mulLabelKey: string;
    readonly mainMul: number;
    readonly burst: number;
    readonly applied: number;
    readonly after: number;
    /** 距上限還有多少 */
    readonly roomLeft: number;
    readonly overflow: number;
}

/** 第 7 格：小成就徽章 */
export interface AcademyPrayerBadgeView {
    readonly id: AcademyPrayerBadgeId;
    readonly labelKey: string;
    readonly unlocked: boolean;
    /** 越關明細（只有 CROSS_PASS 有，每越過一道門檻一筆） */
    readonly crossPasses: readonly AcademyPrayerCrossPassView[];
}

/** 越關的一筆明細：哪一維、越過的門檻數值、稱號文案 key */
export interface AcademyPrayerCrossPassView {
    readonly statLabelKey: string;
    readonly threshold: number;
    readonly titleKey: string;
}

/** 第 8 格：評級預告 */
export interface AcademyPrayerGradePreview {
    readonly gradeBefore: AcademyGrade;
    readonly gradeAfter: AcademyGrade;
    /** 下一級；已是 S 為 null */
    readonly nextGrade: Exclude<AcademyGrade, 'C'> | null;
    /** 距下一級還差多少分（RatingScore 尺度）；沒有下一級為 null */
    readonly nextScoreGap: number | null;
    readonly scoreAfter: number;
    /** 期中未達標扣分（RatingScore 尺度）；未扣為 0 */
    readonly midtermPenalty: number;
    /** 「期中未達標 −N」說明（key＋參數）；未扣為 null，文案由畫面層翻譯 */
    readonly midtermPenaltyNote: { readonly key: 'ui.academy.rating.midterm_penalty'; readonly args: readonly [string] } | null;
}

export interface AcademyPrayerViewOptions {
    /** 本學年的教官／支援卡（有才畫第 5 格虛影） */
    readonly mentors?: readonly AcademyPrayerMentor[];
    /** 天賦「運籌」覺醒進度（0～100）；沒有則畫面顯示待定 */
    readonly talentProgressPct?: number | null;
    /** 設定表（測試或校準用），預設為正式設定 */
    readonly cfg?: AcademyGoddessPrayerConfig;
    /** 期中是否未達標（有才依 midtermMissRatingDeduction 扣分；不給或 false 則不扣） */
    readonly midtermMissed?: boolean;
    /** 直接指定扣分值（優先於 midtermMissed）；不給則由 midtermMissed 推得，扣完不低於 0 */
    readonly deduction?: number;
}

export interface AcademyGoddessPrayerView {
    readonly year: number;
    readonly titleKey: 'ui.academy.prayer.title';
    readonly totalSec: number;
    readonly mainStat: AcademyStatKey;
    readonly mainStatLabelKey: string;
    readonly overrideUsed: boolean;
    /** 祈福信物改祈按鈕：設定允許且本次未改祈時顯示 */
    readonly showOverrideButton: boolean;
    readonly timeline: readonly AcademyPrayerFrameTiming[];
    /** 第 1 格 */
    readonly ledger: readonly AcademyPrayerLedgerRow[];
    /** 第 2 格：五星名牌 key（依 69b 次序） */
    readonly starLabelKeys: readonly string[];
    /** 第 3 格 */
    readonly trainBars: readonly AcademyPrayerTrainBar[];
    /** 第 4 格：第一波 */
    readonly wave1: readonly AcademyPrayerStepRow[];
    /** 第 5 格：第二波（虛影＋加持合計） */
    readonly mentorCards: readonly AcademyPrayerMentorCard[];
    readonly mentorTotals: readonly { readonly statKey: AcademyStatKey; readonly labelKey: string; readonly value: number }[];
    readonly mentorTotalSum: number;
    /** 第 6 格：主屬性（第三波） */
    readonly mainBurst: AcademyPrayerMainBurst;
    /** 第 7 格 */
    readonly badges: readonly AcademyPrayerBadgeView[];
    readonly talentProgressPct: number | null;
    /** 第 8 格：修業後／祈禱／現值。各維入帳列：after 為實際入帳值（含小成就全維加成、總量夾限後），clipped 為被夾掉的量（總量 2000 夾限） */
    readonly settleRows: readonly { readonly statKey: AcademyStatKey; readonly labelKey: string; readonly before: number; readonly gain: number; readonly after: number; readonly clipped: number }[];
    readonly totalBefore: number;
    readonly totalGain: number;
    readonly totalAfter: number;
    /** 被總量夾限夾掉的合計（0 表示沒夾）；畫面可顯示「總量上限扣除」 */
    readonly clippedTotal: number;
    readonly overflowTotal: number;
    readonly overflowPoints: number;
    readonly grade: AcademyPrayerGradePreview;
    /** 第 9 格：首次彩圈加成（來自星輝共鳴，沒有則 null） */
    readonly nextYearBonusPct: number | null;
    readonly nextYear: number;
}

function ringLabel(tier: string): string {
    return ACADEMY_PRAYER_RING_LABEL_KEYS[tier] ?? ACADEMY_PRAYER_RING_LABEL_KEYS.WHITE;
}

function glowOf(bond: number): AcademyPrayerMentorGlow {
    if (bond >= 80) return 'BLAZE';
    if (bond >= 60) return 'BRIGHT';
    if (bond >= 50) return 'MID';
    return 'FAINT';
}

/** 由結果反推本年訓練次數與彩圈圈數（base 與 ringMul 是結算時寫入的精確值，反推可還原整數） */
function trainsOf(row: AcademyPrayerStatResult, cfg: AcademyGoddessPrayerConfig): number {
    return Math.max(0, Math.round((row.base - cfg.baseFlat) / cfg.basePerTrain));
}

function circlesOf(row: AcademyPrayerStatResult, cfg: AcademyGoddessPrayerConfig): number {
    return Math.max(0, Math.round((row.ringMul - 1) / cfg.ringPerCircle));
}

function stepsOf(row: AcademyPrayerStatResult): readonly number[] {
    return [row.before, row.before + row.wave1, row.before + row.wave2, row.after];
}

/**
 * 把祈禱結果整理成 9 格分鏡的檢視資料。結果為純資料，本函式不改動傳入物件。
 */
export function buildAcademyGoddessPrayerView(result: AcademyGoddessPrayerResult, options: AcademyPrayerViewOptions = {}): AcademyGoddessPrayerView {
    const cfg = options.cfg ?? DEFAULT_CFG;
    const rows = ACADEMY_STAT_KEYS.map((k) => result.perStat[k]);
    const mainRow = result.perStat[result.mainStat];

    const ledger: AcademyPrayerLedgerRow[] = rows.map((r) => ({
        statKey: r.stat, labelKey: ACADEMY_PRAYER_STAT_LABEL_KEYS[r.stat], trains: trainsOf(r, cfg), circles: circlesOf(r, cfg),
    }));

    const trainBars: AcademyPrayerTrainBar[] = ledger.map((l) => ({
        statKey: l.statKey, labelKey: l.labelKey, trains: l.trains, isMain: l.statKey === result.mainStat,
    }));

    const stepRows: AcademyPrayerStepRow[] = rows.map((r) => ({
        statKey: r.stat,
        labelKey: ACADEMY_PRAYER_STAT_LABEL_KEYS[r.stat],
        before: r.before,
        steps: stepsOf(r),
        wave1: r.wave1,
        mentor: r.mentor,
        isMain: r.isMain,
        ringTier: r.ringTier,
        ringLabelKey: ringLabel(r.ringTier),
        extraChime: r.ringTier === 'GOLD' || r.ringTier === 'RAINBOW',
        compressed: r.compressionMul < 1,
        capped: r.overflow > 0 || r.burst > r.applied,
        applied: r.applied,
        after: r.after,
    }));

    const mentors = options.mentors ?? [];
    const mentorCards: AcademyPrayerMentorCard[] = mentors.map((m) => ({
        id: m.id ?? null,
        specialty: m.specialty,
        specialtyLabelKey: ACADEMY_PRAYER_STAT_LABEL_KEYS[m.specialty],
        bond: m.bond,
        glow: glowOf(m.bond),
        blessing: m.bond >= cfg.mentor.minBond,
        shake: m.bond >= 80,
    }));
    const mentorTotals = rows.map((r) => ({ statKey: r.stat, labelKey: ACADEMY_PRAYER_STAT_LABEL_KEYS[r.stat], value: r.mentor }));
    const mentorTotalSum = mentorTotals.reduce((s, t) => s + t.value, 0);

    const mainBurst: AcademyPrayerMainBurst = {
        statKey: mainRow.stat,
        labelKey: ACADEMY_PRAYER_STAT_LABEL_KEYS[mainRow.stat],
        before: mainRow.before,
        steps: stepsOf(mainRow),
        mulLabelKey: 'ui.academy.prayer.mainMul',
        mainMul: cfg.mainStatMul,
        burst: mainRow.burst,
        applied: mainRow.applied,
        after: mainRow.after,
        roomLeft: Math.max(0, cfg.statCap - mainRow.after),
        overflow: mainRow.overflow,
    };

    const badges: AcademyPrayerBadgeView[] = ACADEMY_PRAYER_BADGE_ORDER.map((id) => {
        const hits: AcademyPrayerAchievement[] = result.achievements.filter((a) => a.id === id);
        const unlocked = hits.length > 0;
        const crossPasses: AcademyPrayerCrossPassView[] = id === 'CROSS_PASS'
            ? hits.filter((h) => h.stat !== undefined && h.threshold !== undefined && h.titleId !== undefined).map((h) => ({
                statLabelKey: ACADEMY_PRAYER_STAT_LABEL_KEYS[h.stat as AcademyStatKey],
                threshold: h.threshold as number,
                titleKey: `ui.academy.prayer.title.${h.titleId}`,
            }))
            : [];
        return { id, labelKey: `ui.academy.prayer.achv.${id}`, unlocked, crossPasses };
    });

    // 入帳值：各維「後」與合計都以實際入帳為準（含小成就全維加成與總量夾限），夾掉的量另列
    const creditedStats = prayerCreditedStats(result, cfg);
    const allBonus = result.achievements.reduce((sum, a) => sum + (a.reward.allStatBonus ?? 0), 0);
    const settleRows = rows.map((r) => ({
        statKey: r.stat, labelKey: ACADEMY_PRAYER_STAT_LABEL_KEYS[r.stat], before: r.before,
        gain: creditedStats[r.stat] - r.before, after: creditedStats[r.stat],
        clipped: Math.max(0, Math.min(cfg.statCap, Math.floor(result.statsAfter[r.stat] + allBonus)) - creditedStats[r.stat]),
    }));
    const totalBefore = rows.reduce((s, r) => s + r.before, 0);
    const totalAfter = settleRows.reduce((s, r) => s + r.after, 0);
    const clippedTotal = settleRows.reduce((s, r) => s + r.clipped, 0);

    const midtermPenalty = Math.max(0, options.deduction ?? midtermMissRatingDeduction(options.midtermMissed));
    // 評級同樣用上面的入帳後五維（與 applyGoddessPrayerToSnapshot 共用 prayerCreditedStats）
    const scoreAfter = academyRatingScore(creditedStats, midtermPenalty);
    const gradeAfter = academyGradeOf(creditedStats, midtermPenalty);
    const nextGrade: Exclude<AcademyGrade, 'C'> | null = gradeAfter === 'S' ? null : gradeAfter === 'A' ? 'S' : gradeAfter === 'B' ? 'A' : 'B';
    const nextScoreGap = nextGrade === null ? null : Math.max(0, ACADEMY_GRADE_SCORE_MIN[nextGrade] - scoreAfter);

    const starResonance = result.achievements.find((a) => a.id === 'STAR_RESONANCE');

    return {
        year: result.year,
        titleKey: 'ui.academy.prayer.title',
        totalSec: ACADEMY_PRAYER_TOTAL_SEC,
        mainStat: result.mainStat,
        mainStatLabelKey: ACADEMY_PRAYER_STAT_LABEL_KEYS[result.mainStat],
        overrideUsed: result.overrideUsed,
        showOverrideButton: cfg.allowTokenOverride && !result.overrideUsed,
        timeline: ACADEMY_PRAYER_TIMELINE,
        ledger,
        starLabelKeys: ['ui.academy.prayer.star.1', 'ui.academy.prayer.star.2', 'ui.academy.prayer.star.3', 'ui.academy.prayer.star.4', 'ui.academy.prayer.star.5'],
        trainBars,
        wave1: stepRows,
        mentorCards,
        mentorTotals,
        mentorTotalSum,
        mainBurst,
        badges,
        talentProgressPct: options.talentProgressPct ?? null,
        settleRows,
        totalBefore,
        totalGain: totalAfter - totalBefore,
        totalAfter,
        clippedTotal,
        overflowTotal: result.overflowTotal,
        overflowPoints: result.overflowPoints,
        grade: {
            gradeBefore: academyGradeOf(Object.fromEntries(rows.map((r) => [r.stat, r.before])) as Record<AcademyStatKey, number>, midtermPenalty),
            gradeAfter,
            nextGrade,
            nextScoreGap,
            scoreAfter,
            midtermPenalty,
            midtermPenaltyNote: midtermPenaltyNoteOf(midtermPenalty),
        },
        nextYearBonusPct: starResonance?.reward.nextYearFirstRingBonusPct ?? null,
        nextYear: result.year + 1,
    };
}
