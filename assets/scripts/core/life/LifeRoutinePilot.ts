/**
 * LifeRoutinePilot — 試行武將照新作息上街（純函式，不 import cc、不加存檔欄位）
 *
 * 一天的內容只看「絕對季序＋武將編號」，讀檔後相同。作息與小日常是原樣資料檔；
 * 缺的欄位（地點、誰用哪幾組、表情動作、碰面）放 life-routine-pilot.json。
 * 每季挑一個時段讓試行的人都到大街，所以每天至少碰面一次。占用中的人不動。
 */
import { lifeSeed, slotOfSeq } from './LifeClock';
import { routineBandOf } from './LifeRoutine';
import type { RoutineBand } from './LifeRoutine';
import type { ScheduleProvider } from './LifeScheduleProvider';
import { dayItinerary } from './LifeWhereabouts';
import type { LifeSnapshot } from './types';

/** 時段可以只有活動文字（現行資料），也可以帶地點（之後補） */
type PilotSlot = string | { place?: string; activity: string };

export interface PilotRoutine { id: string; morning?: PilotSlot; noon?: PilotSlot; evening?: PilotSlot; lateNight?: PilotSlot; night?: PilotSlot }

export interface PilotHero { trait: string; routines: string[]; ordinary: string[]; emote: string; clip: string | null }

export interface PilotConfig {
    meet: { scene: string; slots: number[] };
    heroes: Record<string, PilotHero>;
    places: Record<string, Partial<Record<RoutineBand, string>>>;
}

export interface PilotData {
    config: PilotConfig;
    routines: { routines: PilotRoutine[] };
    days: { days: { id: string; trait: string; text: string; textKey?: string }[] };
}

export interface PilotText { textKey: string; text: string }

export function pilotHeroOf(data: PilotData, realId: string): PilotHero | null {
    return Object.prototype.hasOwnProperty.call(data.config.heroes, realId) ? data.config.heroes[realId] : null;
}

const pick = <T>(list: readonly T[], id: string, season: number, salt: string): T => list[lifeSeed(id, season, 0, salt) % list.length];

/** 這季大家在大街碰面的時段 */
export function pilotMeetSlot(data: PilotData, season: number): number {
    return pick(data.config.meet.slots, 'pilot', season, 'meet');
}

function stepOf(data: PilotData, routine: PilotRoutine, band: RoutineBand): { place: string; textKey: string; text: string } | null {
    const raw = routine[band] ?? (band === 'lateNight' ? routine.night : undefined);
    const text = typeof raw === 'string' ? raw : raw?.activity;
    const place = (typeof raw === 'object' ? raw.place : undefined) ?? data.config.places[routine.id]?.[band];
    return text && place ? { place, text, textKey: `life.routine.pilot.${routine.id}.${band}` } : null;
}

/** 這位武將這一季、這個時段在哪、做什麼；非試行武將回 null */
export function pilotStep(data: PilotData, realId: string, season: number, slot: number): { place: string; textKey: string; text: string } | null {
    const hero = pilotHeroOf(data, realId);
    if (!hero) return null;
    const routineId = pick(hero.routines, realId, season, 'pilot-routine');
    const routine = data.routines.routines.find((r) => r.id === routineId);
    const step = routine ? stepOf(data, routine, routineBandOf(slot)) : null;
    if (!step) return null;
    return slot === pilotMeetSlot(data, season) ? { ...step, place: data.config.meet.scene } : step;
}

/** 沒大事時的一句小日常 */
export function pilotDaily(data: PilotData, realId: string, season: number): PilotText | null {
    const hero = pilotHeroOf(data, realId);
    if (!hero) return null;
    const id = pick(hero.ordinary, realId, season, 'pilot-daily');
    const day = data.days.days.find((d) => d.id === id);
    return day ? { textKey: day.textKey ?? `life.ordinary.${day.id}`, text: day.text } : null;
}

/** 這位武將會用到的活動原文（翻譯缺鍵時的備援） */
export function pilotFallbackTexts(data: PilotData, realId: string): Record<string, string> {
    const out: Record<string, string> = {};
    const bands: RoutineBand[] = ['morning', 'noon', 'evening', 'lateNight'];
    for (const id of pilotHeroOf(data, realId)?.routines ?? []) {
        const routine = data.routines.routines.find((r) => r.id === id);
        if (!routine) continue;
        for (const band of bands) {
            const step = stepOf(data, routine, band);
            if (step) out[step.textKey] = step.text;
        }
    }
    return out;
}

export function applyPilot(snap: LifeSnapshot, data: PilotData, season: number, realIdOf: (personId: string) => string): LifeSnapshot {
    const slot = slotOfSeq(snap.slotSeq);
    const choices = { ...snap.choices };
    Object.keys(choices).forEach((id) => {
        if (choices[id].reason === 'occupied') return;
        const step = pilotStep(data, realIdOf(id), season, slot);
        if (step) choices[id] = { ...choices[id], sceneId: step.place, activityKey: step.textKey };
    });
    return { ...snap, choices };
}

/** 疊在既有排程提供者最上層；大街、找人、人生檔案走同一層 */
export function createPilotScheduleProvider(
    base: ScheduleProvider, data: PilotData, seasonOf: () => number, realIdOf: (personId: string) => string,
): ScheduleProvider {
    const snapshot: ScheduleProvider['snapshot'] = (input) => applyPilot(base.snapshot(input), data, seasonOf(), realIdOf);
    return {
        snapshot,
        itinerary: (input) => dayItinerary({ ...input, snapshot }),
        sceneOf: (snap, personId) => base.sceneOf(snap, personId),
    };
}
