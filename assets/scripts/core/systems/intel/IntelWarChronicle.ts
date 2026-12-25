// @spec-source → 戰場規格初稿 1226 第五節 ⑤⑥
/**
 * IntelWarChronicle — 把結果整理成戰後原因與傳記用的紀錄（純邏輯，不寫存檔）。
 *
 * 傳記要記「誰的功勞」：自己這邊記真正出主意的人；對方一律只記主將，
 * 否則功勞一掛到軍師名下，就等於告訴玩家對方有軍師。
 */
import type { SchemeId, SchemeOutcome } from './IntelWarConfig';
import type { SchemeResult } from './IntelWar';
import { otherSide, type SideId } from './SchemePicker';
import { effectiveIntellect, type SideMinds } from './IntelWarRates';

export interface ChronicleSide extends SideMinds {
    readonly commanderId: string;
    readonly strategistId?: string | null;
}

export interface ChronicleContext {
    readonly battleId: string;
    /** 遊戲內累計季數 */
    readonly season: number;
    /** 紀錄是寫給哪一方看的 */
    readonly viewer: SideId;
    /** 看的人自己這邊的完整資料 */
    readonly own: ChronicleSide;
    /** 對方只收主將，型別上就拿不到軍師 */
    readonly opponentCommanderId: string;
}

/** 從看的人角度：我方用計的五種結局，與對方用計的五種結局 */
export type ChronicleReason = `intelwar.result.${'own' | 'opponent'}.${SchemeOutcome}`;

export interface IntelWarRecord {
    readonly type: 'intel-war';
    readonly version: 1;
    /** 同一場、同一個觀看方重演會得到同一個編號，可用來擋重複寫入 */
    readonly id: string;
    readonly battleId: string;
    readonly season: number;
    readonly scheme: SchemeId;
    readonly outcome: SchemeOutcome;
    /** 給戰報「勝敗原因」用的代號 */
    readonly reason: ChronicleReason;
    /** 用計的人 */
    readonly schemerId: string;
    /** 被算計的人（識破與將計就計也算在這個人頭上） */
    readonly targetId: string;
    /** 這件事對看的人是好是壞 */
    readonly favorable: boolean;
}

/** 自己這邊真正出主意的人：軍師比主將聰明才算軍師的，一樣聰明算主將的 */
export function mastermindOf(side: ChronicleSide): string {
    const hasStrategist = !!side.strategistId && side.strategistInt !== undefined && side.strategistInt !== null;
    return hasStrategist && effectiveIntellect(side) > side.commanderInt ? side.strategistId as string : side.commanderId;
}

/** 這一計的結果對用計的人是好事嗎：對方有吃到效果才算 */
function goodForSchemer(outcome: SchemeOutcome): boolean {
    return outcome === 'landed' || outcome === 'turnFailed';
}

/** startIndex：同一場戰鬥先前已經寫過幾筆，讓編號不重複 */
export function intelWarRecords(results: readonly SchemeResult[], context: ChronicleContext, startIndex = 0): IntelWarRecord[] {
    const heroOf = (side: SideId): string => (side === context.viewer ? mastermindOf(context.own) : context.opponentCommanderId);
    return results.map((r, i) => {
        const mine = r.by === context.viewer;
        return {
            type: 'intel-war',
            version: 1,
            id: `${context.battleId}#intel-war#${context.viewer}#${startIndex + i}`,
            battleId: context.battleId,
            season: context.season,
            scheme: r.scheme,
            outcome: r.outcome,
            reason: `intelwar.result.${mine ? 'own' : 'opponent'}.${r.outcome}` as ChronicleReason,
            schemerId: heroOf(r.by),
            targetId: heroOf(otherSide(r.by)),
            favorable: goodForSchemer(r.outcome) === mine,
        };
    });
}
