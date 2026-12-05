/**
 * 一般戰「結束回合」的部署閘門（純邏輯，不依賴 cc）。
 *
 * 場上沒有任何存活的我方單位時，不推進回合，改提示「請先部署」，避免玩家按了結束回合卻沒有任何反應。
 * 已有存活我方單位（含剛部署或仍在場上的武將）就照常推進，行為不變。
 * 防守戰另有 blockIfDefenseUndeployed 閘門，兩者並存、互不取代。
 */
export interface EndTurnUnitLike<F> {
    readonly faction: F;
    readonly currentHp: number;
}

export function endTurnNeedsDeploy<F>(units: Iterable<EndTurnUnitLike<F>>, playerFaction: F): boolean {
    for (const unit of units) {
        if (unit.faction === playerFaction && unit.currentHp > 0) return false;
    }
    return true;
}
