// @spec-source → 結業典禮畫面稿 72-graduation-ceremony（academy-flow-1209）；成績單規則 AcademyReportCards（#3654）；評級 AcademyGraduation
/**
 * AcademyCeremonyViewModel — 結業典禮畫面的純資料模型（純邏輯，不依賴 cc）。
 *
 * 只把結業後的快照整理成畫面要顯示的數字、評級與文案 key，不改快照、不改引擎。
 * 文案一律給 i18n key（ui.academy.ceremony.*），由畫面層翻譯。
 * 成績單內容直接沿用 buildAcademyReportCard（與 #3654 成績單同一套評級、評價分、標籤）。
 */
import { ACADEMY_STAT_CAP, ACADEMY_STAT_KEYS, type AcademyStateSnapshot, type AcademyStatKey } from './AcademyTypes';
import { buildAcademyReportCard, type AcademyReportCard } from './AcademyReportCards';
import { seasonIndexOf } from './AcademyGrowthRules';
import { midtermPenaltyNoteOf, type AcademyGrade } from './AcademyGraduation';
import { readTalentAwakenState } from './AcademyTalentAwaken';
import { ACADEMY_GODDESS_PRAYER_CONFIG } from './AcademyGoddessPrayer';
import { ACADEMY_SETTLE_ORDER, type AcademyGraduationSettleResult, type AcademySettleStepId, type AcademySettleStepNote } from './AcademyGraduationSettle';

export class AcademyCeremonyError extends Error {}

/** 典禮上五維的顯示順序與文案 key（與成績單五維一致） */
export const ACADEMY_CEREMONY_STAT_LABEL_KEYS: Readonly<Record<AcademyStatKey, string>> = {
    str: 'ui.academy.ceremony.stat.str',
    lea: 'ui.academy.ceremony.stat.lea',
    int: 'ui.academy.ceremony.stat.int',
    pol: 'ui.academy.ceremony.stat.pol',
    cha: 'ui.academy.ceremony.stat.cha',
};

/** 天賦覺醒過的子嗣才有的稱號文案 key（畫面稿 57 的「稱號『才高』」） */
export const ACADEMY_CEREMONY_TALENT_TITLE_KEY = 'ui.academy.ceremony.title.talent';

export interface AcademyCeremonyStatRow {
    readonly key: AcademyStatKey;
    readonly labelKey: string;
    readonly value: number;
    /** 0～1，相對屬性上限 ACADEMY_STAT_CAP，給條狀圖用 */
    readonly ratio: number;
}

export interface AcademyCeremonyViewModel {
    readonly titleKey: 'ui.academy.ceremony.title';
    readonly grade: AcademyGrade;
    readonly ratingScore: number;
    /** 期中未達標扣掉的評級分；達標為 0 */
    readonly midtermPenalty: number;
    /** 期中未達標的說明文案（key＋參數 [扣分]）；達標為 null，畫面用來顯示「期中未達標 −N」 */
    readonly midtermPenaltyNote: { readonly key: 'ui.academy.rating.midterm_penalty'; readonly args: readonly [string] } | null;
    readonly statTotal: number;
    readonly stats: readonly AcademyCeremonyStatRow[];
    readonly tags: readonly string[];
    /** 稱號文案 key；沒有天賦覺醒為 null */
    readonly honorTitleKey: string | null;
    /** 一行簡述：評級與五維合計，參數依序為 [評級, 五維合計] */
    readonly summary: { readonly key: 'ui.academy.ceremony.summary'; readonly args: readonly [string, string] };
    /** 成績單本體，給「領取成績單」下一張使用 */
    readonly reportCard: AcademyReportCard;
}

export interface AcademyCeremonyOptions {
    /** 職能路線（Warrior／Scholar），沿用成績單標籤規則；沒有則不加路線標籤 */
    readonly careerClass?: string;
    /** 入學季序（1 起算），缺值為 1 */
    readonly startSeason?: number;
}

/**
 * 由結業快照建立典禮資料。快照未結業時拋 AcademyCeremonyError（典禮只在結業後顯示）。
 */
export function buildAcademyCeremonyViewModel(
    snapshot: Readonly<AcademyStateSnapshot>,
    options: AcademyCeremonyOptions = {},
): AcademyCeremonyViewModel {
    if (!snapshot.graduated) throw new AcademyCeremonyError('學府尚未結業，不能開結業典禮');
    const endSeason = seasonIndexOf(snapshot.currentTurn) + 1;
    const reportCard = buildAcademyReportCard({
        childId: snapshot.childId,
        academyId: snapshot.academyId,
        stats: snapshot.stats,
        careerClass: options.careerClass,
        midtermMissed: snapshot.midtermMissed,
        startSeason: options.startSeason ?? 1,
        endSeason,
    });
    const stats: AcademyCeremonyStatRow[] = ACADEMY_STAT_KEYS.map((key) => ({
        key,
        labelKey: ACADEMY_CEREMONY_STAT_LABEL_KEYS[key],
        value: reportCard.stats[key],
        ratio: Math.min(1, Math.max(0, reportCard.stats[key] / ACADEMY_STAT_CAP)),
    }));
    const talent = readTalentAwakenState(snapshot.talentAwaken);
    return {
        titleKey: 'ui.academy.ceremony.title',
        grade: reportCard.grade,
        ratingScore: reportCard.ratingScore,
        midtermPenalty: reportCard.midtermPenalty ?? 0,
        midtermPenaltyNote: midtermPenaltyNoteOf(reportCard.midtermPenalty ?? 0),
        statTotal: reportCard.statTotal,
        stats,
        tags: [...reportCard.tags],
        honorTitleKey: talent.awakened ? ACADEMY_CEREMONY_TALENT_TITLE_KEY : null,
        summary: { key: 'ui.academy.ceremony.summary', args: [reportCard.grade, String(reportCard.statTotal)] },
        reportCard,
    };
}

// ───────────────────────── 結業結算逐步演出模型（結算結果 → 畫面區塊） ─────────────────────────

/** 各區塊標題的文案 key（i18n 缺鍵清單見 PR 描述，語系檔由 i18nwave 補） */
export const ACADEMY_CEREMONY_SECTION_TITLE_KEYS: Readonly<Record<AcademySettleStepId, string>> = {
    prayer: 'ui.academy.ceremony.section.prayer',
    rating: 'ui.academy.ceremony.section.rating',
    mentor: 'ui.academy.ceremony.section.mentor',
    factors: 'ui.academy.ceremony.section.factors',
};

/** 因子顏色的文案 key */
export const ACADEMY_CEREMONY_FACTOR_COLOR_KEYS: Readonly<Record<string, string>> = {
    blue: 'ui.academy.ceremony.factor.color.blue',
    red: 'ui.academy.ceremony.factor.color.red',
    green: 'ui.academy.ceremony.factor.color.green',
};

/** 祈禱被總量上限夾掉時的說明（參數 [夾掉合計]） */
export const ACADEMY_CEREMONY_PRAYER_CLIPPED_KEY = 'ui.academy.ceremony.prayer.clipped';

interface CeremonySectionBase {
    readonly id: AcademySettleStepId;
    /** 1 起算的演出順序（取自結算 steps） */
    readonly order: number;
    readonly titleKey: string;
    /** 此步是否有實際動作（同學年重入為 false，畫面可淡化） */
    readonly applied: boolean;
    /** 結算步驟說明文案 key（ui.academy.settle.*）與參數 */
    readonly noteKey: string;
    readonly noteArgs: readonly string[];
}

export interface CeremonyPrayerRow {
    readonly key: AcademyStatKey;
    readonly labelKey: string;
    readonly before: number;
    readonly after: number;
    readonly gain: number;
    /** 被總量／單維上限夾掉的量；沒夾為 0 */
    readonly clipped: number;
}

export interface CeremonyPrayerSection extends CeremonySectionBase {
    readonly id: 'prayer';
    /** 有祈禱紀錄才顯示列；沒有為 false，rows 為空 */
    readonly hasResult: boolean;
    readonly mainStat: AcademyStatKey | null;
    readonly rows: readonly CeremonyPrayerRow[];
    readonly totalBefore: number;
    readonly totalAfter: number;
    readonly totalGain: number;
    readonly clippedTotal: number;
    /** 被夾掉才有；key＋參數 [夾掉合計] */
    readonly clippedNote: { readonly key: string; readonly args: readonly [string] } | null;
    readonly overflowPoints: number;
}

export interface CeremonyRatingSection extends CeremonySectionBase {
    readonly id: 'rating';
    readonly grade: AcademyGrade;
    /** 扣分後的評價分 */
    readonly score: number;
    /** 期中扣分；0 為沒扣 */
    readonly deduction: number;
    /** 扣分前的評價分（score + deduction） */
    readonly scoreBeforeDeduction: number;
    readonly penaltyNote: { readonly key: 'ui.academy.rating.midterm_penalty'; readonly args: readonly [string] } | null;
}

export interface CeremonyMentorSection extends CeremonySectionBase {
    readonly id: 'mentor';
    readonly level: number;
    readonly bonusPct: number;
    /** level 為 0 時畫面可顯示「尚未結下師恩」 */
    readonly hasGratitude: boolean;
    readonly source: 'computed' | 'kept' | 'none';
    readonly entries: readonly { readonly mentorId: string; readonly bond: number; readonly counted: number }[];
}

export interface CeremonyFactorRow {
    readonly color: string;
    readonly colorKey: string;
    readonly key: string;
    readonly stars: number;
}

export interface CeremonyFactorsSection extends CeremonySectionBase {
    readonly id: 'factors';
    /** 這次結業產出並寫入武將的因子 */
    readonly items: readonly CeremonyFactorRow[];
    /** 父母傳承給子嗣的因子；沒給傳承資料為空 */
    readonly inheritedGranted: readonly (CeremonyFactorRow & { readonly upgrade: boolean; readonly from: string })[];
    /** 因滿格丟棄的傳承因子數 */
    readonly inheritedDropped: number;
    /** 有沒有算過傳承（沒給 inheritance 為 false） */
    readonly hasInheritance: boolean;
}

export type CeremonySection = CeremonyPrayerSection | CeremonyRatingSection | CeremonyMentorSection | CeremonyFactorsSection;

export interface GraduationCeremonyModel {
    readonly titleKey: 'ui.academy.ceremony.title';
    /** 區塊依結算 steps 順序（預設 祈禱→評級→師恩→因子） */
    readonly sections: readonly CeremonySection[];
    readonly grade: AcademyGrade;
    /** 結算後五維合計 */
    readonly statTotal: number;
}

function factorRowOf(f: { readonly color: string; readonly key: string; readonly stars: number }): CeremonyFactorRow {
    return { color: f.color, colorKey: ACADEMY_CEREMONY_FACTOR_COLOR_KEYS[f.color] ?? `ui.academy.ceremony.factor.color.${f.color}`, key: f.key, stars: f.stars };
}

function stepOf(steps: readonly AcademySettleStepNote[], id: AcademySettleStepId): AcademySettleStepNote {
    const hit = steps.find((s) => s.id === id);
    if (!hit) throw new AcademyCeremonyError(`結算結果缺少步驟 ${id}`);
    return hit;
}

function baseOf(step: AcademySettleStepNote): Omit<CeremonySectionBase, 'id'> {
    return { order: step.order, titleKey: ACADEMY_CEREMONY_SECTION_TITLE_KEYS[step.id], applied: step.applied, noteKey: step.noteKey, noteArgs: [...step.noteArgs] };
}

/**
 * 結業結算結果 → 典禮逐步演出的區塊資料（純函式，不改輸入）。
 * 區塊依 result.steps 的 order 排序（settleAcademyGraduation 固定 祈禱→評級→師恩→因子）；
 * 結算結果缺任何一步時拋 AcademyCeremonyError。
 */
export function buildGraduationCeremonyModel(settleResult: Readonly<AcademyGraduationSettleResult>): GraduationCeremonyModel {
    const steps = settleResult.steps;
    const cap = ACADEMY_GODDESS_PRAYER_CONFIG.statCap;

    // 祈禱：入帳後五維用結算的 statsAfter；被夾掉的量＝祈禱原本要給的值（含小成就全維加成、單維上限）減入帳值
    const p = settleResult.prayer;
    const prayerRes = p.result;
    const allBonus = prayerRes ? prayerRes.achievements.reduce((sum, a) => sum + (a.reward.allStatBonus ?? 0), 0) : 0;
    const rows: CeremonyPrayerRow[] = prayerRes
        ? ACADEMY_STAT_KEYS.map((key) => {
            const before = p.statsBefore[key];
            const after = p.statsAfter[key];
            const wanted = Math.max(0, Math.min(cap, Math.floor(prayerRes.statsAfter[key] + allBonus)));
            return { key, labelKey: ACADEMY_CEREMONY_STAT_LABEL_KEYS[key], before, after, gain: after - before, clipped: Math.max(0, wanted - after) };
        })
        : [];
    const totalBefore = rows.reduce((sum, r) => sum + r.before, 0);
    const totalAfter = rows.reduce((sum, r) => sum + r.after, 0);
    const clippedTotal = rows.reduce((sum, r) => sum + r.clipped, 0);
    const prayer: CeremonyPrayerSection = {
        ...baseOf(stepOf(steps, 'prayer')),
        id: 'prayer',
        hasResult: prayerRes !== null,
        mainStat: prayerRes ? prayerRes.mainStat : null,
        rows,
        totalBefore,
        totalAfter,
        totalGain: totalAfter - totalBefore,
        clippedTotal,
        clippedNote: clippedTotal > 0 ? { key: ACADEMY_CEREMONY_PRAYER_CLIPPED_KEY, args: [String(clippedTotal)] } : null,
        overflowPoints: prayerRes ? prayerRes.overflowPoints : 0,
    };

    const r = settleResult.rating;
    const rating: CeremonyRatingSection = {
        ...baseOf(stepOf(steps, 'rating')),
        id: 'rating',
        grade: r.grade,
        score: r.score,
        deduction: r.deduction,
        scoreBeforeDeduction: r.score + r.deduction,
        penaltyNote: r.penaltyNote,
    };

    const m = settleResult.mentor;
    const mentor: CeremonyMentorSection = {
        ...baseOf(stepOf(steps, 'mentor')),
        id: 'mentor',
        level: m.state.level,
        bonusPct: m.state.bonusPct,
        hasGratitude: m.state.level > 0,
        source: m.source,
        entries: m.state.entries.map((e) => ({ mentorId: e.mentorId, bond: e.bond, counted: e.counted })),
    };

    const inh = settleResult.factors.inherited;
    const factors: CeremonyFactorsSection = {
        ...baseOf(stepOf(steps, 'factors')),
        id: 'factors',
        items: (settleResult.factors.graduation.graduationFactors ?? []).map(factorRowOf),
        inheritedGranted: inh ? inh.granted.map((g) => ({ ...factorRowOf(g), upgrade: g.upgrade, from: g.from })) : [],
        inheritedDropped: inh ? inh.dropped.length : 0,
        hasInheritance: inh !== null,
    };

    const byId: Record<AcademySettleStepId, CeremonySection> = { prayer, rating, mentor, factors };
    const sections = ACADEMY_SETTLE_ORDER.map((id) => byId[id]).sort((a, b) => a.order - b.order);
    return {
        titleKey: 'ui.academy.ceremony.title',
        sections,
        grade: r.grade,
        statTotal: ACADEMY_STAT_KEYS.reduce((sum, k) => sum + settleResult.snapshot.stats[k], 0),
    };
}
