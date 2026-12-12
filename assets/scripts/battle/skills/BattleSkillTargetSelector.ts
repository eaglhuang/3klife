// @spec-source → 戰法系統.md (doc_spec_0038)；PROG-2-1429 依建檔紀錄補標出處
import { Faction } from '../../core/config/Constants';
import { TroopUnit } from '../../core/models/TroopUnit';
import { BattleSkillTargetMode, type BattleSkillRequest } from '../../shared/SkillRuntimeContract';
import type { BattleSkillExecutionContext } from './BattleSkillResolver';
import type { BattleSkillProfile } from './BattleSkillProfiles';

export interface BattleSkillCellRef {
  lane: number;
  depth: number;
}

export class BattleSkillTargetSelector {
  public selectTargets(
    request: BattleSkillRequest,
    profile: BattleSkillProfile,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    const casterFaction = this.resolveCasterFaction(request);

    switch (profile.targetMode) {
      case BattleSkillTargetMode.Self:
        return this.selectSelfTargets(request, casterFaction, context);
      case BattleSkillTargetMode.AllySingle:
        return this.selectAllySingleTarget(request, casterFaction, context);
      case BattleSkillTargetMode.AllyAll:
        return context.getFactionUnits(casterFaction);
      case BattleSkillTargetMode.EnemyAll:
        return profile.enemyRearRowOnly
          ? this.rearmostRow(context.getOpposingUnits(casterFaction), casterFaction)
          : context.getOpposingUnits(casterFaction);
      case BattleSkillTargetMode.EnemySingle:
        return this.selectEnemySingleTarget(request, casterFaction, context, profile);
      case BattleSkillTargetMode.Line:
        return this.selectAutoLineTargets(request, casterFaction, profile, context);
      case BattleSkillTargetMode.Fan:
        return this.selectAutoFanTargets(request, casterFaction, profile, context);
      case BattleSkillTargetMode.Tile:
        return this.selectTileTargets(request, casterFaction, context);
      case BattleSkillTargetMode.Area:
        return this.selectAreaTargets(request, casterFaction, profile, context);
      case BattleSkillTargetMode.AdjacentTiles:
        return this.selectAdjacentTileTargets(request, casterFaction, profile, context);
      default:
        return [];
    }
  }

  /**
   * 放招前預覽（唯讀）：回傳「照這個 request 現在施放」會命中的格子，與 selectTargets 同一套判定。
   * 範圍型（九宮格／鄰格）回範圍內全部棋盤格（含空格，畫命中圈）；其餘模式回命中單位所在格。
   * request 沒指定游標格／單位時，單點與範圍型回空陣列（還沒瞄準就不亮格）。
   */
  public selectPreviewCells(
    request: BattleSkillRequest,
    profile: BattleSkillProfile,
    context: BattleSkillExecutionContext,
  ): BattleSkillCellRef[] {
    const mode = profile.targetMode;
    const aimed = !!request.targetUnitUid || !!this.parseTileId(request.targetTileId);
    const needsAim = mode === BattleSkillTargetMode.EnemySingle
      || mode === BattleSkillTargetMode.Line
      || mode === BattleSkillTargetMode.Fan
      || mode === BattleSkillTargetMode.Tile
      || mode === BattleSkillTargetMode.Area
      || mode === BattleSkillTargetMode.AdjacentTiles;
    if (needsAim && !aimed) return [];

    if (mode === BattleSkillTargetMode.Area || mode === BattleSkillTargetMode.AdjacentTiles) {
      const tile = this.parseTileId(request.targetTileId);
      if (tile) {
        const radius = profile.areaRadius ?? 1;
        const excludeCenter = mode === BattleSkillTargetMode.AdjacentTiles && (profile.excludeCenter ?? true);
        return context.getBoardCells().filter((cell) => {
          const laneDelta = Math.abs(cell.lane - tile.lane);
          const depthDelta = Math.abs(cell.depth - tile.depth);
          if (Math.max(laneDelta, depthDelta) > radius) return false;
          return !(excludeCenter && laneDelta === 0 && depthDelta === 0);
        });
      }
    }
    if (mode === BattleSkillTargetMode.Tile) {
      const tile = this.parseTileId(request.targetTileId);
      if (tile) return context.getBoardCells().filter((cell) => cell.lane === tile.lane && cell.depth === tile.depth);
    }

    return this.selectTargets(request, profile, context).map((unit) => ({ lane: unit.lane, depth: unit.depth }));
  }

  /**
   * 只留離施放方最遠的那一排。玩家從 depth 0 往上打，所以敵方最後排是 depth 最大的那排；敵方施放時相反。
   * 取「有活著的敵軍的最遠一排」而不是棋盤固定的最後一排，免得那排剛好沒人時整招落空。
   */
  private rearmostRow(units: TroopUnit[], casterFaction: Faction): TroopUnit[] {
    const alive = units.filter((unit) => !unit.isDead());
    if (!alive.length) return [];
    const depths = alive.map((unit) => unit.depth);
    const rear = casterFaction === Faction.Player ? Math.max(...depths) : Math.min(...depths);
    return alive.filter((unit) => unit.depth === rear);
  }

  private selectSelfTargets(
    request: BattleSkillRequest,
    casterFaction: Faction,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    if (request.targetUnitUid) {
      const explicitUnit = context.getUnit(request.targetUnitUid);
      if (explicitUnit && explicitUnit.faction === casterFaction && !explicitUnit.isDead()) {
        return [explicitUnit];
      }
    }

    const allies = context.getFactionUnits(casterFaction);
    return allies.length ? [allies[0]] : [];
  }

  private selectAllySingleTarget(
    request: BattleSkillRequest,
    casterFaction: Faction,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    if (request.targetUnitUid) {
      const explicitUnit = context.getUnit(request.targetUnitUid);
      if (explicitUnit && explicitUnit.faction === casterFaction && !explicitUnit.isDead()) {
        return [explicitUnit];
      }
    }

    const allies = [...context.getFactionUnits(casterFaction)].sort((left, right) => {
      if (left.depth !== right.depth) {
        return casterFaction === Faction.Player
          ? right.depth - left.depth
          : left.depth - right.depth;
      }
      if (left.lane !== right.lane) {
        return left.lane - right.lane;
      }
      return left.id.localeCompare(right.id);
    });

    return allies.length ? [allies[0]] : [];
  }

  private resolveAnchorTarget(
    request: BattleSkillRequest,
    casterFaction: Faction,
    context: BattleSkillExecutionContext,
    maxRange: number | null = null,
  ): TroopUnit | null {
    if (request.targetUnitUid) {
      const explicitTarget = context.getUnit(request.targetUnitUid);
      if (explicitTarget && explicitTarget.faction !== casterFaction && !explicitTarget.isDead()) {
        return explicitTarget;
      }
    }

    let enemies = context.getOpposingUnits(casterFaction);
    if (maxRange !== null) {
      // 射程內才算目標：距離 = 格距（同排 lane 差 + depth 差）；施放者位置拿不到時不擋
      const caster = context.getCasterCell?.(casterFaction) ?? null;
      if (caster) {
        enemies = enemies.filter((enemy) => Math.abs(enemy.lane - caster.lane) + Math.abs(enemy.depth - caster.depth) <= maxRange);
      }
    }
    if (!enemies.length) {
      return null;
    }

    const ordered = [...enemies].sort((left, right) => {
      if (casterFaction === Faction.Player) {
        if (left.depth !== right.depth) {
          return left.depth - right.depth;
        }
      } else if (left.depth !== right.depth) {
        return right.depth - left.depth;
      }

      if (left.lane !== right.lane) {
        return left.lane - right.lane;
      }

      return left.id.localeCompare(right.id);
    });
    return ordered[0] ?? null;
  }

  private selectEnemySingleTarget(
    request: BattleSkillRequest,
    casterFaction: Faction,
    context: BattleSkillExecutionContext,
    profile: BattleSkillProfile,
  ): TroopUnit[] {
    const anchor = this.resolveAnchorTarget(request, casterFaction, context, this.skillRangeOf(profile, casterFaction, context));
    return anchor ? [anchor] : [];
  }

  /**
   * 技能射程（G-1 百步穿楊）：施放者部隊的攻擊射程 ＋ rangeBonus。
   * 沒有 rangeBonus、或拿不到施放者部隊位置時回傳 null（不限射程，維持原本行為）。
   */
  private skillRangeOf(
    profile: BattleSkillProfile,
    casterFaction: Faction,
    context: BattleSkillExecutionContext,
  ): number | null {
    // 林地 D 視野受限（PROG-2-0789）：施放者有射程上限時，技能射程不超過上限（即使技能沒有 rangeBonus）
    const cap = context.getCasterRangeCap?.(casterFaction) ?? null;
    if (!profile.rangeBonus || !context.getCasterCell || !context.getCasterUnitId || !context.getUnit) return cap;
    const casterUnitId = context.getCasterUnitId(casterFaction);
    const casterUnit = casterUnitId ? context.getUnit(casterUnitId) : null;
    if (!casterUnit) return cap;
    const range = casterUnit.attackRange + profile.rangeBonus;
    return cap === null ? range : Math.min(range, cap);
  }

  private selectAutoLineTargets(
    request: BattleSkillRequest,
    casterFaction: Faction,
    profile: BattleSkillProfile,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    const explicitAnchor = this.resolveExplicitTarget(request, casterFaction, context);
    if (explicitAnchor) {
      return this.selectLineTargets(explicitAnchor, casterFaction, profile, context);
    }

    return this.selectBestAnchoredTargets(
      context.getOpposingUnits(casterFaction),
      (anchor) => this.selectLineTargets(anchor, casterFaction, profile, context),
      casterFaction,
    );
  }

  private selectAutoFanTargets(
    request: BattleSkillRequest,
    casterFaction: Faction,
    profile: BattleSkillProfile,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    const explicitAnchor = this.resolveExplicitTarget(request, casterFaction, context);
    if (explicitAnchor) {
      return this.selectFanTargets(explicitAnchor, casterFaction, profile, context);
    }

    return this.selectBestAnchoredTargets(
      context.getOpposingUnits(casterFaction),
      (anchor) => this.selectFanTargets(anchor, casterFaction, profile, context),
      casterFaction,
    );
  }

  private selectLineTargets(
    anchor: TroopUnit,
    casterFaction: Faction,
    profile: BattleSkillProfile,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    const targets = context
      .getOpposingUnits(casterFaction)
      .filter((unit) => unit.lane === anchor.lane)
      .filter((unit) => casterFaction === Faction.Player
        ? unit.depth >= anchor.depth
        : unit.depth <= anchor.depth)
      .sort((left, right) => casterFaction === Faction.Player
        ? left.depth - right.depth
        : right.depth - left.depth);

    return targets.slice(0, profile.lineLength ?? profile.maxTargets ?? targets.length);
  }

  private selectFanTargets(
    anchor: TroopUnit,
    casterFaction: Faction,
    profile: BattleSkillProfile,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    const fanDepth = profile.fanDepth ?? 2;
    const fanHalfWidth = profile.fanHalfWidth ?? 1;

    const targets = context
      .getOpposingUnits(casterFaction)
      .filter((unit) => {
        const depthDelta = casterFaction === Faction.Player
          ? unit.depth - anchor.depth
          : anchor.depth - unit.depth;
        if (depthDelta < 0 || depthDelta >= fanDepth) {
          return false;
        }

        const laneDelta = Math.abs(unit.lane - anchor.lane);
        const allowedWidth = depthDelta === 0 ? 0 : Math.min(fanHalfWidth, depthDelta);
        return laneDelta <= allowedWidth;
      })
      .sort((left, right) => {
        const leftDepthDelta = casterFaction === Faction.Player
          ? left.depth - anchor.depth
          : anchor.depth - left.depth;
        const rightDepthDelta = casterFaction === Faction.Player
          ? right.depth - anchor.depth
          : anchor.depth - right.depth;
        if (leftDepthDelta !== rightDepthDelta) {
          return leftDepthDelta - rightDepthDelta;
        }

        const leftLaneDelta = Math.abs(left.lane - anchor.lane);
        const rightLaneDelta = Math.abs(right.lane - anchor.lane);
        if (leftLaneDelta !== rightLaneDelta) {
          return leftLaneDelta - rightLaneDelta;
        }

        if (left.lane !== right.lane) {
          return left.lane - right.lane;
        }

        return left.id.localeCompare(right.id);
      });

    return targets.slice(0, profile.maxTargets ?? targets.length);
  }

  private selectTileTargets(
    request: BattleSkillRequest,
    casterFaction: Faction,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    const tile = this.resolveTileTarget(request, casterFaction, context);
    if (!tile) {
      return [];
    }

    return context
      .getOpposingUnits(casterFaction)
      .filter((unit) => unit.lane === tile.lane && unit.depth === tile.depth)
      .slice(0, 1);
  }

  private selectAreaTargets(
    request: BattleSkillRequest,
    casterFaction: Faction,
    profile: BattleSkillProfile,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    const tile = this.resolveTileAnchor(
      request,
      casterFaction,
      context,
      (candidate) => this.getUnitsInTileRadius(candidate, casterFaction, profile.areaRadius ?? 1, false, context),
    );
    if (!tile) {
      return [];
    }

    return this.getUnitsInTileRadius(tile, casterFaction, profile.areaRadius ?? 1, false, context)
      .slice(0, profile.maxTargets ?? Number.MAX_SAFE_INTEGER);
  }

  private selectAdjacentTileTargets(
    request: BattleSkillRequest,
    casterFaction: Faction,
    profile: BattleSkillProfile,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    const tile = this.resolveTileAnchor(
      request,
      casterFaction,
      context,
      (candidate) => this.getUnitsInTileRadius(
        candidate,
        casterFaction,
        profile.areaRadius ?? 1,
        profile.excludeCenter ?? true,
        context,
      ),
    );
    if (!tile) {
      return [];
    }

    return this.getUnitsInTileRadius(
      tile,
      casterFaction,
      profile.areaRadius ?? 1,
      profile.excludeCenter ?? true,
      context,
    ).slice(0, profile.maxTargets ?? Number.MAX_SAFE_INTEGER);
  }

  private getUnitsInTileRadius(
    tile: BattleSkillCellRef,
    casterFaction: Faction,
    radius: number,
    excludeCenter: boolean,
    context: BattleSkillExecutionContext,
  ): TroopUnit[] {
    return context
      .getOpposingUnits(casterFaction)
      .filter((unit) => {
        const laneDelta = Math.abs(unit.lane - tile.lane);
        const depthDelta = Math.abs(unit.depth - tile.depth);
        const inRadius = Math.max(laneDelta, depthDelta) <= radius;
        if (!inRadius) {
          return false;
        }
        if (excludeCenter && laneDelta === 0 && depthDelta === 0) {
          return false;
        }
        return true;
      })
      .sort((left, right) => {
        const leftDistance = this.getChebyshevDistance(tile, left.lane, left.depth);
        const rightDistance = this.getChebyshevDistance(tile, right.lane, right.depth);
        if (leftDistance !== rightDistance) {
          return leftDistance - rightDistance;
        }
        if (left.lane !== right.lane) {
          return left.lane - right.lane;
        }
        if (left.depth !== right.depth) {
          return left.depth - right.depth;
        }
        return left.id.localeCompare(right.id);
      });
  }

  private resolveExplicitTarget(
    request: BattleSkillRequest,
    casterFaction: Faction,
    context: BattleSkillExecutionContext,
  ): TroopUnit | null {
    if (!request.targetUnitUid) {
      return null;
    }

    const explicitTarget = context.getUnit(request.targetUnitUid);
    if (explicitTarget && explicitTarget.faction !== casterFaction && !explicitTarget.isDead()) {
      return explicitTarget;
    }

    return null;
  }

  private selectBestAnchoredTargets(
    candidates: TroopUnit[],
    resolver: (anchor: TroopUnit) => TroopUnit[],
    casterFaction: Faction,
  ): TroopUnit[] {
    let bestAnchor: TroopUnit | null = null;
    let bestTargets: TroopUnit[] = [];

    for (const candidate of candidates) {
      const targets = resolver(candidate);
      if (!targets.length) {
        continue;
      }

      if (!bestAnchor || this.isBetterTargetSet(targets, candidate, bestTargets, bestAnchor, casterFaction)) {
        bestAnchor = candidate;
        bestTargets = targets;
      }
    }

    return bestTargets;
  }

  private isBetterTargetSet(
    nextTargets: TroopUnit[],
    nextAnchor: TroopUnit,
    bestTargets: TroopUnit[],
    bestAnchor: TroopUnit,
    casterFaction: Faction,
  ): boolean {
    if (nextTargets.length !== bestTargets.length) {
      return nextTargets.length > bestTargets.length;
    }

    return this.compareTargetPriority(nextAnchor, bestAnchor, casterFaction) < 0;
  }

  private resolveTileTarget(
    request: BattleSkillRequest,
    casterFaction: Faction,
    context: BattleSkillExecutionContext,
  ): BattleSkillCellRef | null {
    const explicitTile = this.parseTileId(request.targetTileId);
    if (explicitTile) {
      return explicitTile;
    }

    const anchor = this.resolveAnchorTarget(request, casterFaction, context);
    return anchor ? { lane: anchor.lane, depth: anchor.depth } : null;
  }

  private resolveTileAnchor(
    request: BattleSkillRequest,
    casterFaction: Faction,
    context: BattleSkillExecutionContext,
    resolver: (candidate: BattleSkillCellRef) => TroopUnit[],
  ): BattleSkillCellRef | null {
    const explicitTile = this.parseTileId(request.targetTileId);
    if (explicitTile) {
      return explicitTile;
    }

    let bestTile: BattleSkillCellRef | null = null;
    let bestTargets: TroopUnit[] = [];
    for (const candidate of context.getBoardCells()) {
      const targets = resolver(candidate);
      if (!targets.length) {
        continue;
      }

      if (!bestTile || this.isBetterTileTargetSet(targets, candidate, bestTargets, bestTile, casterFaction)) {
        bestTile = candidate;
        bestTargets = targets;
      }
    }

    return bestTile;
  }

  private isBetterTileTargetSet(
    nextTargets: TroopUnit[],
    nextTile: BattleSkillCellRef,
    bestTargets: TroopUnit[],
    bestTile: BattleSkillCellRef,
    casterFaction: Faction,
  ): boolean {
    if (nextTargets.length !== bestTargets.length) {
      return nextTargets.length > bestTargets.length;
    }

    return this.compareTilePriority(nextTile, bestTile, casterFaction) < 0;
  }

  private compareTargetPriority(left: TroopUnit, right: TroopUnit, casterFaction: Faction): number {
    const frontDiff = this.getFrontPriority(casterFaction, left.depth) - this.getFrontPriority(casterFaction, right.depth);
    if (frontDiff !== 0) {
      return frontDiff;
    }

    if (left.currentHp !== right.currentHp) {
      return left.currentHp - right.currentHp;
    }

    if (left.lane !== right.lane) {
      return left.lane - right.lane;
    }

    return left.id.localeCompare(right.id);
  }

  private compareTilePriority(left: BattleSkillCellRef, right: BattleSkillCellRef, casterFaction: Faction): number {
    const frontDiff = this.getFrontPriority(casterFaction, left.depth) - this.getFrontPriority(casterFaction, right.depth);
    if (frontDiff !== 0) {
      return frontDiff;
    }

    if (left.lane !== right.lane) {
      return left.lane - right.lane;
    }

    return left.depth - right.depth;
  }

  private getFrontPriority(casterFaction: Faction, depth: number): number {
    return casterFaction === Faction.Player ? depth : -depth;
  }

  private getChebyshevDistance(tile: BattleSkillCellRef, lane: number, depth: number): number {
    return Math.max(Math.abs(lane - tile.lane), Math.abs(depth - tile.depth));
  }

  private parseTileId(tileId?: string | null): BattleSkillCellRef | null {
    if (!tileId) {
      return null;
    }

    const [laneRaw, depthRaw] = tileId.split(',');
    const lane = Number(laneRaw);
    const depth = Number(depthRaw);
    if (!Number.isInteger(lane) || !Number.isInteger(depth)) {
      return null;
    }

    return { lane, depth };
  }

  private resolveCasterFaction(request: BattleSkillRequest): Faction {
    return request.ownerUid === Faction.Enemy ? Faction.Enemy : Faction.Player;
  }
}
