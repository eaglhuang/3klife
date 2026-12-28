// @spec-source → docs/ui-ux/spec-1227b.md 第四節
/** SeasonReportReading — 季度戰報整理成閱讀頁資料（純 TS）。空區段不出；精力提示保留。 */
import type { QuarterlyBattleReportRow } from '../../core/systems/RetireReviewCopy';
import { buildSeasonReportPanelRows, buildSeasonReportPanelTexts, SEASON_REPORT_PANEL_ROWS, type SeasonReportTextLookup } from '../../core/systems/SeasonReportPanel';
import { SEASON_QUIET_LINE, type SeasonReportSection } from '../../core/systems/SeasonReportSections';
import type { ReadingData, ReadingRow } from './ReadingPageModel';

export interface SeasonReportReadingInput {
    readonly seasonLabel: string;
    readonly reports: readonly QuarterlyBattleReportRow[];
    readonly hallMissionLines?: readonly string[];
    readonly rankPreviewLine?: string;
    readonly sections?: readonly SeasonReportSection[];
    readonly bondRowLimit?: number;
    /** 季報「各城上繳」那一行的原文（點了開各城收益總表）；沒有就不可點 */
    readonly cityTributeLine?: string;
}

/** 點各城上繳那一行送出的 action（SeasonReportComposite 認這個字串） */
export const CITY_TRIBUTE_ACTION = 'cityTribute';

export interface SeasonReportReadingWords { readonly back: string; readonly hall: string; readonly bond: string }

/** idOf：姓名 → 武將 id（拿得到才放頭像） */
export function seasonReportReading(
    input: SeasonReportReadingInput, words: SeasonReportReadingWords, idOf: (name: string) => string | undefined, lookup?: SeasonReportTextLookup,
): ReadingData {
    const rows: ReadingRow[] = [];
    const heading = (id: string, text: string): void => { rows.push({ id, kind: 'heading', text }); };
    for (const section of input.sections ?? []) {
        if (!section.lines.length) continue;
        heading(section.id, section.title);
        section.lines.forEach((line, i) => {
            const at = line.indexOf('：');
            const name = section.id === 'voices' && at > 0 && at <= 8 ? line.slice(0, at) : '';
            rows.push(name
                ? { id: `${section.id}${i}`, head: idOf(name), name, text: line.slice(at + 1) }
                : { id: `${section.id}${i}`, text: line, ...(input.cityTributeLine !== undefined && line === input.cityTributeLine ? { action: CITY_TRIBUTE_ACTION } : {}) });
        });
    }
    const hall = input.hallMissionLines ?? [];
    if (hall.length) {
        heading('hall', words.hall);
        hall.forEach((text, i) => rows.push({ id: `hall${i}`, text }));
    }
    const limit = Math.min(input.bondRowLimit ?? SEASON_REPORT_PANEL_ROWS, SEASON_REPORT_PANEL_ROWS);
    const bond = buildSeasonReportPanelRows(input.reports, limit, lookup);
    if (bond.length) {
        heading('bond', words.bond);
        const names = input.reports.filter((r) => r.bondRecommended).map((r) => r.generalName);
        bond.forEach((row, i) => rows.push({ id: `bond${i}`, head: idOf(names[i]), name: `${names[i]}　${row.vitalityPct}%`, text: row.lineText }));
        const hint = buildSeasonReportPanelTexts(input.seasonLabel, input.reports, [], '', [], lookup, limit)['DialogCard/FooterBar/HintLabel'];
        if (hint) rows.push({ id: 'bondHint', kind: 'note', text: hint });
    }
    if (!rows.length) rows.push({ id: 'quiet', text: SEASON_QUIET_LINE });
    if (input.rankPreviewLine) rows.push({ id: 'rank', kind: 'note', text: input.rankPreviewLine });
    return {
        sub: input.seasonLabel,
        columns: [{ id: 'report', label: '', rows }],
        back: { node: 'BtnClose', id: 'seasonReport.close', action: 'close', label: words.back },
        buttons: [],
    };
}
