// @spec-source → 戰場部署系統.md (doc_spec_0040)、demo_技術架構.md (doc_tech_0015)；PROG-2-1429 依建檔紀錄補標出處
import { leadMoraleFloor, scaleByLead } from '../../core/systems/BasicTroopRules';
import { applyMoraleFloor } from '../shared/Morale';
import {
  Faction,
  TroopType,
  EVENT_NAMES,
} from '../../core/config/Constants';
import { TroopUnit, TroopStats } from '../../core/models/TroopUnit';
import { BattleState } from '../models/BattleState';
import { services } from '../../core/managers/ServiceLoader';
import { getMilitiaCombatStats } from '../../core/systems/SortieDeploy';
import { applyGeneralSortieBoost } from '../shared/GeneralSortieBoost';

/** troops.json 的 key 是 TroopType 字串，value 是 TroopStats */
export type TroopDataTable = Partial<Record<TroopType, TroopStats>>;

/** 各兵種預設數值（JSON 載入失敗時的後備） */
export const DEFAULT_TROOP_STATS: Record<TroopType, TroopStats> = {
  [TroopType.Cavalry]:  { hp: 100, attack: 40, defense: 20, moveRange: 2, attackRange: 1 },
  [TroopType.Infantry]: { hp: 120, attack: 35, defense: 25, moveRange: 1, attackRange: 1 },
  [TroopType.Shield]:   { hp: 150, attack: 20, defense: 35, moveRange: 1, attackRange: 1 },
  [TroopType.Archer]:   { hp:  80, attack: 30, defense: 15, moveRange: 1, attackRange: 2 },
  [TroopType.Pikeman]:  { hp: 110, attack: 32, defense: 22, moveRange: 1, attackRange: 1 },
  [TroopType.Engineer]: { hp:  80, attack: 15, defense: 10, moveRange: 1, attackRange: 1 },
  [TroopType.Medic]:    { hp:  90, attack:  0, defense: 15, moveRange: 1, attackRange: 0 },
  [TroopType.Navy]:     { hp: 100, attack: 30, defense: 20, moveRange: 1, attackRange: 1 },
};

export interface SpawnUnitOptions {
  /** 普通小兵：攻防為基礎的 40% */
  militia?: boolean;
  /** 統軍加成（1231b）：走指揮的小兵（手動、代打、自動、保底券、敵方布陣）才乘統軍乘數；召喚物、友軍支援、QA 不乘 */
  commanded?: boolean;
}

export interface BattleUnitSpawnerContext {
  readonly state: BattleState;
  getPlayerGeneralUnitId(): string | null;
  consumeTileBuff(unit: TroopUnit): void;
  /** 本場開了統率士氣才回傳該方主將；不給或回 null＝不套 */
  getLeadGeneral?(faction: Faction): { lea: number; str: number; int: number } | null | undefined;
  /** 統軍乘數（1231b）：開關關或取不到主將時為 1。不給＝1。 */
  getTroopCommandMultiplier?(faction: Faction): number;
}

/** 負責建立並初始化 TroopUnit（兵種生成、懲罰/加成套用、Tile Buff 消耗）*/
export class BattleUnitSpawner {
  private troopData: TroopDataTable = {};
  private serial = 0;

  constructor(private readonly context: BattleUnitSpawnerContext) {}

  public resetForBattle(): void {
    this.serial = 0;
  }

  public setTroopData(data: TroopDataTable): void {
    this.troopData = data;
  }

  public spawnUnit(type: TroopType, faction: Faction, lane: number, depth: number, unitName?: string, options: SpawnUnitOptions = {}): TroopUnit {
    const baseStats = this.troopData[type] ?? DEFAULT_TROOP_STATS[type];
    // 普通小兵（PROG-2-0087）：攻防為基礎兵種 40%，沒有其他特殊能力
    let stats = options.militia ? { ...baseStats, ...getMilitiaCombatStats(baseStats) } : baseStats;
    const lead = this.context.getLeadGeneral?.(faction);
    if (lead) {
      stats = { ...stats, hp: scaleByLead(stats.hp, lead.lea), attack: scaleByLead(stats.attack, lead.lea), defense: scaleByLead(stats.defense, lead.lea) };
    }
    // 統軍加成（1231b）：唯一接點，乘在小兵攻防上；乘數為 1 時完全不動數值（逐位元相同）
    if (options.commanded) {
      const multiplier = this.context.getTroopCommandMultiplier?.(faction) ?? 1;
      if (multiplier !== 1) {
        stats = { ...stats, attack: Math.floor(stats.attack * multiplier), defense: Math.floor(stats.defense * multiplier) };
      }
    }
    const unit  = new TroopUnit(`${faction}-${type}-${++this.serial}`, type, faction, stats, unitName);
    unit.moveTo(lane, depth);

    // 武將出陣期間，新部署的我方小兵也享受攻擊加倍
    if (faction === Faction.Player && this.context.getPlayerGeneralUnitId()) {
      applyGeneralSortieBoost(unit);
    }

    const moraleFloor = lead ? leadMoraleFloor(lead.str, lead.int) : 0;
    if (moraleFloor > 0) applyMoraleFloor(unit, moraleFloor);

    this.context.state.addUnit(unit);
    services().event.emit(EVENT_NAMES.UnitDeployed, { unitId: unit.id, lane, depth, faction, type, unitName: unit.name });
    this.context.consumeTileBuff(unit);
    return unit;
  }
}
