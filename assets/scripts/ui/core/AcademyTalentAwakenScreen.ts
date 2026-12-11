// @spec-source → 天賦覺醒畫面稿 75-talent-awakening；天賦覺醒規則 AcademyTalentAwaken；學府缺口稽核 A7；PROG-2-11605
/**
 * AcademyTalentAwakenScreen — 天賦覺醒結果畫面元件：覺醒效果（主修、學識點、訓練收益）、等級與次數、稱號。
 *
 * 純邏輯（不依賴 cc）：輸出 FlowView，節點 id 見 academy-talentawaken-main.json。
 * 等級、次數、結果句沿用 AcademyTalentAwakenView 的 buildTalentAwakenProgress／buildTalentAwakenResultLine，
 * 效果數字取自覺醒當下存進快照的 TalentAwakenEffect；本檔不擲骰、不判定。
 */
import type { TalentAwakenEffect, TalentAwakenState } from '../../core/systems/nurture/AcademyTalentAwaken';
import { ACADEMY_CEREMONY_TALENT_TITLE_KEY } from '../../core/systems/nurture/AcademyCeremonyViewModel';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';
import { gradKey, gradTextOf } from './AcademyGradScreenText';
import { buildTalentAwakenProgress, buildTalentAwakenResultLine } from './AcademyTalentAwakenView';

export interface TalentAwakenScreenInput {
    readonly state: TalentAwakenState;
    /** 覺醒當下的效果；沒覺醒或舊存檔沒有時為 null */
    readonly effect: TalentAwakenEffect | null;
    readonly generalName?: string;
    /** 本季訓練回合數，只影響進度算式（結果畫面通常不用） */
    readonly trainingTurns?: number;
}

export interface TalentAwakenScreenHandlers {
    readonly onDone: () => void;
}

export function academyTalentAwakenScreenView(input: Readonly<TalentAwakenScreenInput>, lookup: AcademyFlowTextLookup): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => gradTextOf(lookup, key, ...args);
    const { state, effect } = input;
    const progress = buildTalentAwakenProgress(state, input.trainingTurns ?? 0, lookup);
    const awakened = state.awakened;
    const showGain = awakened && effect !== null && effect.trainGainPct > 100;
    const resultLine = awakened
        ? buildTalentAwakenResultLine({ awakened: true, chancePct: 0, state }, effect, lookup)
        : t(gradKey('talent.none'));
    const texts: Record<string, string> = {
        awakenTitle: progress.title,
        awakenName: input.generalName ? t(gradKey('talent.name'), input.generalName) : progress.title,
        awakenResult: resultLine,
        awakenLevel: progress.levelText,
        awakenTimes: progress.timesText,
        awakenStat: awakened && effect ? t(gradKey('talent.stat'), t(`ui.stat.${effect.stat}`), effect.statDelta) : '',
        awakenSkill: awakened && effect ? t(gradKey('talent.skill'), effect.skillPoints) : '',
        awakenTrain: showGain && effect ? t(gradKey('talent.train'), effect.trainGainPct - 100) : '',
        awakenHonor: awakened ? t(ACADEMY_CEREMONY_TALENT_TITLE_KEY) : '',
        awakenNextLabel: t(gradKey('talent.next')),
    };
    const actives: Record<string, boolean> = {
        awakenStat: awakened && effect !== null,
        awakenSkill: awakened && effect !== null,
        awakenTrain: showGain,
        awakenHonor: awakened,
    };
    return { texts, actives, enabled: { awakenNext: true }, fills: { awakenLevelFill: awakened ? progress.fill : 0 } };
}

export function dispatchTalentAwakenTap(nodeId: string, _input: Readonly<TalentAwakenScreenInput>, handlers: TalentAwakenScreenHandlers): boolean {
    if (nodeId !== 'awakenNext') return false;
    handlers.onDone();
    return true;
}
