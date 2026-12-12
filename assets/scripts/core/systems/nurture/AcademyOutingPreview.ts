/**
 * AcademyOutingPreview — 外出前給玩家看的四個去處預覽（純邏輯，不依賴 cc）。
 *
 * 只做「預覽資料」，不改外出結算、不改相遇判定、不接畫面：
 * - 去處：市場、茶館、山丘、庭園（AcademyOutingPlaces 的唯一對照）。
 * - 心情／體力效果：取本季、該去處的出遊事件範圍（academy-outing-events.json）。
 *   本季該去處沒有事件時退回全四季事件，並標 fromAllSeasons。
 * - 相遇：機率沿用 encounterChancePct（相遇規則檔）；候選名單讀快照的 outingEncounterCandidates，
 *   沒有候選時 encounterPct 為 0。
 * - 上次去過：快照的 lastOutingEvent.placeKey 經 canonicalOutingPlaceId 對到四個去處之一。
 * - 文字：去處名用既有 ui.academy.outing.place.*；其餘標籤用 ui.academy.outing.preview.* 鍵，
 *   目前語系檔尚未有，見 missingOutingPreviewKeys（缺鍵清單交給 i18nwave）。
 * 所有函式都是純函式：不修改傳入的快照。
 */
import outingEventsJson from '../../../../resources/data/academy-outing-events.json';
import { clampMood, seasonIndexOf } from './AcademyGrowthRules';
import { encounterChancePct } from './AcademyOutingEncounter';
import { outingSeasonOf, type AcademyOutingEventData } from './AcademyOutingEventPick';
import {
    ACADEMY_OUTING_PLACE_IDS,
    type AcademyOutingPlaceId,
    canonicalOutingPlaceId,
    outingPlaceKeyOf,
} from './AcademyOutingPlaces';
import type { AcademyStateSnapshot } from './AcademyTypes';

export interface AcademyOutingPreviewRange {
    readonly min: number;
    readonly max: number;
}

export interface AcademyOutingPlacePreview {
    readonly placeId: AcademyOutingPlaceId;
    /** 去處名 key（ui.academy.outing.place.*，既有） */
    readonly nameKey: string;
    /** 心情變化範圍（事件的 moodDelta） */
    readonly moodRange: AcademyOutingPreviewRange;
    /** 體力回復範圍（事件的 energyGain） */
    readonly energyRange: AcademyOutingPreviewRange;
    /** 參與計算的事件數 */
    readonly eventCount: number;
    /** 本季該去處沒有事件，改用全四季事件計算 */
    readonly fromAllSeasons: boolean;
    /** 相遇機率（百分比）；沒有候選武將時為 0 */
    readonly encounterPct: number;
    /** 可能遇到的武將候選 id（快照原樣，去重並排序後的副本） */
    readonly encounterCandidateIds: readonly string[];
    /** 上次去過這個去處 */
    readonly visitedLast: boolean;
}

export interface AcademyOutingPreviewModel {
    /** 季名（spring／summer／autumn／winter） */
    readonly season: string;
    /** 目前上次出遊的去處；沒有或不在四去處內為 null */
    readonly lastVisitedPlaceId: AcademyOutingPlaceId | null;
    readonly places: readonly AcademyOutingPlacePreview[];
}

/** 預覽畫面會用到的、非去處名的文字鍵（語系檔目前缺，待 i18nwave 補） */
export const ACADEMY_OUTING_PREVIEW_TEXT_KEYS: readonly string[] = [
    'ui.academy.outing.preview.title',
    'ui.academy.outing.preview.mood',
    'ui.academy.outing.preview.energy',
    'ui.academy.outing.preview.encounter',
    'ui.academy.outing.preview.noEncounter',
    'ui.academy.outing.preview.visitedLast',
];

const OUTING_EVENTS = outingEventsJson.outingEvents as readonly AcademyOutingEventData[];

function rangeOf(events: readonly AcademyOutingEventData[], pick: (e: AcademyOutingEventData) => { min: number; max: number }): AcademyOutingPreviewRange {
    let min = Infinity;
    let max = -Infinity;
    for (const e of events) {
        const r = pick(e);
        if (r.min < min) min = r.min;
        if (r.max > max) max = r.max;
    }
    return { min, max };
}

function moodOf(e: AcademyOutingEventData): { min: number; max: number } {
    return { min: e.moodDelta, max: e.moodDelta };
}

/** 去處在本季的事件；本季沒有則退回全四季。 */
function eventsAtPlace(placeId: AcademyOutingPlaceId, season: string): { events: AcademyOutingEventData[]; fromAllSeasons: boolean } {
    const atPlace = (e: AcademyOutingEventData): boolean => canonicalOutingPlaceId(e.placeKey) === placeId;
    const inSeason = OUTING_EVENTS.filter((e) => e.season === season && atPlace(e));
    if (inSeason.length > 0) return { events: inSeason, fromAllSeasons: false };
    return { events: OUTING_EVENTS.filter(atPlace), fromAllSeasons: true };
}

/** 建立外出前的四去處預覽。不修改傳入的快照。 */
export function buildAcademyOutingPreview(snapshot: Readonly<AcademyStateSnapshot>): AcademyOutingPreviewModel {
    const seasonIndex = seasonIndexOf(snapshot.currentTurn);
    const season = outingSeasonOf(seasonIndex);
    const lastVisitedPlaceId = canonicalOutingPlaceId(snapshot.lastOutingEvent?.placeKey ?? null);
    const candidates = Array.from(new Set(snapshot.outingEncounterCandidates ?? [])).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    // 舊存檔缺 mood 時與引擎一致，套用初始心情（普通）
    const mood = clampMood(snapshot.mood);

    const places: AcademyOutingPlacePreview[] = ACADEMY_OUTING_PLACE_IDS.map((placeId) => {
        const { events, fromAllSeasons } = eventsAtPlace(placeId, season);
        return {
            placeId,
            nameKey: outingPlaceKeyOf(placeId),
            moodRange: rangeOf(events, moodOf),
            energyRange: rangeOf(events, (e) => e.energyGain),
            eventCount: events.length,
            fromAllSeasons,
            encounterPct: candidates.length > 0 ? encounterChancePct(placeId, seasonIndex, mood) : 0,
            encounterCandidateIds: candidates,
            visitedLast: lastVisitedPlaceId === placeId,
        };
    });

    return { season, lastVisitedPlaceId, places };
}

/**
 * 回傳語系檔（鍵 → 文字）裡缺少的預覽鍵，給 i18nwave 補。
 * 去處名鍵（ui.academy.outing.place.*）與文字鍵都會檢查。
 */
export function missingOutingPreviewKeys(dict: Readonly<Record<string, string | undefined>>): string[] {
    const needed = [...ACADEMY_OUTING_PLACE_IDS.map((id) => outingPlaceKeyOf(id)), ...ACADEMY_OUTING_PREVIEW_TEXT_KEYS];
    return needed.filter((k) => typeof dict[k] !== 'string' || dict[k]!.length === 0);
}
