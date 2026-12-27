// @spec-source → 諸侯決策層規格（天下唯一真相）
/**
 * WorldTruth — 天下的唯一資料（純型別與常數）。六組，預定各是存檔的一個選填頂層欄位；
 * 欄位要使用者同意才接進存檔，在那之前只給純函式與測試用。
 * 不重複記：他國的金、糧、總兵、武將名冊與對玩家邦交仍在存檔的 rivals。
 * Unity 對照：存檔用的可序列化 DTO。
 */
import type { LordPastOrder } from './LordSituation';
import type { LordPolicy } from './LordOrders';

export const WORLD_TRUTH_VERSION = 1;

/** 一座城；ownerId 是勢力 id、'player' 或 ''（無主） */
export interface WorldCity {
    readonly ownerId: string;
    /** 守軍；是該勢力總兵的一部分，不是另外多出來的 */
    readonly garrison: number;
}

export type WorldWarOutcome = 'captured' | 'repelled' | 'withdrawn' | 'peace' | 'lordFell';

export interface WorldWarRound {
    readonly season: number;
    readonly attackerLoss: number;
    readonly defenderLoss: number;
}

export interface WorldWar {
    readonly warId: string;
    readonly attackerId: string;
    readonly defenderId: string;
    readonly cityId: string;
    readonly startSeason: number;
    /** 出征中的兵（仍算在攻方總兵裡） */
    readonly attackerTroops: number;
    readonly officerIds: readonly string[];
    /** 兩邊的盟軍；兵仍算在盟軍自己的總兵裡 */
    readonly allies: readonly { readonly lordId: string; readonly side: 'attacker' | 'defender'; readonly troops: number }[];
    /** 每季經過，最多留 maxRounds 筆 */
    readonly rounds: readonly WorldWarRound[];
    /** 進行中沒有這兩項 */
    readonly endSeason?: number;
    readonly outcome?: WorldWarOutcome;
}

/** 兩家之間（a < b，含不到玩家：對玩家邦交在 rivals） */
export interface WorldPact {
    readonly a: string;
    readonly b: string;
    readonly relation: number;
    /** 盟約、停戰到第幾季（0＝沒有） */
    readonly alliedUntil: number;
    readonly truceUntil: number;
    /** 舊仇 0～100：a 對 b、b 對 a */
    readonly grudgeA: number;
    readonly grudgeB: number;
    /** 上次派密使的季、累計次數；沒派過沒有這兩項 */
    readonly envoySeason?: number;
    readonly envoyCount?: number;
}

export interface WorldLordPlan {
    readonly policy: LordPolicy;
    readonly lastOrders: readonly LordPastOrder[];
    /** 休養到第幾季 */
    readonly restUntil: number;
    /** 上次主動宣戰的季；沒打過是 -1 */
    readonly lastWarSeason: number;
    readonly fatigue: number;
}

/** 只記「不是在家待命」的他國武將 */
export interface WorldOfficer {
    readonly status: 'envoy' | 'marching' | 'captive' | 'wounded' | 'dead';
    /** 出使對象、或關押他的勢力 */
    readonly withLordId?: string;
    /** 回來、痊癒的季；被俘、陣亡沒有 */
    readonly untilSeason?: number;
}

export interface WorldRuler {
    readonly rulerId: string;
    readonly successions: number;
}

/** 六組唯一資料 */
export interface WorldTruth {
    readonly worldCities: Readonly<Record<string, WorldCity>>;
    readonly worldWars: readonly WorldWar[];
    readonly worldPacts: readonly WorldPact[];
    readonly worldLordPlans: Readonly<Record<string, WorldLordPlan>>;
    readonly worldOfficers: Readonly<Record<string, WorldOfficer>>;
    readonly worldRulers: Readonly<Record<string, WorldRuler>>;
}

export const WORLD_LIMITS = {
    cities: 61,
    /** 進行中＋已結束；超過先丟最早結束的 */
    wars: 60,
    maxRounds: 8,
    warAllies: 4,
    warOfficers: 3,
    /** 15 家兩兩 */
    pacts: 105,
    lordPlans: 16,
    officers: 200,
    rulers: 16,
} as const;
