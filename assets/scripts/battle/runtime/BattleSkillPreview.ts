// @spec-source → 戰法系統.md (doc_spec_0038)；PROG-2-11160 放招前傷害預覽
/**
 * BattleSkillPreview — 「現在放這一招」的傷害與可否擊破（唯讀）。
 *
 * 不另寫公式：跑的是實際施放用的同一個 BattleSkillExecutor（同一套 resolver、選目標、傷害公式），
 * 傷害路由（無敵、代為承傷、傷害連結、生死相隨）也呼叫 BattleCombatResolver 的同一組判定；
 * 差別只在 context 指向「複製出來的單位」，扣血只扣在複製品上，其他寫入一律不做、事件一律不發。
 * 亂數：不碰戰場亂數源；爆擊與生死相隨各跑「沒中」「有中」兩種結果，取範圍。
 *
 * Unity 對照：複製一份 GameState 做 dry-run，丟掉副本。
 */
import { Faction, GAME_CONFIG } from '../../core/config/Constants';
import type { TroopUnit } from '../../core/models/TroopUnit';
import type { SkillSourceType } from '../../shared/SkillRuntimeContract';
import type { BattleState } from '../models/BattleState';
import { createDefaultBattleSkillExecutor } from '../skills/BattleSkillResolverFactory';
import { resolveBattleSkillProfile } from '../skills/BattleSkillProfiles';
import type { BattleSkillExecutionContext } from '../skills/BattleSkillResolver';
import { clearGeneralSortieBoost } from '../shared/GeneralSortieBoost';
import type { BattleCombatResolver } from './BattleCombatResolver';
import type { BattleSkillDispatcher, GeneralSkillCastOptions } from './BattleSkillDispatcher';

export interface SkillPreviewEntry {
  unitId: string;
  /** 預估傷害下限與上限（含護盾吸收的部分，與戰鬥跳字同口徑）；沒有隨機成分時相等 */
  min: number;
  max: number;
  /** yes＝任何擲骰結果都擊破；maybe＝看運氣；no＝打不死 */
  kill: 'yes' | 'maybe' | 'no';
  /** 被無敵等整個擋下 */
  blocked: boolean;
}

export interface SkillPreviewDeps {
  state: BattleState;
  dispatcher: BattleSkillDispatcher;
  combatResolver: BattleCombatResolver;
  getGeneralUnitId(faction: Faction): string | null;
}

/** 只有會直接扣血的招式有預覽；治療、控制、增益等回 null */
const DAMAGE_EFFECT_KINDS: ReadonlyArray<string> = ['damage', 'push', 'push-fire'];

interface Outcome { damage: number; blocked: boolean; killed: boolean }

export function previewSkillDamage(
  deps: SkillPreviewDeps,
  casterFaction: Faction,
  sourceType: SkillSourceType,
  skillId: string,
  options: GeneralSkillCastOptions = {},
): SkillPreviewEntry[] | null {
  const request = deps.dispatcher.planPreviewRequest(casterFaction, sourceType, skillId, options);
  if (!request) return null;
  const profile = resolveBattleSkillProfile(request.battleSkillId);
  if (!profile || !DAMAGE_EFFECT_KINDS.includes(profile.effectKind ?? 'damage')) return null;

  const runs: Array<Map<string, Outcome>> = [];
  for (const crit of [false, true]) {
    for (const rescue of [false, true]) {
      const sandbox = createSandbox(deps, crit, rescue);
      const executor = createDefaultBattleSkillExecutor();
      const result = executor.execute(request, sandbox.context);
      if (result.applied) {
        const echo = deps.dispatcher.planAncestralEcho(request, sandbox.aliveUnits());
        if (echo) executor.execute(echo, sandbox.context);
      }
      runs.push(sandbox.outcomes);
    }
  }

  const unitIds = new Set<string>();
  for (const run of runs) for (const id of run.keys()) unitIds.add(id);
  return Array.from(unitIds, (unitId) => {
    const outcomes = runs.map((run) => run.get(unitId) ?? { damage: 0, blocked: false, killed: false });
    const damages = outcomes.map((o) => o.damage);
    const kills = outcomes.filter((o) => o.killed).length;
    return {
      unitId,
      min: Math.min(...damages),
      max: Math.max(...damages),
      kill: kills === outcomes.length ? 'yes' : kills > 0 ? 'maybe' : 'no',
      blocked: outcomes.every((o) => o.blocked && o.damage === 0),
    };
  });
}

function createSandbox(deps: SkillPreviewDeps, crit: boolean, rescue: boolean) {
  const { state, dispatcher, combatResolver } = deps;
  const base = dispatcher.buildBattleSkillExecutionContext();
  const clones = new Map<string, TroopUnit>();
  for (const [id, unit] of state.units) {
    clones.set(id, Object.assign(Object.create(Object.getPrototypeOf(unit)) as TroopUnit, unit));
  }
  const dead = new Set<string>();
  const outcomes = new Map<string, Outcome>();
  /** 位移後的佔格覆寫：格鍵 → 是否有人 */
  const occupancy = new Map<string, boolean>();
  const aliveUnits = (): TroopUnit[] => Array.from(clones.values()).filter((unit) => !dead.has(unit.id));
  const find = (unitId: string): TroopUnit | null => (dead.has(unitId) ? null : clones.get(unitId) ?? null);
  const outcomeOf = (unitId: string): Outcome => {
    let outcome = outcomes.get(unitId);
    if (!outcome) outcomes.set(unitId, outcome = { damage: 0, blocked: false, killed: false });
    return outcome;
  };

  const kill = (unit: TroopUnit): void => {
    if (dead.has(unit.id)) return;
    dead.add(unit.id);
    outcomeOf(unit.id).killed = true;
    occupancy.set(`${unit.lane},${unit.depth}`, false);
    for (const faction of [Faction.Player, Faction.Enemy]) {
      if (unit.id === deps.getGeneralUnitId(faction)) clearGeneralSortieBoost(aliveUnits(), faction);
    }
  };
  const take = (unit: TroopUnit, damage: number): void => {
    unit.takeDamage(damage);
    outcomeOf(unit.id).damage += damage;
  };

  // 與 BattleCombatResolver.applyUnitDamage 同順序：路由 → 生死相隨 → 扣血 → 傷害連結
  const hit = (unit: TroopUnit, damage: number, casterFaction: Faction, skipGuard: boolean, direct: boolean): void => {
    const route = combatResolver.routeUnitDamage(unit, casterFaction, skipGuard, aliveUnits());
    if (route && 'blocked' in route) { outcomeOf(unit.id).blocked = true; return; }
    if (route) {
      outcomeOf(unit.id);
      hit(route.guard, damage, casterFaction, true, direct);
      if (route.guard.isDead()) kill(route.guard);
      return;
    }
    const kin = rescue && direct ? combatResolver.findKinRescue(unit, damage, find) : null;
    if (kin) {
      hit(kin.helper, kin.helperDamage, casterFaction, true, false);
      if (kin.helper.isDead()) kill(kin.helper);
      damage = kin.rescuedDamage;
    }
    take(unit, damage);
    const link = direct ? state.getDamageLink(unit.id) : null;
    if (!link) return;
    const shared = combatResolver.linkShareDamage(damage, link.shareRatio);
    for (const linkedId of link.linkedUnitUids) {
      const linked = find(linkedId);
      if (!linked || linked.isDead() || combatResolver.isFleeProtected(linked, casterFaction)) continue;
      take(linked, shared);
      if (linked.isDead()) kill(linked);
    }
  };

  // Required<>：context 介面新增任何方法時，這裡不補就編譯失敗，避免預覽漏接到真的戰場
  const context: Required<BattleSkillExecutionContext> = {
    // ── 唯讀查詢 ──
    getFactionUnits: (faction) => aliveUnits().filter((unit) => unit.faction === faction),
    getOpposingUnits: (casterFaction) => aliveUnits().filter((unit) => unit.faction !== casterFaction),
    getBoardCells: () => base.getBoardCells(),
    getUnit: find,
    getCasterGeneral: (faction) => base.getCasterGeneral(faction),
    getTerrain: (lane, depth) => base.getTerrain(lane, depth),
    isLastSpurt: () => base.isLastSpurt!(),
    isStaminaExhausted: (faction) => base.isStaminaExhausted!(faction),
    getCasterCell: (faction) => base.getCasterCell!(faction),
    getCasterRangeCap: (faction) => base.getCasterRangeCap!(faction),
    getWeather: () => base.getWeather!(),
    getTurnNumber: () => base.getTurnNumber!(),
    getCasterUnitId: (faction) => base.getCasterUnitId!(faction),
    getDefenseZoneMultiplier: (unit) => base.getDefenseZoneMultiplier!(unit),
    getSceneFireDamageTakenMultiplier: (unit) => base.getSceneFireDamageTakenMultiplier!(unit),
    isHazardCell: (lane, depth) => base.isHazardCell!(lane, depth),
    isCellFreeForPush: (lane, depth) => {
      if (lane < 0 || lane >= GAME_CONFIG.GRID_LANES || depth < 0 || depth >= GAME_CONFIG.GRID_DEPTH) return false;
      const moved = occupancy.get(`${lane},${depth}`);
      return dispatcher.isPushTargetFree(lane, depth, moved ?? !!state.getCell(lane, depth)?.occupantId);
    },
    // 固定回傳值取代擲骰：0＝必中、接近 1＝必不中
    randomSource: () => (crit ? 0 : 0.999999),
    // ── 只改複製品 ──
    applyDamage: (unit, damage, casterFaction) => {
      hit(unit, damage, casterFaction, false, true);
      if (unit.isDead()) kill(unit);
    },
    pushUnitTo: (unit, lane, depth) => {
      occupancy.set(`${unit.lane},${unit.depth}`, false);
      unit.moveTo(lane, depth);
      occupancy.set(`${lane},${depth}`, true);
    },
    // ── 其他寫入與演出一律不做 ──
    resolveBasicAttack: () => {},
    damageGeneral: () => {},
    castFreeTactic: () => false,
    restoreFactionVitality: () => false,
    healUnit: () => {},
    applyBuff: () => {},
    registerDamageLink: () => {},
    registerCounterReaction: () => {},
    registerActionReset: () => {},
    emitSkillEffect: () => {},
    emitGridVfx: () => {},
    emitTacticHit: () => {},
    addFormationZone: () => {},
    addUnitDot: () => {},
    addUnitBurn: () => {},
    setTileHazard: () => {},
    controlUnit: () => false,
    reviveFallenFriendly: () => null,
    spawnSummon: () => null,
  };
  return { context, outcomes, aliveUnits };
}
