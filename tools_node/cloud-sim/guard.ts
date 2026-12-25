/**
 * guard.ts — 開場與每回合比對模擬設定和正式規則，不符就丟錯停跑（兵源、糧草曾經各設錯一次）。
 * 期望值一律直接取自遊戲的規則常數與資料檔，不取自模擬器傳進去的參數。
 */
import { GAME_CONFIG } from '../../assets/scripts/core/config/Constants';
import { BASE_RESOURCE_CAPS } from '../../assets/scripts/core/systems/ResourceCap';
import { STARTER_MILITARY } from '../../assets/scripts/core/systems/MilitaryReserve';
import { ELITE_DEPLOY_LIMIT } from '../../assets/scripts/core/systems/SortieDeploy';
import { readJson } from './battle-core';

function must(ok: boolean, what: string, got: unknown, want: unknown): void {
    if (!ok) throw new Error(`[設定檢查失敗] ${what}：模擬＝${String(got)}，正式＝${String(want)}。停止，不產出結果。`);
}

export interface OfficialSetup {
    /** 玩家有沒有走正式出征限制（false＝同等糧草組，不建出征狀態） */
    sortie: boolean;
    player: { id: string; unit: any };
    enemy: { id: string; unit: any };
    /** 敵將能力倍率（難度表 statScale 或實驗指定）；keepEnemyLea＝統率不乘 */
    enemyScale: number;
    keepEnemyLea?: boolean;
}

/** initBattle／configureSortie 之後、第一回合之前呼叫 */
export function assertOfficialStart(ctrl: any, setup: OfficialSetup): void {
    if (setup.sortie) {
        const s = ctrl.sortie;
        must(!!s, '出征狀態', s, '已建立');
        must(s.poolMax <= BASE_RESOURCE_CAPS.troops, '玩家兵力池超過城市兵源上限', s.poolMax, `≤${BASE_RESOURCE_CAPS.troops}`);
        must(s.food === STARTER_MILITARY.food, '玩家出征軍糧', s.food, STARTER_MILITARY.food);
        must(s.eliteCap === ELITE_DEPLOY_LIMIT.baseActiveCap, '精銳出戰名額', s.eliteCap, ELITE_DEPLOY_LIMIT.baseActiveCap);
    } else must(!ctrl.sortie, '同等糧草組不應有出征狀態', ctrl.sortie, null);
    must(ctrl.turnManager.enemyFood === GAME_CONFIG.INITIAL_FOOD, '敵方開場糧草', ctrl.turnManager.enemyFood, GAME_CONFIG.INITIAL_FOOD);
    must(ctrl.turnManager.playerDeployLimit === GAME_CONFIG.MAX_PLAYER_DEPLOY_PER_TURN, '玩家每回合出戰名額', ctrl.turnManager.playerDeployLimit, GAME_CONFIG.MAX_PLAYER_DEPLOY_PER_TURN);
    const rows = readJson('data/generals') as any[];
    for (const [side, g, scale] of [['玩家主將', setup.player, 1], ['敵方主將', setup.enemy, setup.enemyScale]] as const) {
        const raw = rows.find((r) => r.id === g.id);
        must(!!raw, `${side}資料`, g.id, 'data/generals 有這位');
        for (const k of ['str', 'int', 'lea'] as const) {
            const want = Math.floor((raw[k] ?? 0) * (k === 'lea' && setup.keepEnemyLea ? 1 : scale));
            must(g.unit[k] === want, `${side} ${g.id} ${k}`, g.unit[k], want);
        }
    }
}

/** 每回合出兵前呼叫 */
export function assertOfficialTurn(ctrl: any): void {
    must(ctrl.turnManager.enemyFood <= GAME_CONFIG.MAX_FOOD, '敵方糧草超過上限', ctrl.turnManager.enemyFood, `≤${GAME_CONFIG.MAX_FOOD}`);
    if (ctrl.sortie) must(ctrl.sortie.poolCurrent <= BASE_RESOURCE_CAPS.troops, '玩家剩餘兵力超過上限', ctrl.sortie.poolCurrent, `≤${BASE_RESOURCE_CAPS.troops}`);
}
