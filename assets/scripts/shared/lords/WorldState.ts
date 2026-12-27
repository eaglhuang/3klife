// @spec-source → 諸侯決策層規格 §一、§四
/**
 * WorldState — 執行層吃的天下快照與共用查詢（純函式，不接遊戲、不碰存檔）。
 * 六組唯一資料（WorldTruth）＋他國兵糧金與名冊（接線時由 rivals 帶入）。
 */
import type { WorldPact, WorldTruth, WorldWar } from './WorldTruth';

export const PLAYER_LORD_ID = 'player';

export interface WorldLord {
    readonly id: string;
    /** 總兵；守軍、出征兵、盟軍出兵都算在裡面 */
    readonly troops: number;
    readonly gold: number;
    readonly food: number;
    /** 名冊，第一位起依序是繼承順位 */
    readonly officerIds: readonly string[];
    readonly fallen: boolean;
    readonly playerRelation: number;
    /** 和玩家結盟中（勢力表的 allied；諸侯打玩家的節奏規則看這個） */
    readonly playerAllied?: boolean;
    /** 個性各軸 0～100 */
    readonly personality: Readonly<Record<string, number>>;
    /** 不看交情也會動手（個性資料檔的 warAnyway） */
    readonly warAnyway?: boolean;
}

export interface WorldState extends WorldTruth {
    readonly season: number;
    readonly lords: Readonly<Record<string, WorldLord>>;
}

export interface WorldMapDef {
    readonly roads: readonly { readonly from: string; readonly to: string }[];
}

export interface LordRules {
    readonly gradeCuts: Readonly<Record<string, readonly number[]>>;
    readonly maxOrders: number;
    readonly war: {
        readonly minFoodSeasons: number; readonly minTroopRatio: number; readonly maxFatigue: number;
        readonly restSeasonsAfterWar: number; readonly loserRestSeasons: number; readonly needJustCause: boolean; readonly maxSimultaneousWars: number;
    };
    readonly pace: { readonly minSeasons: number; readonly boldMinSeasons: number; readonly boldAggression: number; readonly boldCities: number };
    readonly exec: {
        readonly defenseBonus: number; readonly roundWinRatio: number; readonly loserLoss: number; readonly winnerLoss: number;
        readonly captureShare: number; readonly minWarTroops: number; readonly maxWarSeasons: number; readonly besiegeBonus: number;
        readonly foodPerTroop: number; readonly goldPerTroop: number; readonly foodPerGold: number; readonly workGoldCost: number;
        readonly reclaimFood: number; readonly aidShare: number; readonly allyRelation: number; readonly allySeasons: number;
        readonly truceSeasons: number; readonly borderFriction: number; readonly fatiguePerWar: number; readonly fatigueRecover: number;
        readonly captiveChance: number; readonly deathChance: number;
        readonly envoyRelation: number; readonly envoyMinRelation: number; readonly envoyMaxGrudge: number; readonly envoyCooldown: number;
        readonly upkeepFood: number; readonly desertShare: number; readonly desertCap: number; readonly surrenderShare: number; readonly dominoRatio: number; readonly garrisonShare: number; readonly cityTroops: number; readonly cityFood: number; readonly cityGold: number;
    };
}

/** 四捨五入（專案的決定性檢查不准用內建的那支） */
export const roundHalfUp = (v: number): number => Math.floor(v + 0.5);

export const isActiveWar = (w: WorldWar): boolean => w.outcome === undefined;

export const citiesOf = (s: WorldState, lordId: string): string[] =>
    Object.keys(s.worldCities).filter((c) => s.worldCities[c].ownerId === lordId).sort();

/** 沒派去守城、出征、助戰的兵 */
export function freeTroops(s: WorldState, lordId: string): number {
    let used = 0;
    for (const c of Object.values(s.worldCities)) if (c.ownerId === lordId) used += c.garrison;
    for (const w of s.worldWars) {
        if (!isActiveWar(w)) continue;
        if (w.attackerId === lordId) used += w.attackerTroops;
        for (const a of w.allies) if (a.lordId === lordId) used += a.troops;
    }
    return Math.max(0, (s.lords[lordId]?.troops ?? 0) - used);
}

export function pactOf(s: WorldState, x: string, y: string): WorldPact {
    const [a, b] = x < y ? [x, y] : [y, x];
    return s.worldPacts.find((p) => p.a === a && p.b === b)
        ?? { a, b, relation: 0, alliedUntil: 0, truceUntil: 0, grudgeA: 0, grudgeB: 0 };
}

/** x 對 y 的舊仇 */
export const grudgeOf = (s: WorldState, x: string, y: string): number => {
    const p = pactOf(s, x, y);
    return p.a === x ? p.grudgeA : p.grudgeB;
};

export function neighborCities(map: WorldMapDef, cityIds: readonly string[]): string[] {
    const mine = new Set(cityIds);
    const out = new Set<string>();
    for (const r of map.roads) {
        if (mine.has(r.from) && !mine.has(r.to)) out.add(r.to);
        if (mine.has(r.to) && !mine.has(r.from)) out.add(r.from);
    }
    return Array.from(out).sort();
}

/** 武將現在能不能被派（在名冊、沒出使、沒出征、沒被俘、沒受傷或陣亡） */
export const officerFree = (s: WorldState, officerId: string): boolean => s.worldOfficers[officerId] === undefined;

/** 固定種子亂數（0 ≤ n < 1）：同樣的天下與命令，結果一樣，可重播 */
export function seededRandom(seed: number): () => number {
    let a = (seed >>> 0) || 1;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
