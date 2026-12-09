/**
 * AcademyOutingEventPick — 學府出遊事件抽取（純邏輯，不依賴 cc）。
 *
 * - 事件池：assets/resources/data/academy-outing-events.json（四季各 6 則）。
 * - 季節依出遊當下的季序（seasonIndexOf）對應四季，只從該季的事件裡抽。
 * - 亂數：deriveRngSeed(根種子鍵, 固定標籤, 回合) 導出獨立種子，不動引擎的種子鏈，
 *   同一存檔同一回合重播必得同一則事件（防 SL 可重播）。
 * - 事件本身帶 moodDelta 與 energyGain 範圍；夾限（精力／心情上下限）由引擎負責。
 */
import outingEventsJson from '../../../../resources/data/academy-outing-events.json';
import { deriveRngSeed } from '../../../shared/foundation/DeterministicRng';
import { AcademyRng } from './AcademyDeterministicRng';
import { canonicalOutingPlaceId, isOutingPlaceKey } from './AcademyOutingPlaces';

export interface AcademyOutingEventData {
    readonly id: string;
    readonly season: string;
    readonly placeKey: string;
    readonly titleKey: string;
    readonly lineKey: string;
    readonly moodDelta: number;
    readonly energyGain: { readonly min: number; readonly max: number };
}

export interface AcademyOutingEventPick {
    readonly id: string;
    readonly placeKey: string;
    readonly titleKey: string;
    readonly lineKey: string;
    readonly moodDelta: number;
    /** 依事件範圍抽出的精力回復量（尚未夾限） */
    readonly energyGain: number;
}

const SEASONS: readonly string[] = outingEventsJson.seasons;
const OUTING_EVENTS = outingEventsJson.outingEvents as readonly AcademyOutingEventData[];

/** 季序（0 起算，與 seasonIndexOf 一致）對應的季節名；循環使用四季 */
export function outingSeasonOf(seasonIndex: number): string {
    const n = SEASONS.length;
    return SEASONS[((Math.floor(seasonIndex) % n) + n) % n];
}

/**
 * 依季節與回合確定性地抽一則出遊事件。
 * @param rootKey 根種子鍵（學府的 inheritSeedHex，舊存檔退回 clan|child|academy 字串）
 * @param turn 出遊發生的回合（種子因子）
 * @param seasonIndex 季序（0 起算）
 * @param placeId 選填：玩家選的去處（市場／茶館／山丘／庭園，tutor 對庭園）；有值且認得就只在該去處的事件裡抽，
 *                沒給、不認得、或該季該去處沒有事件時，維持原本四去處通抽（相容舊存檔與快轉）
 */
export function pickAcademyOutingEvent(rootKey: string, turn: number, seasonIndex: number, placeId?: string): AcademyOutingEventPick {
    const season = outingSeasonOf(seasonIndex);
    // 只留四個外出去處（市場／茶館／山丘／庭園）的事件，河畔、寺廟等不在去處內的事件不抽
    let pool = OUTING_EVENTS.filter((e) => e.season === season && isOutingPlaceKey(e.placeKey));
    const chosen = canonicalOutingPlaceId(placeId);
    if (chosen !== null) {
        const atPlace = pool.filter((e) => canonicalOutingPlaceId(e.placeKey) === chosen);
        if (atPlace.length > 0) pool = atPlace;
    }
    if (pool.length === 0) {
        throw new Error(`AcademyOutingEventPick: 季節 ${season} 沒有出遊事件`);
    }
    const rng = new AcademyRng(deriveRngSeed(rootKey, 'academy-outing-event', turn));
    const event = pool[rng.nextInt(pool.length, `outing-event-${season}`)];
    const span = event.energyGain.max - event.energyGain.min + 1;
    const energyGain = event.energyGain.min + rng.nextInt(span, 'outing-event-energy');
    return {
        id: event.id,
        placeKey: event.placeKey,
        titleKey: event.titleKey,
        lineKey: event.lineKey,
        moodDelta: event.moodDelta,
        energyGain,
    };
}
