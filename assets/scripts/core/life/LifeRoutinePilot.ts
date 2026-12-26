/**
 * LifeRoutinePilot — 武將照作息表上街（純函式，不 import cc、不加存檔欄位）
 *
 * 一天的內容只看「絕對季序＋生活日（dayOfSeq）＋武將編號」。作息 40 組與小日常是原樣資料檔；
 * 替代地點、各地點通用句、指定組合、表情動作放 life-routine-pilot.json。
 * 地點優先、文字跟著地點：作息原句只在它標的地點有開時使用，否則換到替代地點並改用該地點通用句。
 * 同時上街人數不超過呼叫端給的上限，各店不超過容量。深夜作息寫回家的、或店裡坐不下的人收工回自宅（畫面不顯示）。
 * 占用中的人不動。
 */
import { dayOfSeq, lifeSeed, slotOfSeq } from './LifeClock';
import { routineBandOf } from './LifeRoutine';
import type { RoutineBand } from './LifeRoutine';
import type { ScheduleProvider } from './LifeScheduleProvider';
import { dayItinerary } from './LifeWhereabouts';
import type { LifeSnapshot } from './types';

/** 收工回家：不是街上的場景，畫面不顯示 */
export const PILOT_HOME_SCENE = 'home_general';

/** 深夜客棧只收這麼多人 */
export const PILOT_LATE_INN_CAP = 12;

/** 這時段這個場景坐得下幾人 */
export function pilotCapacityOf(sceneId: string, slot: number, capacity: number): number {
    return sceneId === 'mkt_inn' && routineBandOf(slot) === 'lateNight' ? Math.min(capacity, PILOT_LATE_INN_CAP) : capacity;
}

/**
 * 店滿就收工：指令、打工、改道、補位都算完之後才套。exempt（玩家指令、打工）先占座位、永不收工；
 * 其餘依季序＋武將編號決定誰有座位。街上與沒有容量資料的場景不管。回傳要收工的 id。
 */
export function planGoHome(input: {
    ids: readonly string[];
    venueOf: (id: string) => string;
    exempt: (id: string) => boolean;
    capacityOf: (sceneId: string) => number | undefined;
    street: string;
    season: number;
    realIdOf: (id: string) => string;
}): string[] {
    const count: Record<string, number> = {};
    const seat = (id: string): number => lifeSeed(input.realIdOf(id), input.season, 0, 'pilot-home');
    const out: string[] = [];
    input.ids.slice().sort((a, b) => Number(input.exempt(b)) - Number(input.exempt(a)) || seat(a) - seat(b) || (a < b ? -1 : 1)).forEach((id) => {
        const venue = input.venueOf(id);
        const cap = venue === input.street || venue === PILOT_HOME_SCENE ? undefined : input.capacityOf(venue);
        if (cap === undefined) return;
        if (!input.exempt(id) && (count[venue] || 0) >= cap) out.push(id);
        else count[venue] = (count[venue] || 0) + 1;
    });
    return out;
}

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
    /** 街上各店容得下幾人 */
    capacity: Record<string, number>;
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

/** 深夜收工回家這一句：作息本來就寫回家用原句，否則用自宅通用句 */
function homeStep(data: PilotData, routine: PilotRoutine, slot: number): PilotStep {
    const band = routineBandOf(slot);
    return routine.slots[band].place === PILOT_HOME_SCENE && !data.config.textPlace[`${routine.id}.${band}`]
        ? { place: PILOT_HOME_SCENE, textKey: `life.routine.${routine.id}.${band}`, text: routine.slots[band].activity }
        : genericStep(data, PILOT_HOME_SCENE);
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
    const count: Record<string, number> = {};
    Object.keys(choices).filter((id) => !steps[id]).forEach((id) => { count[choices[id].sceneId] = (count[choices[id].sceneId] || 0) + 1; });
    const hasRoom = (p: string): boolean => (count[p] || 0) < pilotCapacityOf(p, slot, data.capacity[p]);
    const lateNight = routineBandOf(slot) === 'lateNight';
    const routineOf = (id: string): PilotRoutine => pick(pilotRoutinesOf(data, realIdOf(id)), realIdOf(id), season, day, 'pilot-routine');
    // 店裡的座位：指定武將先，其餘依季序＋武將編號決定
    const seat = (id: string): number => lifeSeed(realIdOf(id), season, 0, 'pilot-home');
    const isHero = (id: string): number => (pilotHeroOf(data, realIdOf(id)) ? 0 : 1);
    Object.keys(steps).sort((a, b) => isHero(a) - isHero(b) || seat(a) - seat(b) || (a < b ? -1 : 1)).forEach((id) => {
        let step = steps[id];
        if (group.has(id)) step = meet ? greetStep(data, realIdOf(id), season, day) : step.place === scene ? step : genericStep(data, scene);
        else if (lateNight && routineOf(id).slots.lateNight.place === PILOT_HOME_SCENE) step = homeStep(data, routineOf(id), slot);
        else {
            if (step.place === scene && shops.length) step = genericStep(data, shops[order(id) % shops.length]);
            if (step.place === scene || !hasRoom(step.place)) {
                // 分流店滿了再看其他有開的店；全滿才收工回家
                let free = shops.filter(hasRoom);
                if (!free.length) free = Object.keys(data.config.generic).filter((p) => p !== scene && isOpen(data, p, slot) && hasRoom(p));
                step = free.length ? genericStep(data, free[order(id) % free.length]) : homeStep(data, routineOf(id), slot);
            }
        }
        count[step.place] = (count[step.place] || 0) + 1;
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
