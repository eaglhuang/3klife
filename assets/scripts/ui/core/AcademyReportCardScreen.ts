// @spec-source → 學府成績單 AcademyReportCards（#3654）；結業典禮畫面稿 72；學府缺口稽核 A7；PROG-2-11605
/**
 * AcademyReportCardScreen — 結業成績單畫面元件：評級、評價分、五維條、標籤、期中扣分。
 *
 * 純邏輯（不依賴 cc）：輸出 FlowView，節點 id 見 academy-reportcard-main.json。
 * 成績單內容直接取 AcademyReportCard（buildAcademyCeremonyViewModel().reportCard），本檔不算評級；
 * 「收下成績單」只回呼 onKeep，是否存入成績單簿（commitAcademyReportCard）由呼叫端決定。
 */
import type { AcademyReportCard } from '../../core/systems/nurture/AcademyReportCards';
import { ACADEMY_CEREMONY_STAT_LABEL_KEYS } from '../../core/systems/nurture/AcademyCeremonyViewModel';
import { midtermPenaltyNoteOf } from '../../core/systems/nurture/AcademyGraduation';
import { ACADEMY_STAT_CAP, ACADEMY_STAT_KEYS } from '../../core/systems/nurture/AcademyTypes';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';
import { gradKey, gradTextOf } from './AcademyGradScreenText';

/** 版面上的標籤格數；超過的標籤不顯示 */
export const REPORT_CARD_TAG_SLOTS = 3;

export interface ReportCardScreenInput {
    readonly card: AcademyReportCard;
    readonly generalName?: string;
    /** 已收下（鎖住收下鈕） */
    readonly kept?: boolean;
}

export interface ReportCardScreenHandlers {
    readonly onKeep: (card: AcademyReportCard) => void;
    readonly onNext: () => void;
}

export function academyReportCardScreenView(input: Readonly<ReportCardScreenInput>, lookup: AcademyFlowTextLookup): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => gradTextOf(lookup, key, ...args);
    const { card } = input;
    const penalty = midtermPenaltyNoteOf(card.midtermPenalty ?? 0);
    const texts: Record<string, string> = {
        reportTitle: t(gradKey('report.title')),
        reportName: input.generalName ? t(gradKey('report.name'), input.generalName) : t(gradKey('report.title')),
        reportGrade: t(gradKey('report.grade'), card.grade),
        reportScore: t(gradKey('report.score'), card.ratingScore),
        reportTotal: t(gradKey('report.total'), card.statTotal),
        reportSeasons: t(gradKey('report.seasons'), card.startSeason, card.endSeason),
        reportPenalty: penalty ? t(penalty.key, ...penalty.args) : '',
        reportKeepLabel: t(gradKey(input.kept ? 'report.kept' : 'report.keep')),
        reportNextLabel: t(gradKey('report.next')),
    };
    const actives: Record<string, boolean> = { reportPenalty: penalty !== null };
    const fills: Record<string, number> = {};
    ACADEMY_STAT_KEYS.forEach((key, i) => {
        const value = card.stats[key];
        texts[`reportStatName${i}`] = t(ACADEMY_CEREMONY_STAT_LABEL_KEYS[key]);
        texts[`reportStatValue${i}`] = String(value);
        fills[`reportStatFill${i}`] = Math.min(1, Math.max(0, value / ACADEMY_STAT_CAP));
    });
    for (let i = 0; i < REPORT_CARD_TAG_SLOTS; i++) {
        texts[`reportTag${i}`] = card.tags[i] ?? '';
        actives[`reportTag${i}`] = card.tags[i] !== undefined;
    }
    return { texts, actives, enabled: { reportKeep: input.kept !== true, reportNext: true }, fills };
}

export function dispatchReportCardTap(nodeId: string, input: Readonly<ReportCardScreenInput>, handlers: ReportCardScreenHandlers): boolean {
    if (nodeId === 'reportKeep') {
        if (input.kept === true) return false;
        handlers.onKeep(input.card);
        return true;
    }
    if (nodeId === 'reportNext') {
        handlers.onNext();
        return true;
    }
    return false;
}
