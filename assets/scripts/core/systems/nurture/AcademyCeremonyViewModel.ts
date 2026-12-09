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
