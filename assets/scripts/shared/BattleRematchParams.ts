/**
 * BattleRematchParams — 戰場「再戰一次」的雙方武將解析（純邏輯，不依賴 cc）。
 *
 * 首次開戰以入口參數 battleParams 為準（BattleScene.ts 的 battleParams.playerGeneralId／enemyGeneralId）；
 * 再戰必須沿用同一份，不能退回關卡預設。否則主將會變成關卡預設（例如張飛），
 * 出征名冊對不上 resolveBattleSortieInput，軍勢（出征兵）就消失（PROG-2-10490 修）。
 *
 * 關卡資料（encounter）只在入口參數缺欄位時當後備；最後才用通用預設。
 */

export interface RematchGeneralSource {
    readonly playerGeneralId?: string | null;
    readonly enemyGeneralId?: string | null;
}

export interface RematchGeneralIds {
    readonly playerGeneralId: string;
    readonly enemyGeneralId: string;
}

export const REMATCH_FALLBACK_PLAYER_GENERAL_ID = 'zhang-fei';
export const REMATCH_FALLBACK_ENEMY_GENERAL_ID = 'lu-bu';

function pick(value: string | null | undefined): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null;
}

/** 再戰雙方武將：入口參數 → 關卡 → 通用預設 */
export function resolveRematchGeneralIds(
    battleParams: RematchGeneralSource | null | undefined,
    encounter: RematchGeneralSource | null | undefined,
): RematchGeneralIds {
    return {
        playerGeneralId: pick(battleParams?.playerGeneralId)
            ?? pick(encounter?.playerGeneralId)
            ?? REMATCH_FALLBACK_PLAYER_GENERAL_ID,
        enemyGeneralId: pick(battleParams?.enemyGeneralId)
            ?? pick(encounter?.enemyGeneralId)
            ?? REMATCH_FALLBACK_ENEMY_GENERAL_ID,
    };
}
