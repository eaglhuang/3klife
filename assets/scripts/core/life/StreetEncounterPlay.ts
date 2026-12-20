// @spec-source → 街頭奇遇接畫面（PROG-2-12396）；抽選規則見 StreetEncounterRoller
/**
 * StreetEncounterPlay — 畫面接得起來的那一部分街頭奇遇（純邏輯）
 *
 * 目前只接「玩一局生活技能小遊戲」的小奇遇；其他任務型態（以物易物、護送、猜謎）還沒有玩法，先不抽出來，
 * 免得畫面上出現接了卻做不了的事。
 */
import type { LifeRng } from './LifeClock';
import { rollMinor, rolloverSeason } from './StreetEncounterRoller';
import type { RollContext, StreetEncounterData, StreetEncounterDef, StreetEncounterState } from './StreetEncounterRoller';

export function playableEncounterData(data: StreetEncounterData): StreetEncounterData {
    return { ...data, encounters: data.encounters.filter((e) => e.tier === 'minor' && e.task.kind === 'skillGame' && !!e.task.skill) };
}

/** 時段序號（0 晨～6 深夜）換成奇遇資料用的 day／dusk／night */
export function encounterTimeOfDay(slotIndex: number): 'day' | 'dusk' | 'night' {
    return slotIndex <= 3 ? 'day' : slotIndex === 4 ? 'dusk' : 'night';
}

/**
 * 進大街時呼叫：場上已有人就回傳他（沒做完的事不會因為離開而換一件），沒有才抽。
 * 會改 state；呼叫端負責寫回存檔。
 */
export function enterStreetEncounter(data: StreetEncounterData, state: StreetEncounterState, ctx: RollContext, rng: LifeRng): StreetEncounterDef | null {
    const playable = playableEncounterData(data);
    rolloverSeason(state, ctx.season);
    const active = playable.encounters.find((e) => state.minorActive.includes(e.id));
    return active ?? rollMinor(playable, state, ctx, rng);
}
