/**
 * LifeRoutinePilot — 武將照作息表上街（純函式，不 import cc、不加存檔欄位）
 *
 * 一天的內容只看「絕對季序＋生活日（dayOfSeq）＋武將編號」。作息 40 組與小日常是原樣資料檔；
 * 替代地點、各地點通用句、指定組合、表情動作放 life-routine-pilot.json。
 * 地點優先、文字跟著地點：作息原句只在它標的地點有開時使用，否則換到替代地點並改用該地點通用句。
 * 同時上街人數不超過呼叫端給的上限。占用中的人不動。
 */
import { dayOfSeq, lifeSeed, slotOfSeq } from './LifeClock';
import { routineBandOf } from './LifeRoutine';
import type { RoutineBand } from './LifeRoutine';
import type { ScheduleProvider } from './LifeScheduleProvider';
import { dayItinerary } from './LifeWhereabouts';
import type { LifeSnapshot } from './types';

export interface PilotRoutine { id: string; trait: string; roleCat: string; slots: Record<RoutineBand, { place: string; activity: string }>; streetGreet: string }

export interface PilotHero { trait: string; routines: string[]; ordinary: string[]; emote: string; clip: string | null }

export interface PilotConfig {
    meet: { scene: string; slots: number[] };
    heroes: Record<string, PilotHero>;
    /** 各地點通用句（鍵＝場景） */
    generic: Record<string, string>;
    /** 作息標的地點沒開或不在街上時，依序改去哪 */
    substitute: Record<string, string[]>;
    /** 大街滿了時分流的店 */
    overflow: string[];
    /** 原句講的其實是別處時，改標這裡（鍵＝作息編號.時段帶） */
    textPlace: Record<string, string>;
}

/** 依個性×職務挑作息要看的資料；trait 有值時直接用 */
export interface PilotPerson { soc: number; stub: number; roleCat: string }

export interface PilotData {
    config: PilotConfig;
    routines: { meta: { traitStats: Record<string, { soc: number; stub: number }> }; routines: PilotRoutine[] };
    days: { days: { id: string; trait: string; text: string; textKey?: string }[] };
    /** 街上各店的營業時段 */
    openSlots: Record<string, readonly number[]>;
    /** 回 null＝不套作息（孩子等） */
    personOf: (realId: string) => PilotPerson | null;
}

export interface PilotText { textKey: string; text: string }

export interface PilotStep extends PilotText { place: string }

/** 有指定動作表情的武將 */
export function pilotHeroOf(data: PilotData, realId: string): PilotHero | null {
    return Object.prototype.hasOwnProperty.call(data.config.heroes, realId) ? data.config.heroes[realId] : null;
}

function traitOf(data: PilotData, person: PilotPerson): string {
    const stats = data.routines.meta.traitStats;
    const far = (t: string): number => (stats[t].soc - person.soc) ** 2 + (stats[t].stub - person.stub) ** 2;
    return Object.keys(stats).reduce((best, t) => (far(t) < far(best) ? t : best));
}

/** 這位武將輪著過的幾種一天（至少 3 組）；同個性裡同職務的排前面 */
export function pilotRoutinesOf(data: PilotData, realId: string): PilotRoutine[] {
    const hero = pilotHeroOf(data, realId);
    const all = data.routines.routines;
    if (hero) return all.filter((r) => hero.routines.indexOf(r.id) >= 0);
    const person = data.personOf(realId);
    if (!person) return [];
    const trait = traitOf(data, person);
    const same = all.filter((r) => r.trait === trait);
    const mine = same.filter((r) => r.roleCat === person.roleCat);
    return mine.concat(same.filter((r) => r.roleCat !== person.roleCat)).slice(0, Math.max(3, mine.length));
}

const pick = <T>(list: readonly T[], id: string, season: number, day: number, salt: string): T =>
    list[(lifeSeed(id, season, 0, salt) + day) % list.length];

/**
 * 讀檔後的起始日偏移（單位：生活日）。生活日計數本身不存檔，讀檔就從該季第 1 天開始；
 * 這裡改用已存的「本季打工次數」（lifeSkills 的 __workQuota，格式 { season, counts }）錯開起始日。
 * 季別對不上（換季後惰性歸零）就是 0；同一份存檔讀幾次結果都一樣。
 */
export function pilotStartDayOffset(workQuota: { season: string; counts: Readonly<Record<string, number>> }, seasonKey: string): number {
    if (workQuota.season !== seasonKey) return 0;
    return Object.keys(workQuota.counts).reduce((sum, id) => sum + Math.max(0, Math.floor(workQuota.counts[id] || 0)), 0);
}

/** 這一天大家在大街碰面的時段 */
export function pilotMeetSlot(data: PilotData, season: number, day: number): number {
    return pick(data.config.meet.slots, 'pilot', season, day, 'meet');
}

const isOpen = (data: PilotData, place: string, slot: number): boolean => (data.openSlots[place]?.indexOf(slot) ?? -1) >= 0;

const genericStep = (data: PilotData, place: string): PilotStep => ({ place, textKey: `life.routine.place.${place}`, text: data.config.generic[place] });

function stepOf(data: PilotData, routine: PilotRoutine, slot: number): PilotStep {
    const band = routineBandOf(slot);
    const labeled = data.config.textPlace[`${routine.id}.${band}`] ?? routine.slots[band].place;
    if (isOpen(data, labeled, slot)) return { place: labeled, textKey: `life.routine.${routine.id}.${band}`, text: routine.slots[band].activity };
    const place = (data.config.substitute[labeled] ?? []).filter((p) => isOpen(data, p, slot))[0] ?? data.config.meet.scene;
    return genericStep(data, place);
}

/** 這位武將這一天、這個時段照作息在哪、做什麼（還沒算街上人數上限） */
export function pilotStep(data: PilotData, realId: string, season: number, slot: number, day = 0): PilotStep | null {
    const list = pilotRoutinesOf(data, realId);
    return list.length ? stepOf(data, pick(list, realId, season, day, 'pilot-routine'), slot) : null;
}

/** 同一句遇熟人共用一個翻譯鍵（取第一組用它的作息） */
const greetKey = (data: PilotData, routine: PilotRoutine): string =>
    `life.routine.${data.routines.routines.find((r) => r.streetGreet === routine.streetGreet)!.id}.streetGreet`;

/** 碰面時段在大街遇熟人那一句（跟著這一天的作息） */
function greetStep(data: PilotData, realId: string, season: number, day: number): PilotStep {
    const routine = pick(pilotRoutinesOf(data, realId), realId, season, day, 'pilot-routine');
    return { place: data.config.meet.scene, textKey: greetKey(data, routine), text: routine.streetGreet };
}

/** 沒大事時的一句小日常 */
export function pilotDaily(data: PilotData, realId: string, season: number, day = 0): PilotText | null {
    const person = data.personOf(realId);
    const ids = pilotHeroOf(data, realId)?.ordinary
        ?? (person ? data.days.days.filter((d) => d.trait === traitOf(data, person)).map((d) => d.id) : []);
    if (!ids.length) return null;
    const id = pick(ids, realId, season, day, 'pilot-daily');
    const found = data.days.days.find((d) => d.id === id);
    return found ? { textKey: found.textKey ?? `life.ordinary.${found.id}`, text: found.text } : null;
}

/** 這位武將會用到的活動原文（翻譯缺鍵時的備援） */
export function pilotFallbackTexts(data: PilotData, realId: string): Record<string, string> {
    const out: Record<string, string> = {};
    Object.keys(data.config.generic).forEach((p) => { out[`life.routine.place.${p}`] = data.config.generic[p]; });
    for (const routine of pilotRoutinesOf(data, realId)) {
        out[greetKey(data, routine)] = routine.streetGreet;
        for (const band of ['morning', 'noon', 'evening', 'lateNight'] as RoutineBand[]) {
            out[`life.routine.${routine.id}.${band}`] = routine.slots[band].activity;
        }
    }
    return out;
}

export interface PilotStreet {
    /** 同時上街人數上限 */
    max: number;
    /** 這位站不站得出來（有全身圖） */
    canStand: (personId: string) => boolean;
}

export function applyPilot(snap: LifeSnapshot, data: PilotData, season: number, realIdOf: (personId: string) => string, street: PilotStreet): LifeSnapshot {
    const slot = slotOfSeq(snap.slotSeq);
    const day = dayOfSeq(snap.slotSeq);
    const meet = slot === pilotMeetSlot(data, season, day);
    const scene = data.config.meet.scene;
    const choices = { ...snap.choices };
    const steps: Record<string, PilotStep> = {};
    let taken = 0;
    Object.keys(choices).forEach((id) => {
        const step = choices[id].reason === 'occupied' ? null : pilotStep(data, realIdOf(id), season, slot, day);
        if (step) steps[id] = step;
        else if (choices[id].sceneId === scene) taken++;
    });
    // 排序：碰面時段指定武將優先；其他時段本來就在街上的優先、指定武將留在自己的地方
    const rank = (id: string): number => {
        const hero = !!pilotHeroOf(data, realIdOf(id));
        if (meet) return hero ? 0 : 1;
        return steps[id].place === scene ? 0 : hero ? 2 : 1;
    };
    const order = (id: string): number => lifeSeed(id, season, snap.slotSeq, 'pilot-street');
    const group = new Set(Object.keys(steps).filter((id) => street.canStand(id))
        .sort((a, b) => rank(a) - rank(b) || order(a) - order(b))
        .slice(0, Math.max(0, street.max - taken)));
    const shops = data.config.overflow.filter((p) => isOpen(data, p, slot));
    Object.keys(steps).forEach((id) => {
        let step = steps[id];
        if (group.has(id)) step = meet ? greetStep(data, realIdOf(id), season, day) : step.place === scene ? step : genericStep(data, scene);
        else if (step.place === scene && shops.length) step = genericStep(data, shops[order(id) % shops.length]);
        choices[id] = { ...choices[id], sceneId: step.place, activityKey: step.textKey };
    });
    return { ...snap, choices };
}

/** 疊在既有排程提供者最上層；大街、找人、人生檔案走同一層 */
export function createPilotScheduleProvider(
    base: ScheduleProvider, data: PilotData, seasonOf: () => number, realIdOf: (personId: string) => string, street: () => PilotStreet,
): ScheduleProvider {
    const snapshot: ScheduleProvider['snapshot'] = (input) => applyPilot(base.snapshot(input), data, seasonOf(), realIdOf, street());
    return {
        snapshot,
        itinerary: (input) => dayItinerary({ ...input, snapshot }),
        sceneOf: (snap, personId) => base.sceneOf(snap, personId),
    };
}
