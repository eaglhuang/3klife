// @spec-source → 學府外出結果小視窗（12/22 總PM 派工；圖示加數字為主，長文收進「？」）
/**
 * AcademyOutingResultModel — 外出結果小視窗的資料（純邏輯，不依賴 cc、不改存檔）。
 *
 * 只比對「外出前後兩份快照」：前一份沒有、後一份新增的 lastOutingEvent（回合＝外出當回合）才算一次外出結果。
 * 所以同一次外出只會出一次；讀檔重進沒有前後轉換，不會重跳。完全不新增存檔欄位。
 * 內容：去處（圖示鍵與去處 id）、事件標題／短句鍵、心情與五維變化（前後快照相減）、精力變化、相遇（有才有）。
 */
import { canonicalOutingPlaceId, type AcademyOutingPlaceId } from './AcademyOutingPlaces';
import { moodStageOf } from './AcademyMood';
import { ACADEMY_STAT_KEYS, type AcademyStateSnapshot, type AcademyStatKey } from './AcademyTypes';

/** 五維顯示順序：武統智政魅 */
export const ACADEMY_OUTING_RESULT_STAT_ORDER: readonly AcademyStatKey[] = ACADEMY_STAT_KEYS;

export interface AcademyOutingResultStatRow {
    readonly stat: AcademyStatKey;
    readonly delta: number;
}

export interface AcademyOutingResultEncounter {
    readonly generalId: string;
    readonly titleKey: string;
    readonly lineKey: string;
    readonly favorDelta: number;
}

export interface AcademyOutingResultModel {
    /** 外出所在回合（去重用，同一回合只彈一次） */
    readonly turn: number;
    readonly placeId: AcademyOutingPlaceId | null;
    /** academy-icon-map 的 outing 群組鍵（茶館＝聽戲＝theater，其餘 outing，總PM 12/22 定案） */
    readonly iconKey: 'outing' | 'theater';
    readonly titleKey: string;
    readonly lineKey: string;
    readonly statRows: readonly AcademyOutingResultStatRow[];
    readonly moodDelta: number;
    /** 心情段位升降（五段：正＝升段、負＝降段、0＝同段；由前後快照的段位相減，不存檔） */
    readonly moodStageDelta: number;
    readonly energyDelta: number;
    readonly encounter: AcademyOutingResultEncounter | null;
}

/** 這一步是不是剛結算完一次外出；是才回傳結果資料，否則 null。不修改傳入的快照。 */
export function buildAcademyOutingResultModel(
    prev: Readonly<AcademyStateSnapshot>,
    next: Readonly<AcademyStateSnapshot>,
): AcademyOutingResultModel | null {
    const ev = next.lastOutingEvent;
    if (!ev || ev.turn !== prev.currentTurn) return null;
    if (prev.lastOutingEvent && prev.lastOutingEvent.turn === ev.turn && prev.lastOutingEvent.lineKey === ev.lineKey) return null;
    const placeId = canonicalOutingPlaceId(ev.placeKey ?? null);
    const statRows: AcademyOutingResultStatRow[] = [];
    for (const stat of ACADEMY_OUTING_RESULT_STAT_ORDER) {
        const delta = (next.stats[stat] ?? 0) - (prev.stats[stat] ?? 0);
        if (delta !== 0) statRows.push({ stat, delta });
    }
    const enc = next.lastOutingEncounter;
    const encounter = enc && enc.turn === ev.turn
        ? { generalId: enc.generalId, titleKey: enc.titleKey, lineKey: enc.lineKey, favorDelta: enc.favorDelta }
        : null;
    return {
        turn: ev.turn,
        placeId,
        iconKey: placeId === 'teahouse' ? 'theater' : 'outing',
        titleKey: ev.titleKey,
        lineKey: ev.lineKey,
        statRows,
        moodDelta: Math.round((next.mood ?? 0) - (prev.mood ?? 0)),
        moodStageDelta: moodStageOf(next.mood) - moodStageOf(prev.mood),
        energyDelta: Math.round((next.energy ?? 0) - (prev.energy ?? 0)),
        encounter,
    };
}

/**
 * 這次外出結果要不要跳彈窗：有相遇（特別事件）或心情段位升降才跳，其餘只用一行浮字帶過。
 * 一般外出事件（只有五維小幅變化、心情同段）不跳彈窗，避免每次外出都被打斷。
 */
export function academyOutingResultNeedsPopup(model: Readonly<AcademyOutingResultModel>): boolean {
    return model.encounter !== null || model.moodStageDelta !== 0;
}
