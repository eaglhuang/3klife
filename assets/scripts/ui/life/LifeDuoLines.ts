/**
 * LifeDuoLines — 生活圈武將×武將互動事件的型別與挑選純函式（尚未接場景）。
 *
 * 不 import cc，可在 Node 單獨測試。台詞文字不在此檔（中文後備見 ui/life/cocos/LifeDuoLinesZh.ts）。
 * 條件刻度：好感 -100～100（預設 0）；精力 0～100；satiety 為 life-need 的 hunger 欄位（100 為吃飽，會遞減）。
 */

export type DuoOutcome = 'positive' | 'negative';

/** 條件（缺省欄位視為不限制；上下限皆含端點）。 */
export interface DuoWhen {
    affinityMin?: number;
    affinityMax?: number;
    energyMin?: number;
    energyMax?: number;
    /** 飽食上限：飢餓≥N 轉為 satietyMax = 100 - N。 */
    satietyMax?: number;
}

export interface DuoLine {
    id: string;
    no: number;
    aId: string | null;
    bId: string | null;
    venue: string;
    when: DuoWhen;
    lines: { a: string; b: string };
    outcome: DuoOutcome;
    disabled: boolean;
    disabledReason?: string;
}

export interface DuoPickInput {
    /** 在場武將 id。 */
    presentGeneralIds: readonly string[];
    venueId: string;
    satiety: number;
    energy: number;
    /** 兩人之間的好感（呼叫端自行查表；未有紀錄應回傳 0）。 */
    affinityOf: (aId: string, bId: string) => number;
    /** 互動 id → 最後播放的回合數。 */
    playedTurn: Readonly<Record<string, number>>;
    turn: number;
    /** 同一則播過後幾回合內不再播，預設 DUO_DEFAULT_COOLDOWN_TURNS。 */
    cooldownTurns?: number;
    /** 上一則播放的 id，避免連續重播。 */
    lastPlayedId?: string | null;
    /** 回傳 [0, 1) 的亂數來源（固定種子可重現）。 */
    rng: () => number;
}

export const DUO_DEFAULT_COOLDOWN_TURNS = 3;

/** 單則是否符合目前狀態（不含冷卻、不含隨機）。 */
export function isDuoEligible(line: DuoLine, input: DuoPickInput): boolean {
    if (line.disabled || line.aId === null || line.bId === null) return false;
    if (line.venue !== input.venueId) return false;
    const present = input.presentGeneralIds;
    if (!present.includes(line.aId) || !present.includes(line.bId)) return false;

    const w = line.when;
    if (w.affinityMin !== undefined || w.affinityMax !== undefined) {
        const aff = input.affinityOf(line.aId, line.bId);
        if (w.affinityMin !== undefined && aff < w.affinityMin) return false;
        if (w.affinityMax !== undefined && aff > w.affinityMax) return false;
    }
    if (w.energyMin !== undefined && input.energy < w.energyMin) return false;
    if (w.energyMax !== undefined && input.energy > w.energyMax) return false;
    if (w.satietyMax !== undefined && input.satiety > w.satietyMax) return false;
    return true;
}

/** 是否仍在冷卻中（含上一則剛播過的情況）。 */
export function isDuoCoolingDown(id: string, input: DuoPickInput): boolean {
    if (input.lastPlayedId === id) return true;
    const last = input.playedTurn[id];
    if (last === undefined) return false;
    const cooldown = input.cooldownTurns ?? DUO_DEFAULT_COOLDOWN_TURNS;
    return input.turn - last < cooldown;
}

/** 從符合條件且不在冷卻中的互動裡隨機挑一則；沒有則回傳 null。 */
export function pickDuoLine(lines: readonly DuoLine[], input: DuoPickInput): DuoLine | null {
    const candidates = lines.filter(
        (line) => isDuoEligible(line, input) && !isDuoCoolingDown(line.id, input),
    );
    if (candidates.length === 0) return null;
    const r = input.rng();
    const idx = Math.min(candidates.length - 1, Math.floor(r * candidates.length));
    return candidates[idx];
}
