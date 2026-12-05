// @spec-source → 戰法系統.md (doc_spec_0038)；PROG-2-1429 依建檔紀錄補標出處
import { SkillSourceType, type BattleSkillRequest, type SkillExecutionResult } from '../../shared/SkillRuntimeContract';
import type { BattleSkillExecutionContext, BattleSkillResolver } from './BattleSkillResolver';
import { moduleTagsOfSkill } from './BattleSkillModuleTags';
import { resolveBattleSkillProfile } from './BattleSkillProfiles';
import { BURN_CONFIG } from '../shared/BurnStatus';
import { FIRE_HAZARD_DAMAGE_PER_TURN } from './SkillEffectFormulas';
import { gridHookKindOfElement, tacticElementOfSkill } from '../shared/TacticVfxHooks';
import { capHitCells, tacticVfxGroupOf } from '../shared/TacticVfxGroups';
import { Faction } from '../../shared/CommonEnums';

type UnitCell = { lane: number; depth: number };
type UnitCellSnapshot = (unitUid: string) => UnitCell | null;

/** 結算前記下所有存活單位的格座標；結算後查快照（死者也有格），快照沒有才退回即時查詢。 */
function snapshotUnitCells(context: BattleSkillExecutionContext): UnitCellSnapshot {
  const cells = new Map<string, UnitCell>();
  // 只有要送格子 hook 時才快照；精簡測試 context 的 getFactionUnits 可能不完整，失敗就退回即時查詢
  if (context?.emitGridVfx || context?.emitTacticHit) {
    try {
      for (const unit of [...context.getFactionUnits(Faction.Player), ...context.getFactionUnits(Faction.Enemy)]) {
        cells.set(unit.id, { lane: unit.lane, depth: unit.depth });
      }
    } catch {
      cells.clear();
    }
  }
  return (unitUid) => {
    const cell = cells.get(unitUid);
    if (cell) return cell;
    const live = context?.getUnit?.(unitUid);
    return live ? { lane: live.lane, depth: live.depth } : null;
  };
}

export class BattleSkillExecutor {
  constructor(private readonly resolvers: BattleSkillResolver[]) {}

  public execute(
    request: BattleSkillRequest,
    context: BattleSkillExecutionContext,
  ): SkillExecutionResult {
    const resolver = this.resolvers.find((candidate) => candidate.canResolve(request));
    if (!resolver) {
      return {
        requestId: `${request.ownerUid}:${request.battleSkillId}`,
        battleSkillId: request.battleSkillId,
        applied: false,
        blockedReason: 'no-resolver',
        deltas: [],
        battleLogLines: [`No resolver for ${request.battleSkillId}`],
      };
    }

    // 結算前快照全體單位座標：受影響者若被打死會從 state 移除，結算後 getUnit 會查不到，命中格就被丟掉（PROG-2-3141 奧義高亮 cells=0）
    const cellOf = snapshotUnitCells(context);
    const result = resolver.execute(request, context);
    // 只有套用成功才回報代號；被阻擋或未套用的施放回空清單（PROG-2-0772）
    if (result.applied) this.applyFireAttackAftermath(request.battleSkillId, result, context);
    if (result.applied) this.emitGridVfx(request.battleSkillId, result, context, cellOf);
    if (result.applied) this.emitTacticHit(request.battleSkillId, request.sourceType, result, context, cellOf);
    const moduleTags = result.applied ? moduleTagsOfSkill(resolveBattleSkillProfile(request.battleSkillId)) : [];
    return { ...result, moduleTags };
  }

  /** 火計／水計（PROG-2-9960 接線）：施放命中的每個格子送一次格子 hook，由 View 播 vfx-block 組合。 */
  private emitGridVfx(skillId: string, result: SkillExecutionResult, context: BattleSkillExecutionContext, cellOf: UnitCellSnapshot): void {
    if (!context.emitGridVfx) return;
    const kind = gridHookKindOfElement(tacticElementOfSkill(skillId, resolveBattleSkillProfile(skillId)?.tags));
    if (!kind) return;
    const seen = new Set<string>();
    for (const delta of result.deltas) {
      if (!delta.unitUid) continue;
      const cell = cellOf(delta.unitUid);
      if (!cell) continue;
      const key = `${cell.lane}:${cell.depth}`;
      if (seen.has(key)) continue;
      seen.add(key);
      context.emitGridVfx(kind, cell);
    }
  }

  /**
   * 戰法分組特效的命中格（PROG-2-10138）：非奧義且有歸類的戰法帶分組；奧義不帶分組（group 為 null）但仍送格子，供蓄力結束時的受影響反應使用。受影響單位所在格去重、截到上限後送給 View，
   * 蓄力結束時才在這些格播命中特效。沒歸類的戰法或沒有受影響單位不送（View 退回只在施放者身上播）。
   */
  private emitTacticHit(skillId: string, sourceType: SkillSourceType, result: SkillExecutionResult, context: BattleSkillExecutionContext, cellOf: UnitCellSnapshot): void {
    if (!context.emitTacticHit) return;
    // 奧義沒有分組特效，但仍要送受影響格子（group 為 null），讓蓄力結束時播既有受影響反應
    const ultimate = sourceType === SkillSourceType.Ultimate;
    const group = ultimate ? null : tacticVfxGroupOf(skillId);
    if (!group && !ultimate) return;
    const cells: { lane: number; depth: number }[] = [];
    for (const delta of result.deltas) {
      if (!delta.unitUid) continue;
      const cell = cellOf(delta.unitUid);
      if (cell) cells.push(cell);
    }
    context.emitTacticHit(skillId, group, capHitCells(cells));
  }

  /**
   * 火攻類戰法命中後（PROG-2-9726，使用者 11/22 裁決）：命中的敵方單位燃燒，並在其所在格留下火格。
   * 火攻類＝profile.tags 含 fire，或 burnOnHit。命中單位取 deltas 中有扣血或標記 fire: 的目標；
   * 火計連環／火神狩獵已自行放火格（hazardCross、push-fire），這裡不重複放。
   */
  private applyFireAttackAftermath(skillId: string, result: SkillExecutionResult, context: BattleSkillExecutionContext): void {
    const profile = resolveBattleSkillProfile(skillId);
    if (!profile || !(profile.burnOnHit || profile.tags?.includes(BURN_CONFIG.fireSkillTag))) return;
    const hitIds = new Set<string>();
    for (const delta of result.deltas) {
      if (!delta.unitUid) continue;
      if ((delta.deltaHp ?? 0) < 0 || delta.notes?.startsWith('fire:')) hitIds.add(delta.unitUid);
    }
    const ownsTile = !!profile.hazardCross || profile.effectKind === 'push-fire';
    for (const unitId of hitIds) {
      const unit = context.getUnit(unitId);
      if (!unit || unit.isDead()) continue;
      context.addUnitBurn?.(unit);
      if (!ownsTile) context.setTileHazard?.({ lane: unit.lane, depth: unit.depth }, FIRE_HAZARD_DAMAGE_PER_TURN);
    }
  }
}
