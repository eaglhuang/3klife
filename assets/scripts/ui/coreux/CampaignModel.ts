// @spec-source → 征伐新畫面（PROG-2-12424）；治理模式他國AI系統.md §E-5
/**
 * CampaignModel — 出征與宣戰（純 TS）。輸贏、獎勵、交情全部用既有規則（autoResolveBattle、declareWar），這裡整理成畫面要的資料。
 *
 * Unity 對照：征伐畫面的 UseCase 層，宿主注入存檔、錢包與亂數。
 */
import { autoResolveBattle, declareWar, type AutoBattleResult, type BattleGeneral, type NationState, type RivalWorld } from '../../core/systems/RivalNations';
import { recordCampaignSortie } from '../../core/systems/RivalCampaignQuota';
import { rivalNation, type RivalBlock } from './DiplomacyModel';

/** 出戰武將；id 給頭像用 */
export interface CampaignGeneral extends BattleGeneral { readonly id: string }

export interface CampaignDeps {
    world: () => RivalWorld;
    setWorld: (world: RivalWorld) => Promise<void>;
    /** 會出戰的武將，最多三位 */
    squad: () => readonly CampaignGeneral[];
    gold: () => number;
    grantGold: (amount: number) => void;
    random: () => number;
    /** 這一季還能打幾次；null＝沒有限制，畫面不顯示 */
    sortiesLeft: () => number | null;
    /** 目前季序（totalSeasonsElapsed）；有給才會在出征走到結算時記一次每季次數（RivalCampaignQuota），沒給就不記 */
    season?: () => number;
    /** 寫戰報；在存檔之前呼叫（攻城判定要看出征前的領地） */
    recordBattle: (squad: readonly BattleGeneral[], nationId: string, battle: AutoBattleResult) => void;
    /** 宣戰後的守城季與季事件；在存檔之前呼叫 */
    recordWar: (nationId: string, message: string) => void;
    /** 出征時敵方戰力倍率；沒給＝1 */
    enemyFactor?: (nationId: string) => number;
    /** 出征前想提醒的事（打聽到的情報、假消息下場）；沒給＝不多寫 */
    briefing?: (nationId: string) => readonly string[];
    /** 被這一家拿走、還沒奪回的城（名稱已翻好）；沒給＝結果頁不寫奪回 */
    lostCities?: (nationId: string) => readonly { id: string; name: string }[];
}

export type CampaignPick = 'sortie' | 'war';
export interface CampaignChange { before: number; after: number }
export interface CampaignResult {
    nationId: string; win: boolean; land: boolean;
    squad: readonly CampaignGeneral[];
    /** 錢包實際多了多少 */
    gold: number;
    /** 這一仗奪回的城名 */
    retaken?: string;
    troops: CampaignChange; territories: CampaignChange; relation: CampaignChange;
}

export const WAR_RELATION = -100;
/** 出征後的交情，與 autoResolveBattle 同值（測試會對） */
export const relationAfterSortie = (nation: NationState): number => Math.max(WAR_RELATION, nation.relation - 50);

export function sortieBlock(nation: NationState, squadSize: number, left: number | null): RivalBlock | null {
    if (nation.fallen) return { kind: 'fallen' };
    if (squadSize === 0) return { kind: 'squad' };
    return left !== null && left <= 0 ? { kind: 'limit' } : null;
}

export function warBlock(nation: NationState): RivalBlock | null {
    if (nation.fallen) return { kind: 'fallen' };
    return nation.atWar ? { kind: 'war' } : null;
}

/** 選中的動作；選的不能做就換另一個，都不能做回 null */
export function activeCampaign(wanted: CampaignPick | null, sortie: RivalBlock | null, war: RivalBlock | null): CampaignPick | null {
    if (wanted === 'war' && !war) return 'war';
    if (!sortie) return 'sortie';
    return war ? null : 'war';
}

export async function sortie(d: CampaignDeps, nationId: string): Promise<CampaignResult | null> {
    const world = d.world();
    const before = rivalNation(world, nationId);
    const squad = d.squad();
    if (!before || sortieBlock(before, squad.length, d.sortiesLeft())) return null;
    const fighters = squad.map(({ name, str, int, lea }) => ({ name, str, int, lea }));
    const first = autoResolveBattle(world, nationId, fighters, d.random, d.enemyFactor?.(nationId) ?? 1);
    // 開戰才算一次：走到這裡就是出征；取消、被擋、宣戰都不會進來
    const season = d.season?.();
    const lost = d.lostCities?.(nationId) ?? [];
    const battle = season === undefined ? first : { ...first, world: recordCampaignSortie(first.world, nationId, season) };
    const purse = d.gold();
    if (battle.goldReward > 0) d.grantGold(battle.goldReward);
    const gold = d.gold() - purse;
    d.recordBattle(fighters, nationId, battle);
    // recordBattle 已經改好城主：原本丟的城不在清單裡了，就是這一仗奪回的
    const still = new Set((d.lostCities?.(nationId) ?? []).map((c) => c.id));
    const retaken = lost.find((c) => !still.has(c.id))?.name;
    await d.setWorld(battle.world);
    const after = rivalNation(battle.world, nationId)!;
    return {
        nationId, win: battle.win, land: battle.territoryGained, squad, gold, ...(retaken ? { retaken } : {}),
        troops: { before: before.troops, after: after.troops },
        territories: { before: before.territories, after: after.territories },
        relation: { before: before.relation, after: after.relation },
    };
}

/** 宣戰；回傳新的交情，不能宣戰回 null */
export async function goToWar(d: CampaignDeps, nationId: string): Promise<number | null> {
    const nation = rivalNation(d.world(), nationId);
    if (!nation || warBlock(nation)) return null;
    const result = declareWar(d.world(), nationId);
    d.recordWar(nationId, result.message);
    await d.setWorld(result.world);
    return rivalNation(result.world, nationId)!.relation;
}
