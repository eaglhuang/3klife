// @spec-source → 學府培育心情季事件與期中達標規格書（12/21 五段心情裁定，PROG-2-12602）
/**
 * AcademyMoodEvents — 學府心情事件池（純邏輯，不依賴 cc）。
 *
 * - 資料：assets/resources/data/academy-mood-events.json（宴會 3／聽戲 3／外出 3，單一情境＋單一效果）。
 * - 抽取：pickAcademyMoodEvent(activity, seed) 以種子決定性取一則；同種子同結果。
 * - 套用：applyAcademyMoodEvent 先依 stageDelta 以段加減心情（沿用 AcademyMood.shiftMoodStages），
 *   再加 moodDelta（0~100 夾住），statDelta 逐項加到五維。
 * - 開關：ACADEMY_MOOD_STAGES.enabled 預設 false；關閉時一律回傳 null（不出現任何心情事件）。
 * - 文案 key：ui.academy.mood_event.<id>.line（zh-TW 經 i18n-requests/PROG-2-12602.json 交翻譯管理員）。
 */
import moodEventsJson from '../../../../resources/data/academy-mood-events.json';
import { ACADEMY_MOOD_STAGES, AcademyMoodActivity, shiftMoodStages } from './AcademyMood';
import type { AcademyStatKey } from './AcademyTypes';
import { canonicalOutingPlaceId } from './AcademyOutingPlaces';

/** 紀事參數：標籤鍵（顯示端換語系，缺譯退回繁中，見 AcademyChronicleText） */
export const ACADEMY_CHRONICLE_TAG_OUTING = 'ui.academy.chronicle.tag.outing';
export const ACADEMY_CHRONICLE_TAG_EXAM = 'ui.academy.chronicle.tag.exam';
export const ACADEMY_CHRONICLE_TAG_MOOD_TURN = 'ui.academy.chronicle.tag.mood_turn';

export interface AcademyMoodEvent {
    id: string;
    activity: AcademyMoodActivity;
    lineKey: string;
    /** 紀事用繁中退回字（學府紀事沿用繁中字存法）；缺則用 lineKey */
    zhTW?: string;
    stageDelta: number;
    statDelta: Partial<Record<AcademyStatKey, number>>;
    moodDelta: number;
    adaptNote?: string;
}

interface AcademyMoodEventsFile {
    schemaVersion: number;
    events: AcademyMoodEvent[];
}

export const ACADEMY_MOOD_EVENTS: readonly AcademyMoodEvent[] = (moodEventsJson as unknown as AcademyMoodEventsFile).events;

/**
 * 外出去處對應的事件池：資料 placeActivity 有列的去處走該池（茶館＝聽戲，總PM 12/22 定案），其餘走外出池。
 * 去處寫法不認得時走外出池。
 */
export function moodActivityForPlace(placeRaw: string | null | undefined): AcademyMoodActivity {
    const placeId = canonicalOutingPlaceId(placeRaw);
    const map = (moodEventsJson as unknown as { placeActivity?: Record<string, string> }).placeActivity ?? {};
    const hit = placeId !== null && Object.prototype.hasOwnProperty.call(map, placeId) ? map[placeId] : undefined;
    return hit === 'LISTEN_OPERA' || hit === 'BANQUET' || hit === 'OUTING' ? hit : 'OUTING';
}

/** 指定活動的事件池（不受開關影響，供資料測試與設計檢視用） */
export function moodEventsFor(activity: AcademyMoodActivity): AcademyMoodEvent[] {
    return ACADEMY_MOOD_EVENTS.filter((e) => e.activity === activity);
}

/**
 * 決定性抽取：種子取模選事件。旗標關閉、或該活動池為空時回傳 null。
 * seed 非有限數時視為 0。
 */
export function pickAcademyMoodEvent(activity: AcademyMoodActivity, seed: number): AcademyMoodEvent | null {
    if (!ACADEMY_MOOD_STAGES.enabled) return null;
    const pool = moodEventsFor(activity);
    if (pool.length === 0) return null;
    const s = Number.isFinite(seed) ? Math.floor(Math.abs(seed)) : 0;
    return pool[s % pool.length];
}

export interface AcademyMoodEventTarget {
    mood: number;
    stats: Record<AcademyStatKey, number>;
}

/** 套用心情事件：回傳新狀態（不改原物件）。 */
export function applyAcademyMoodEvent(target: AcademyMoodEventTarget, event: AcademyMoodEvent): AcademyMoodEventTarget {
    const staged = shiftMoodStages(target.mood, event.stageDelta);
    const mood = Math.max(0, Math.min(100, staged + event.moodDelta));
    const stats = { ...target.stats };
    for (const key of Object.keys(event.statDelta) as AcademyStatKey[]) {
        stats[key] = (stats[key] ?? 0) + (event.statDelta[key] ?? 0);
    }
    return { mood, stats };
}
