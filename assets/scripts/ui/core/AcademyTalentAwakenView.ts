/**
 * AcademyTalentAwakenView — 天賦覺醒的條件進度與覺醒結果一行（純邏輯，不依賴 cc，不接畫面）。
 *
 * - buildTalentAwakenProgress：依目前狀態與本季訓練回合數，組出覺醒機率、算式、一生次數、天賦等級與進度條比例。
 * - buildTalentAwakenResultLine：依季末擲骰結果與覺醒效果，組出一行結果文字（沒覺醒、已用滿、覺醒成功三種）。
 *
 * 判定與效果套用由 AcademyTalentAwaken.ts／訓練引擎負責；這裡只讀數值、不寫存檔、不擲骰。
 * 文案全走 i18n，前綴 ui.academy.awakenview.*。
 */
import {
    ACADEMY_TALENT_AWAKEN_RULES,
    talentAwakenChancePct,
    talentLevelOf,
    type TalentAwakenEffect,
    type TalentAwakenRollResult,
    type TalentAwakenState,
} from '../../core/systems/nurture/AcademyTalentAwaken';
import { academyTextOf, statLabelText, type AcademyFlowTextLookup } from './AcademyFlowView';

const K = 'ui.academy.awakenview.';

export interface AcademyTalentAwakenProgressModel {
    readonly title: string;
    /** 覺醒機率一行，例如「覺醒機率 15%」；已用滿時為用滿提示 */
    readonly chanceText: string;
    /** 算式一行：基礎＋本季回合×每回合加成，上限 */
    readonly formulaText: string;
    /** 一生可覺醒次數，例如「一生可覺醒 0／1 次」 */
    readonly timesText: string;
    /** 天賦等級，例如「天賦等級 Lv1／Lv2」 */
    readonly levelText: string;
    readonly exhausted: boolean;
    /** 進度條比例 0～1（機率 ÷ 上限）；已用滿為 0 */
    readonly fill: number;
}

/** 組出天賦覺醒條件進度。trainingTurnsThisSeason 須為非負整數（由 talentAwakenChancePct 檢查）。 */
export function buildTalentAwakenProgress(
    state: TalentAwakenState,
    trainingTurnsThisSeason: number,
    lookup: AcademyFlowTextLookup,
): AcademyTalentAwakenProgressModel {
    const t = (key: string, ...args: (string | number)[]): string => academyTextOf(lookup, K + key, ...args);
    const rules = ACADEMY_TALENT_AWAKEN_RULES;
    const exhausted = state.awakenings >= rules.maxAwakenings;
    const chancePct = talentAwakenChancePct(trainingTurnsThisSeason);

    return {
        title: t('title'),
        chanceText: exhausted ? t('exhausted') : t('chance', chancePct),
        formulaText: t('formula', rules.baseChancePct, trainingTurnsThisSeason, rules.perTrainingTurnBonusPct, rules.capPct),
        timesText: t('times', state.awakenings, rules.maxAwakenings),
        levelText: t('level', talentLevelOf(state), rules.maxLevel),
        exhausted,
        fill: exhausted ? 0 : Math.min(1, chancePct / rules.capPct),
    };
}

/**
 * 季末覺醒結果一行。
 * - 覺醒成功：有效果時帶主修屬性、學識點與之後的訓練收益；收益不加成（≤ 0）時省略收益句；無效果資料只寫「天賦覺醒！」。
 * - 已用滿（一生次數到上限）：提示一生只能一次。
 * - 未覺醒：顯示本季機率。
 */
export function buildTalentAwakenResultLine(
    result: TalentAwakenRollResult,
    effect: TalentAwakenEffect | null,
    lookup: AcademyFlowTextLookup,
): string {
    const t = (key: string, ...args: (string | number)[]): string => academyTextOf(lookup, K + key, ...args);

    if (result.awakened) {
        if (!effect) return t('result.awakenedNoEffect');
        const stat = statLabelText(lookup, effect.stat);
        const gainPct = effect.trainGainPct - 100;
        return gainPct > 0
            ? t('result.awakened', stat, effect.skillPoints, gainPct)
            : t('result.awakenedNoGain', stat, effect.skillPoints);
    }
    if (result.state.awakenings >= ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings) {
        return t('exhausted');
    }
    return t('result.none', result.chancePct);
}
