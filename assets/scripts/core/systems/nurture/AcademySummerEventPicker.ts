/**
 * AcademySummerEventPicker — 夏訓隨機事件抽取（純邏輯，不依賴 cc）。
 *
 * - 事件池：assets/resources/data/academy-summer-events.json（每個夏訓地點 4 則）。
 * - 先依地點篩選，再依學生狀態（心情、精力）篩掉條件不符的事件；沒有 when 的事件永遠可抽。
 * - 亂數：deriveRngSeed(根種子鍵, 固定標籤, 回合, 地點) 導出獨立種子，同一存檔同一回合重播必得同一則。
 * - 本檔只回傳事件數值，不改存檔、不套用夾限；尚未接入 AcademyFlowController 或畫面。
 */
import summerEventsJson from '../../../../resources/data/academy-summer-events.json';
import { deriveRngSeed } from '../../../shared/foundation/DeterministicRng';
import { AcademyRng } from './AcademyDeterministicRng';
import type { AcademyStatKey } from './AcademyTypes';
import type { AcademySummerCampPolicy } from './AcademySummerCamp';

export interface AcademySummerEventWhen {
    /** 心情低於此值才可抽 */
    readonly moodBelow?: number;
    /** 精力低於此值才可抽 */
    readonly energyBelow?: number;
}

export interface AcademySummerEventData {
    readonly id: string;
    readonly venue: AcademySummerCampPolicy;
    readonly when?: AcademySummerEventWhen;
    readonly titleKey: string;
    readonly lineKey: string;
    readonly statDelta: Partial<Record<AcademyStatKey, number>>;
    readonly moodDelta: number;
    readonly energyDelta: number;
}

/** 學生抽事件時用到的狀態（只取數字，不依賴快照結構）。 */
export interface AcademySummerEventStudentState {
    readonly mood: number;
    readonly energy: number;
}

export interface AcademySummerEventPick {
    readonly id: string;
    readonly venue: AcademySummerCampPolicy;
    readonly titleKey: string;
    readonly lineKey: string;
    readonly statDelta: Partial<Record<AcademyStatKey, number>>;
    readonly moodDelta: number;
    readonly energyDelta: number;
}

const SUMMER_EVENTS = summerEventsJson.events as unknown as readonly AcademySummerEventData[];

/** 事件的狀態條件是否成立（沒有 when 視為成立）。 */
export function summerEventConditionMet(event: AcademySummerEventData, state: AcademySummerEventStudentState): boolean {
    const when = event.when;
    if (!when) return true;
    if (when.moodBelow !== undefined && !(state.mood < when.moodBelow)) return false;
    if (when.energyBelow !== undefined && !(state.energy < when.energyBelow)) return false;
    return true;
}

/** 某地點在目前學生狀態下可抽的事件（依 JSON 原順序）。 */
export function summerEventCandidates(
    venue: AcademySummerCampPolicy,
    state: AcademySummerEventStudentState,
): readonly AcademySummerEventData[] {
    return SUMMER_EVENTS.filter((e) => e.venue === venue && summerEventConditionMet(e, state));
}

/**
 * 依夏訓地點、學生狀態與回合確定性地抽一則夏訓事件。
 * @param rootKey 根種子鍵（學府的 inheritSeedHex，舊存檔退回 clan|child|academy 字串）
 * @param turn 夏訓回合（種子因子）
 * @param venue 夏訓地點（方針 id）
 * @param state 學生目前的心情與精力
 */
export function pickAcademySummerEvent(
    rootKey: string,
    turn: number,
    venue: AcademySummerCampPolicy,
    state: AcademySummerEventStudentState,
): AcademySummerEventPick {
    const pool = summerEventCandidates(venue, state);
    if (pool.length === 0) {
        throw new Error(`AcademySummerEventPicker: 地點 ${venue} 沒有可抽的夏訓事件`);
    }
    const rng = new AcademyRng(deriveRngSeed(rootKey, 'academy-summer-event', turn, venue));
    const event = pool[rng.nextInt(pool.length, `summer-event-${venue}`)];
    return {
        id: event.id,
        venue: event.venue,
        titleKey: event.titleKey,
        lineKey: event.lineKey,
        statDelta: event.statDelta,
        moodDelta: event.moodDelta,
        energyDelta: event.energyDelta,
    };
}
