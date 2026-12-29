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

/**
 * 結束回合第一次按是否要先出「再按一次」確認（PROG-2-12502 裁決）：
 * 有可做的事、且場上有存活我方單位才確認；沒派兵上場時第一次就直接結束（由 TurnFlowManager 跳紅字）。
 */
export function endTurnShouldConfirm<F>(hasPendingPlayerActions: boolean, units: Iterable<EndTurnUnitLike<F>>, playerFaction: F): boolean {
    if (!hasPendingPlayerActions) return false;
    return !endTurnNeedsDeploy(units, playerFaction);
}

export function endTurnNeedsDeploy<F>(units: Iterable<EndTurnUnitLike<F>>, playerFaction: F): boolean {
    for (const unit of units) {
        if (unit.faction === playerFaction && unit.currentHp > 0) return false;
    }
    return true;
}

/**
 * 規劃階段是否要常駐顯示「請先部署」提示：我方全滅、非自動代打、戰鬥未結束、回合沒有在推進中。
 * 只影響提示與按鈕回饋，不改 endTurnNeedsDeploy 的門檻。
 */
export function needDeployHintVisible<F>(
    units: Iterable<EndTurnUnitLike<F>>,
    playerFaction: F,
    state: { readonly autoPlay: boolean; readonly battleEnded: boolean; readonly advancing: boolean; readonly guideCardUp?: boolean },
): boolean {
    // 守城引導卡還在畫面上時讓位給卡片（issue 5462）；卡關掉後才常駐
    if (state.autoPlay || state.battleEnded || state.advancing || state.guideCardUp === true) return false;
    return endTurnNeedsDeploy(units, playerFaction);
}
