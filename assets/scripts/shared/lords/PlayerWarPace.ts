/**
 * PlayerWarPace — 諸侯打玩家的節奏規則（純函式，不碰畫面、不改存檔）。
 * 使用者定（12/27）：第一年不來；交情 ≤−20 一年最多 2 次；−19～0 一年最多 1 次；
 * 大於 0 或已結盟不來；不連兩季。
 * 次數與上次來攻的季，從既有戰事紀錄（worldWars）推算，不另存欄位。
 * 「一年」= 每 4 季（season 0～3 是第一年，與 buildLordSituation 的 year 同算法）。
 */
import { PLAYER_LORD_ID } from './WorldState';
import { WORLD_LIMITS, type WorldWar } from './WorldTruth';

const SEASONS_PER_YEAR = 4;

export const seasonYearOf = (season: number): number => Math.floor(season / SEASONS_PER_YEAR);

/**
 * 開局交情就 ≤ −20 的諸侯（與 core/systems/RivalNations.ts 的 NATION_DEFS 同步；tests 會核對）。
 * 其餘諸侯開局交情都 > −20，「得罪」只看 ≤ −20 即可，查不到時當 0。
 */
export const OPENING_HOSTILE_RELATION: Readonly<Record<string, number>> = { wei: -30, lvbu: -30, dongzhuo: -30 };

/** 一年最多幾次來攻玩家；0 表示不來 */
export function playerWarCap(relation: number, allied: boolean): number {
    if (allied || relation > 0) return 0;
    return relation <= -20 ? 2 : 1;
}

export interface PlayerWarHistory {
    /** 最近一次對玩家宣戰的季（沒有就 undefined） */
    readonly lastStart: number | undefined;
    /** 這一年（含本季）已對玩家宣戰的次數 */
    readonly thisYear: number;
}

/** 從戰事紀錄推算某家上次打玩家是幾季、今年打了幾次 */
export function playerWarHistory(wars: readonly WorldWar[], lordId: string, season: number): PlayerWarHistory {
    let lastStart: number | undefined;
    let thisYear = 0;
    for (const w of wars) {
        if (w.attackerId !== lordId || w.defenderId !== PLAYER_LORD_ID) continue;
        if (lastStart === undefined || w.startSeason > lastStart) lastStart = w.startSeason;
        if (seasonYearOf(w.startSeason) === seasonYearOf(season)) thisYear += 1;
    }
    return { lastStart, thisYear };
}

export interface PlayerWarInput {
    readonly lordId: string;
    readonly season: number;
    /** 這家對玩家的交情（rivals 的 relation） */
    readonly relation: number;
    readonly allied: boolean;
    readonly wars: readonly WorldWar[];
}

/**
 * 新手緩衝（12/28）：第 2 年春、夏（season 4、5）諸侯不主動打玩家；最早第 2 年秋（season 6）。
 * 例外（照原規則）：玩家自己先得罪（交情 ≤ −20），或玩家先打過這家（紀錄裡有玩家打它的仗）。
 */
export function playerWarQuiet(input: PlayerWarInput): boolean {
    const year = seasonYearOf(input.season);
    if (year !== 1 || input.season % SEASONS_PER_YEAR >= 2) return false;
    // 得罪 = 交情 ≤ −20 且比開局更差（開局就 −30 的魏、呂布、董卓不算）
    const playerOffended = input.relation <= -20 && input.relation < (OPENING_HOSTILE_RELATION[input.lordId] ?? 0);
    const playerStruckFirst = input.wars.some((w) => w.attackerId === PLAYER_LORD_ID && w.defenderId === input.lordId);
    return !playerOffended && !playerStruckFirst;
}

/** 這一季這家能不能宣戰打玩家（只管節奏與交情，兵糧、休養等其他條件另外看） */
export function playerWarOpen(input: PlayerWarInput): boolean {
    if (seasonYearOf(input.season) === 0) return false;
    if (playerWarQuiet(input)) return false;
    const { lastStart, thisYear } = playerWarHistory(input.wars, input.lordId, input.season);
    // 不連兩季：上次宣戰在上一季（或同一季已宣過）都不行
    if (lastStart !== undefined && lastStart >= input.season - 1) return false;
    return thisYear < playerWarCap(input.relation, input.allied);
}

/**
 * 戰事紀錄滿額時的裁法（存檔與季末共用）：進行中的一律留；今年與去年有牽涉玩家的已結束紀錄必留；
 * 其餘已結束的由新到舊取，取到上限為止。沒指定季時，以紀錄裡最晚的季當「現在」（只會多留，不會少留）。
 */
export function trimWarRecords(wars: readonly WorldWar[], limit: number = WORLD_LIMITS.wars, season?: number): WorldWar[] {
    if (wars.length <= limit) return [...wars];
    const now = season ?? wars.reduce((n, w) => Math.max(n, w.startSeason, w.endSeason ?? 0), 0);
    const nowYear = seasonYearOf(now);
    const active = wars.filter((w) => w.outcome === undefined).slice(0, limit);
    const ended = wars.filter((w) => w.outcome !== undefined).sort((a, b) => (b.endSeason ?? 0) - (a.endSeason ?? 0));
    const involvesPlayer = (w: WorldWar): boolean => w.attackerId === PLAYER_LORD_ID || w.defenderId === PLAYER_LORD_ID;
    const mustKeep = (w: WorldWar): boolean => involvesPlayer(w) && seasonYearOf(w.startSeason) >= nowYear - 1;
    const room = limit - active.length;
    const kept = [...ended.filter(mustKeep), ...ended.filter((w) => !mustKeep(w))].slice(0, Math.max(0, room));
    return [...active, ...kept.sort((a, b) => (b.endSeason ?? 0) - (a.endSeason ?? 0))];
}
