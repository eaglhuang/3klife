// @spec-source → 戰場部署系統.md (doc_spec_0040)、demo_技術架構.md (doc_tech_0015)；PROG-2-1429 依建檔紀錄補標出處
import { Faction, GAME_CONFIG } from '../../core/config/Constants';

export class BattleTurnManager {
  public enemyFood = GAME_CONFIG.INITIAL_FOOD;
  public playerDeployCountThisTurn = 0;
  public readonly movedUnitIdsThisTurn = new Set<string>();
  /** 撤退失敗的部隊：當回合不能再行動（PM 暫定），下一回合清空 */
  public readonly actionBlockedUnitIdsThisTurn = new Set<string>();
  /** 本回合剛部署的部隊：當回合不移動、不攻擊，下一回合才行動（PROG-2-9048） */
  public readonly deployedUnitIdsThisTurn = new Set<string>();
  public readonly generalSwapUsedThisTurn: Record<Faction, boolean> = {
    [Faction.Player]: false,
    [Faction.Enemy]: false,
  };
  public buffConsumedSinceLastSpawn = true;
  public readonly blockedBuffSpawnCells = new Set<string>();
  public enemyGeneralLastAutoSkillTurn = -1;

  public resetForBattle(): void {
    this.enemyFood = GAME_CONFIG.INITIAL_FOOD;
    this.playerDeployCountThisTurn = 0;
    this.playerReinforceCap = null;
    this.movedUnitIdsThisTurn.clear();
    this.actionBlockedUnitIdsThisTurn.clear();
    this.deployedUnitIdsThisTurn.clear();
    this.generalSwapUsedThisTurn[Faction.Player] = false;
    this.generalSwapUsedThisTurn[Faction.Enemy] = false;
    this.buffConsumedSinceLastSpawn = true;
    this.blockedBuffSpawnCells.clear();
    this.enemyGeneralLastAutoSkillTurn = -1;
  }

  /** 玩家每回合派兵上限；教學戰會改成較小的值（PROG-2-9324）。 */
  public playerDeployLimit: number = GAME_CONFIG.MAX_PLAYER_DEPLOY_PER_TURN;

  /** 敵方奧義限增援時，本回合派兵上限壓成這個值；null＝不限 */
  public playerReinforceCap: number | null = null;

  public canDeployPlayer(): boolean {
    return this.playerDeployCountThisTurn < Math.min(this.playerDeployLimit, this.playerReinforceCap ?? this.playerDeployLimit);
  }

  public notePlayerDeployment(): void {
    this.playerDeployCountThisTurn += 1;
  }

  public refreshForNextTurn(): void {
    this.enemyFood = Math.min(this.enemyFood + GAME_CONFIG.FOOD_PER_TURN, GAME_CONFIG.MAX_FOOD);
    this.playerDeployCountThisTurn = 0;
    this.movedUnitIdsThisTurn.clear();
    this.actionBlockedUnitIdsThisTurn.clear();
    this.deployedUnitIdsThisTurn.clear();
    this.generalSwapUsedThisTurn[Faction.Player] = false;
    this.generalSwapUsedThisTurn[Faction.Enemy] = false;
  }

  public markUnitMoved(unitId: string): void {
    this.movedUnitIdsThisTurn.add(unitId);
  }

  /** 撤退失敗後呼叫：本回合不能再行動（同時視為已移動，移動閘門自動生效） */
  public markUnitActionBlocked(unitId: string): void {
    this.actionBlockedUnitIdsThisTurn.add(unitId);
    this.movedUnitIdsThisTurn.add(unitId);
  }

  public isUnitActionBlockedThisTurn(unitId: string): boolean {
    return this.actionBlockedUnitIdsThisTurn.has(unitId);
  }

  public markUnitDeployed(unitId: string): void {
    this.deployedUnitIdsThisTurn.add(unitId);
  }

  public isUnitDeployedThisTurn(unitId: string): boolean {
    return this.deployedUnitIdsThisTurn.has(unitId);
  }

  public hasUnitMovedThisTurn(unitId: string): boolean {
    return this.movedUnitIdsThisTurn.has(unitId);
  }

  public canUseGeneralSwap(faction: Faction): boolean {
    return !this.generalSwapUsedThisTurn[faction];
  }

  public markGeneralSwapUsed(faction: Faction): void {
    this.generalSwapUsedThisTurn[faction] = true;
  }

  public canSpawnTileBuffs(): boolean {
    return this.buffConsumedSinceLastSpawn;
  }

  public beginTileBuffSpawnCycle(): void {
    this.buffConsumedSinceLastSpawn = false;
  }

  public markTileBuffConsumed(lane: number, depth: number): void {
    this.blockedBuffSpawnCells.add(`${lane},${depth}`);
    this.buffConsumedSinceLastSpawn = true;
  }

  public clearBlockedBuffSpawnCells(): void {
    this.blockedBuffSpawnCells.clear();
  }

  public canEnemyAutoCastSkill(currentTurn: number): boolean {
    return currentTurn > this.enemyGeneralLastAutoSkillTurn + 1;
  }

  public markEnemyAutoSkillUsed(turn: number): void {
    this.enemyGeneralLastAutoSkillTurn = turn;
  }
}