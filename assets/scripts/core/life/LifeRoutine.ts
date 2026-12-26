/**
 * LifeRoutine — 同一武將依年紀與個性套一套一天作息（純函式，不 import cc、不加存檔欄位）
 *
 * 資料：resources/data/life-hero-routines.json（12 套）。疊在排程提供者上：算完原作息後，能去的地方才改道；
 * 占用中的人、地點不在場景清單／這時段沒開／客滿、或原本那家店只剩他一人時，一律維持原作息。
 * 玩家指派、打工、派人去店裡等覆寫由呼叫端疊在 sceneOf 之前，仍優先。
 */
import { lifeSeed, slotOfSeq } from './LifeClock';
import { resolveProfile } from './LifeFactors';
import { dayItinerary } from './LifeWhereabouts';
import type { ScheduleProvider } from './LifeScheduleProvider';
import type { LifeData, LifeSnapshot } from './types';

export type RoutineBand = 'morning' | 'noon' | 'evening' | 'lateNight';
export type RoutineAge = '幼年' | '少年' | '壯年' | '老年';

export interface RoutineTemplate {
    id: string;
    age: string;
    personality: string;
    slots: Record<RoutineBand, { place: string; activity: string }>;
    override: { slot: string; cond: string; altPlace: string; altActivity: string };
}

export interface RoutineFile { items: RoutineTemplate[] }

/** 現有狀態查得到的事；查不到的欄位留空＝不觸發 */
export interface RoutineFacts {
    age?: number;
    archetype?: string;
    rain?: boolean;
    lowMood?: boolean;
    quarrel?: boolean;
    sworn?: boolean;
}

export function routineBandOf(slot: number): RoutineBand {
    return slot <= 2 ? 'morning' : slot <= 4 ? 'noon' : slot <= 6 ? 'evening' : 'lateNight';
}

export function routineAgeOf(age: number | undefined): RoutineAge {
    if (age === undefined || !Number.isFinite(age)) return '少年'; // 年齡不明不給成年作息（含飲酒）
    return age < 13 ? '幼年' : age < 20 ? '少年' : age < 50 ? '壯年' : '老年';
}

interface Traits { sociability: number; stubbornness: number; chronotype: string }

/** 個性座標：外向度、固執度、偏好的作息原型與時型 */
const PERSONALITY: Readonly<Record<string, { soc: number; stub: number; arch: readonly string[]; night?: boolean }>> = {
    好動: { soc: 70, stub: 45, arch: ['martial_early', 'merchant_walker'] },
    貪吃: { soc: 50, stub: 50, arch: ['night_drinker', 'merchant_walker'] },
    孤僻: { soc: 20, stub: 65, arch: ['scholar_day', 'devout', 'homebody'] },
    好勝: { soc: 50, stub: 80, arch: ['martial_early'] },
    愛面子: { soc: 65, stub: 65, arch: ['official_steady'] },
    豪爽: { soc: 70, stub: 55, arch: ['martial_early', 'night_drinker'], night: true },
    沈穩: { soc: 35, stub: 55, arch: ['scholar_day', 'official_steady', 'devout', 'homebody'] },
};

/** 同年紀裡個性最接近的一套；同分用 lifeSeed 決定，同一武將固定 */
export function pickRoutine(file: RoutineFile, generalId: string, traits: Traits, facts: RoutineFacts): RoutineTemplate | null {
    const age = routineAgeOf(facts.age);
    const seed = lifeSeed(generalId, 0, 0, 'routine');
    let best: RoutineTemplate[] = [];
    let bestScore = Infinity;
    for (const item of file.items) {
        const p = PERSONALITY[item.personality];
        if (item.age !== age || !p) continue;
        let score = Math.abs(traits.sociability - p.soc) + Math.abs(traits.stubbornness - p.stub);
        if (facts.archetype && p.arch.indexOf(facts.archetype) >= 0) score -= 25;
        if (p.night && traits.chronotype === 'night') score -= 15;
        if (score < bestScore) { best = [item]; bestScore = score; } else if (score === bestScore) best.push(item);
    }
    return best.length ? best[seed % best.length] : null;
}

export interface RoutineStep { place: string; textKey: string }

export function routineStepOf(item: RoutineTemplate, slot: number, facts: RoutineFacts): RoutineStep {
    const band = routineBandOf(slot);
    const o = item.override;
    const hit = o.slot === band && ((o.cond === '下雨' && facts.rain) || (o.cond === '心情差' && facts.lowMood)
        || (o.cond === '剛吵架' && facts.quarrel) || (o.cond === '剛結拜' && facts.sworn));
    return hit
        ? { place: o.altPlace, textKey: `life.routine.${item.id}.alt` }
        : { place: item.slots[band].place, textKey: `life.routine.${item.id}.${band}` };
}

/** 把作息範本套到一張快照上；trail 保持原引擎的紀錄（下一時段的原作息不受影響） */
export function applyRoutines(snap: LifeSnapshot, data: LifeData, file: RoutineFile, factsOf: (personId: string) => RoutineFacts): LifeSnapshot {
    const slot = slotOfSeq(snap.slotSeq);
    const choices = { ...snap.choices };
    const count: Record<string, number> = {};
    Object.keys(choices).forEach((id) => { const s = choices[id].sceneId; count[s] = (count[s] || 0) + 1; });
    Object.keys(choices).sort().forEach((id) => {
        const cur = choices[id];
        if (cur.reason === 'occupied') return;
        const facts = factsOf(id);
        const item = pickRoutine(file, id, resolveProfile(data.profiles, id), facts);
        if (!item) return;
        const step = routineStepOf(item, slot, facts);
        const scene = data.scenes.scenes.find((s) => s.id === step.place);
        if (!scene || scene.openSlots.indexOf(slot) < 0 || (slot === 7 && !scene.lateNightKind)) return;
        if (step.place !== cur.sceneId) {
            if ((count[step.place] || 0) >= scene.capacity || count[cur.sceneId] <= 1) return;
            count[cur.sceneId]--;
            count[step.place] = (count[step.place] || 0) + 1;
        }
        choices[id] = { ...cur, sceneId: step.place, activityKey: step.textKey };
    });
    return { ...snap, choices };
}

/** 在既有排程提供者上疊作息範本；大街、找人、人生檔案走同一層 */
export function createRoutineScheduleProvider(
    base: ScheduleProvider, file: RoutineFile, factsOf: (personId: string) => RoutineFacts,
): ScheduleProvider {
    const snapshot: ScheduleProvider['snapshot'] = (input) => applyRoutines(base.snapshot(input), input.data, file, factsOf);
    return {
        snapshot,
        itinerary: (input) => dayItinerary({ ...input, snapshot }),
        sceneOf: (snap, personId) => base.sceneOf(snap, personId),
    };
}
