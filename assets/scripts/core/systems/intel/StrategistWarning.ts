// @spec-source → 戰場規格初稿 1226 第五節 ③⑤
/**
 * StrategistWarning — 開場前給玩家看的提醒（只出訊息代號，文字由介面查翻譯鍵）。
 *
 * 這裡的輸入型別故意拿不到對方軍師的資料，想洩漏也洩漏不了。
 */
import { loadIntelWarTuning, type IntelWarTuning, type SchemeId } from './IntelWarConfig';
import { createIntelWarRoll } from './IntelWarRng';
import { effectiveIntellect, requireStat, schemeSuccessRate, schemeThreshold, type SideMinds, type WorldIntellect } from './IntelWarRates';
import { assertField, assertUsage, otherSide, planScheme, type BattlefieldView, type SideId } from './SchemePicker';
import type { SchemeUsage } from './IntelWar';

/** unclear 虛實不明／maybeScheme 恐有計策／likelyScheme 可能用某計／noSign 沒看出對方有計可用 */
export type WarningCode = 'intelwar.warn.unclear' | 'intelwar.warn.maybeScheme' | 'intelwar.warn.likelyScheme' | 'intelwar.warn.noSign';
export type ConfidenceCode = 'intelwar.confidence.sure' | 'intelwar.confidence.unsure';

export interface StrategistWarning {
    readonly code: WarningCode;
    /** 只有 likelyScheme 才有 */
    readonly scheme?: SchemeId;
}

export interface WarningInput {
    readonly seed: number;
    readonly viewer: SideId;
    /** 看的人自己的情報值 */
    readonly viewerIntel: number;
    readonly field: BattlefieldView;
    /** 對手的情報值：只用來決定對手有哪些計可挑 */
    readonly opponentIntel: number;
    readonly opponentUsage?: SchemeUsage;
}

/**
 * 依情報高低給提醒。講的是「對方打算用的計」，不保證用得成；
 * 對方若不是自動挑計（例如真人對手），實際用的計可能不同，所以文字一律寫「可能」。
 */
export function strategistWarning(input: WarningInput, tuning: IntelWarTuning = loadIntelWarTuning()): StrategistWarning {
    // 先檢查全部輸入再看情報高低，壞資料的反應才不會因情報不同而不同
    assertField(input.field);
    const rollOf = createIntelWarRoll(input.seed);
    const intel = requireStat('情報', input.viewerIntel);
    const opponentIntel = requireStat('情報', input.opponentIntel);
    const usage = input.opponentUsage ?? { used: 0, spent: [] };
    assertUsage(usage.used, usage.spent);
    if (intel < tuning.warning.vagueIntel) return { code: 'intelwar.warn.unclear' };
    const scheme = planScheme(
        otherSide(input.viewer), input.field, opponentIntel, usage.used, usage.spent, tuning, rollOf,
    );
    if (!scheme) return { code: 'intelwar.warn.noSign' };
    if (intel < tuning.warning.exactIntel) return { code: 'intelwar.warn.maybeScheme' };
    return { code: 'intelwar.warn.likelyScheme', scheme };
}

/**
 * 「這計有把握／沒把握」。對手只看得到主將，所以只拿對方主將的智力估；
 * 對方若藏著更聰明的軍師，這裡會估得太樂觀，這正是要留給玩家的驚喜。
 */
export function schemeConfidence(
    scheme: SchemeId, own: SideMinds, opponentCommanderInt: number, world: WorldIntellect, tuning: IntelWarTuning = loadIntelWarTuning(),
): ConfidenceCode {
    const threshold = schemeThreshold(opponentCommanderInt, world, tuning, tuning.schemes[scheme].thresholdOffset);
    const rate = schemeSuccessRate(effectiveIntellect(own), threshold, tuning);
    return rate >= tuning.warning.confidentRate ? 'intelwar.confidence.sure' : 'intelwar.confidence.unsure';
}
