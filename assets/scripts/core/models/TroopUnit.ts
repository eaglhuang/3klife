// @spec-source → 見 docs/cross-reference-index.md
import { Faction, TroopType } from "../config/Constants";
import type { GeneralGeneConfig } from "./GeneralUnit";
import { KIN_BATTLE_CONFIG } from "../systems/KinBattleConfig";

export function resolveTroopDisplayName(type: TroopType): string {
  if (type === TroopType.Cavalry) return '騎兵';
  if (type === TroopType.Infantry) return '步兵';
  if (type === TroopType.Shield) return '盾兵';
  if (type === TroopType.Archer) return '弓兵';
  if (type === TroopType.Pikeman) return '長槍兵';
  if (type === TroopType.Engineer) return '工兵';
  if (type === TroopType.Medic) return '醫護兵';
  return '水軍';
}

export interface TroopStats {
  hp: number;
  attack: number;
  defense: number;
  moveRange?: number;
  attackRange?: number;
}

export class TroopUnit {
  public readonly id: string;
  public readonly type: TroopType;
  /** 可變：挾天子令控制期間陣營會暫時切換（PROG-2-1335），結束後換回原陣營 */
  public faction: Faction;
  public readonly name: string;
  public readonly maxHp: number;
  public readonly attack: number;
  public readonly defense: number;
  public currentHp: number;
  
  public lane = 0;
  public depth = 0;

  /** 召喚物（PROG-2-10253，doc_spec_1359）：施放者單位 id；null＝一般部隊。不持久化，戰場結束即清 */
  public summonedBy: string | null = null;
  /** 召喚物到期回合（currentTurn >= 此值即消失）；非召喚物為 null */
  public summonExpireTurn: number | null = null;
  
  // 新增屬性：移動力與攻擊距離
  public readonly moveRange: number;
  /** 攻擊射程；虎符被動（騎射合一）可把它提高到弓兵射程，故不設 readonly */
  public attackRange: number;
  public attackBonus = 0;
  /** 主將出陣全軍加倍給的攻擊加成量；主將倒下時扣回（PROG-2-9719，使用者 11/22 裁決 Q5=A）。 */
  public generalSortieAttackBoost = 0;
  public maxHpBonus = 0;
  public moveRangeBonus = 0;
  
  // 戰鬥狀態緩存 (可用於結算時的狀態，如盾牆加倍)
  public isShieldWallActive = false;

  // 虎符部隊（TRP-13）：出陣時記下虎符與主將；乘數每次結算時依當下格子的地形算
  public tallyId: string | null = null;
  /** 主將的因子（genes）；戰場規則（水戰合攻、大霧免疫、林地 +1、綠色 TP）以此判斷（PROG-2-0584） */
  public factorGenes: readonly GeneralGeneConfig[] = [];
  /** 由 factorGenes 依 factor-battle-effect-map 算出的戰場效果鍵（PROG-2-0584）；沒有對應時為空陣列 */
  public factorEffects: readonly string[] = [];
  public commanderUid: string | null = null;
  /** (lane, depth) → 攻防乘數；沒有虎符時為 null，戰力不變 */
  public tallyAffinity: ((lane: number, depth: number) => number) | null = null;
  /** 虎符星級攻防乘數（1 + 星 × 0.08，PROG-2-0573）；沒有虎符時為 1，戰力不變 */
  public tallyStarMultiplier = 1;
  /** 特長一（TallyRarityBonus 開啟時的玩家虎符）；沒有時為 null */
  public tallySpecialty: { chargeDamage?: { perCell: number; maxCells: number }; physicalDamageTaken?: number } | null = null;
  /** 虎符卡的模板 id（陣容 Set 判定用，PROG-2-0574）；沒有虎符時為 null */
  public tallyTemplateId: string | null = null;

  constructor(id: string, type: TroopType, faction: Faction, stats: TroopStats, name?: string) {
    this.id = id;
    this.type = type;
    this.faction = faction;
    this.name = name?.trim() || resolveTroopDisplayName(type);
    this.maxHp = stats.hp;
    this.currentHp = stats.hp;
    this.attack = stats.attack;
    this.defense = stats.defense;
    
    this.moveRange = stats.moveRange ?? 1;
    this.attackRange = stats.attackRange ?? 1;
  }

  public moveTo(lane: number, depth: number): void {
    this.lane = lane;
    this.depth = depth;
  }

  /** 護盾（SYS-SKILL-ULT-0003）：受到傷害時先扣護盾再扣 HP，預設 0 不影響既有數值 */
  public shield = 0;

  public takeDamage(value: number): void {
    const absorbed = Math.min(this.shield, Math.max(0, value));
    this.shield -= absorbed;
    this.currentHp = Math.max(0, this.currentHp - (value - absorbed));
  }

  public heal(value: number): void {
    this.currentHp = Math.min(this.getEffectiveMaxHp(), this.currentHp + value);
  }

  /** 士氣（PROG-2-0769，暫定）：每點 +1% 攻擊，預設 0 不影響既有數值 */
  public morale = 0;

  /** 士氣剩餘回合（PROG-2-0770，暫定 3 回合）；0 表示無鼓舞 */
  public moraleTurns = 0;
  /** 見 MoraleCarrier.moralePenaltyValue */
  public moralePenaltyValue?: number = undefined;
  /** 士氣下限（義兄弟同陣整場常駐）；計時結束時士氣回到此值，預設 0 */
  public moraleFloor = 0;
  /** 圍城守軍的士氣扣減（≤0，整場有效）；沒圍城是 0 */
  public moraleSiege = 0;
  /** 本回合自動前進的格數（神威符強擊突刺，PROG-2-1573）；每次移動階段開始歸零 */
  public chargeCells = 0;
  /** 連擊目標與層數（工甲符工甲連弩，PROG-2-1581）：連續攻擊同一目標時累加，換目標歸零 */
  public comboTargetId: string | null = null;
  public comboStreak = 0;

  /** 受控抵抗率（虎符特性「韌性」，PROG-2-1627）：被控制戰法選中時依此機率抵抗；預設 0 不影響既有行為 */
  public controlResistChance = 0;

  /** 單騎破陣（PROG-2-0794）：回合開始重算，無相鄰友軍時 ×1.3；預設 1 不影響既有數值 */
  public soloBreachMultiplier = 1;

  /** 兄弟齊心光環（doc_spec_1358）：身邊 3 格內有義兄弟時為 true，物攻物防 +25%、暴擊 +15%；由戰場端重算 */
  public kinAura = false;

  public getEffectiveAttack(): number {
    return Math.max(1, (this.attack + this.attackBonus) * this.getTallyAffinityMod() * (1 + this.morale / 100) * this.soloBreachMultiplier * this.kinAuraMultiplier());
  }

  /** 防禦（不含盾牆、地形等戰鬥中的加成）；虎符適性乘數在這裡套用 */
  public getEffectiveDefense(): number {
    return this.defense * this.getTallyAffinityMod() * this.kinAuraMultiplier();
  }

  private kinAuraMultiplier(): number {
    return this.kinAura ? 1 + KIN_BATTLE_CONFIG.aura.attackDefenseRatio : 1;
  }

  /** 目前站位的虎符適性乘數；不是虎符部隊時為 1 */
  public getTallyAffinityMod(): number {
    return this.tallyAffinity ? this.tallyAffinity(this.lane, this.depth) : 1;
  }

  public getEffectiveMaxHp(): number {
    return Math.max(1, this.maxHp + this.maxHpBonus);
  }

  public getEffectiveMoveRange(): number {
    return Math.max(0, this.moveRange + this.moveRangeBonus);
  }

  public applyMoveRangeDelta(delta: number): number {
    this.moveRangeBonus += delta;
    return this.moveRangeBonus;
  }

  public applyAttackMultiply(factor: number): number {
    const current = this.getEffectiveAttack();
    const next = Math.max(1, Math.floor(current * factor));
    const delta = next - current;
    this.attackBonus += delta;
    return delta;
  }

  public applyAttackDivide(factor: number): number {
    const current = this.getEffectiveAttack();
    const next = Math.max(1, Math.floor(current / factor));
    const delta = next - current;
    this.attackBonus += delta;
    return delta;
  }

  public applyHpMultiply(factor: number): number {
    const currentMax = this.getEffectiveMaxHp();
    const nextMax = Math.max(1, Math.floor(currentMax * factor));
    const delta = nextMax - currentMax;
    this.maxHpBonus += delta;

    this.currentHp = Math.max(1, Math.floor(this.currentHp * factor));
    this.currentHp = Math.min(this.currentHp, this.getEffectiveMaxHp());
    return delta;
  }

  public applyHpDivide(factor: number): number {
    const currentMax = this.getEffectiveMaxHp();
    const nextMax = Math.max(1, Math.floor(currentMax / factor));
    const delta = nextMax - currentMax;
    this.maxHpBonus += delta;

    this.currentHp = Math.max(1, Math.floor(this.currentHp / factor));
    this.currentHp = Math.min(this.currentHp, this.getEffectiveMaxHp());
    return delta;
  }

  public isDead(): boolean {
    return this.currentHp <= 0;
  }
}