// @spec-source → 結業典禮畫面稿 72-graduation-ceremony（academy-flow-1209）；學府缺口稽核 A7；PROG-2-11605
/**
 * AcademyCeremonyScreen — 結業典禮畫面元件：五維條、評級、稱號，與祈禱、評級、師恩三段逐步說明。
 *
 * 純邏輯（不依賴 cc）：輸出 FlowView，節點 id 見 academy-ceremony-main.json，由 applyFlowView 套用。
 * 資料全部來自既有引擎的整理結果：buildAcademyCeremonyViewModel（五維、評級、稱號）與
 * buildGraduationCeremonyModel（結算逐步區塊）；本檔不算評級、不算祈禱、不改快照。
 * 因子那一段交給因子抽取畫面，這裡只演祈禱、評級、師恩。
 */
import type { AcademyCeremonyViewModel, CeremonySection, GraduationCeremonyModel } from '../../core/systems/nurture/AcademyCeremonyViewModel';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';
import { gradKey, gradTextOf } from './AcademyGradScreenText';
import { POWER_DISPLAY_CAP, battleCapText } from '../../core/systems/StatLayers';

export const CEREMONY_STAT_SLOTS = 5;
/** 段落說明的行數：祈禱五維各一行，再加夾掉提示一行 */
export const CEREMONY_LINE_SLOTS = 6;

export interface CeremonyScreenInput {
    readonly ceremony: AcademyCeremonyViewModel;
    /** 結算逐步區塊；沒有（舊存檔直接結業）時只顯示總覽 */
    readonly settle?: GraduationCeremonyModel | null;
    /** 目前第幾段（0 起算），超出範圍夾回 */
    readonly step: number;
    readonly generalName?: string;
}

export interface CeremonyScreenHandlers {
    readonly onStep: (step: number) => void;
    readonly onDone: () => void;
}

/** 典禮逐段演出的區塊：祈禱、評級、師恩（因子段另有畫面） */
export function ceremonyStepsOf(settle: GraduationCeremonyModel | null | undefined): CeremonySection[] {
    return (settle?.sections ?? []).filter((s) => s.id !== 'factors');
}

function clampStep(step: number, count: number): number {
    return Math.max(0, Math.min(Math.max(0, count - 1), Number.isInteger(step) ? step : 0));
}

function sectionLines(section: CeremonySection, lookup: AcademyFlowTextLookup): string[] {
    const t = (key: string, ...args: (string | number)[]): string => gradTextOf(lookup, key, ...args);
    switch (section.id) {
        case 'prayer': {
            if (!section.hasResult) return [t(gradKey('ceremony.prayer_none'))];
            const lines = section.rows.map((r) => t(gradKey('ceremony.prayer_row'), t(r.labelKey), r.before, r.after, r.gain));
            if (section.clippedNote) lines.push(t(section.clippedNote.key, ...section.clippedNote.args));
            return lines;
        }
        case 'rating': {
            const lines = [t(gradKey('ceremony.rating_score'), section.score)];
            if (section.penaltyNote) lines.push(t(section.penaltyNote.key, ...section.penaltyNote.args));
            if (section.deduction > 0) lines.push(t(gradKey('ceremony.rating_before'), section.scoreBeforeDeduction));
            return lines;
        }
        case 'mentor':
            return section.hasGratitude ? [] : [t(gradKey('ceremony.no_gratitude'))];
        default:
            return [];
    }
}

export function academyCeremonyScreenView(input: Readonly<CeremonyScreenInput>, lookup: AcademyFlowTextLookup): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => gradTextOf(lookup, key, ...args);
    const { ceremony } = input;
    const steps = ceremonyStepsOf(input.settle);
    const step = clampStep(input.step, steps.length);
    const section = steps[step];
    const title = t(ceremony.titleKey);
    const texts: Record<string, string> = {
        ceremonyTitle: input.generalName ? `${title}　${input.generalName}` : title,
        ceremonyGrade: ceremony.grade,
        ceremonySummary: t(ceremony.summary.key, ...ceremony.summary.args),
        ceremonyHonor: ceremony.honorTitleKey ? t(ceremony.honorTitleKey) : '',
        ceremonySectionTitle: section ? t(section.titleKey) : '',
        ceremonySectionNote: section ? t(section.noteKey, ...section.noteArgs) : '',
        ceremonyStepInfo: section ? t(gradKey('ceremony.step_info'), step + 1, steps.length) : '',
        ceremonyNextLabel: t(gradKey(step >= steps.length - 1 ? 'ceremony.finish' : 'ceremony.next')),
    };
    const actives: Record<string, boolean> = {
        ceremonyHonor: ceremony.honorTitleKey !== null,
        ceremonySection: section !== undefined,
    };
    const fills: Record<string, number> = {};
    for (let i = 0; i < CEREMONY_STAT_SLOTS; i++) {
        const row = ceremony.stats[i];
        texts[`ceremonyStatName${i}`] = row ? t(row.labelKey) : '';
        // 超過戰場上限（362）的實力值顯示真實值，旁邊標小字
        texts[`ceremonyStatValue${i}`] = row ? (row.value > POWER_DISPLAY_CAP ? `${row.value}（${battleCapText((k) => lookup(k))}）` : String(row.value)) : '';
        fills[`ceremonyStatFill${i}`] = row ? row.ratio : 0;
    }
    const lines = section ? sectionLines(section, lookup) : [];
    for (let i = 0; i < CEREMONY_LINE_SLOTS; i++) {
        texts[`ceremonyLine${i}`] = lines[i] ?? '';
        actives[`ceremonyLine${i}`] = lines[i] !== undefined;
    }
    return { texts, actives, enabled: { ceremonyNext: true }, fills };
}

/** 處理一次點選：只回呼 handlers。下一段推進到最後一段後，再點一次就結束典禮。 */
export function dispatchCeremonyTap(nodeId: string, input: Readonly<CeremonyScreenInput>, handlers: CeremonyScreenHandlers): boolean {
    if (nodeId !== 'ceremonyNext') return false;
    const count = ceremonyStepsOf(input.settle).length;
    const step = clampStep(input.step, count);
    if (step < count - 1) handlers.onStep(step + 1);
    else handlers.onDone();
    return true;
}
