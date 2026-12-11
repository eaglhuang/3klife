// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §13 卡 9、實作卡 PROG-2-11494
/**
 * BattleVictoryFacts — 把戰場結束時既有的統計組成 VictoryBattleResult（純函式，不依賴 cc）。
 *
 * 呼叫端（BattleUIBridge）只傳已讀到的事實；讀不到的欄位保持缺值，對應星數條件視為未達成（不猜、不補）。
 * 目前沒有可靠來源的欄位：戰損率（戰場會移除陣亡兵，結束時無總兵數）、城池奪取、討伐／入侵、戰鬥等級（一律 1 級）。
 */
import type { VictoryBattleResult, VictoryOutcome } from './BattleVictoryRewards';

export interface BattleVictoryFactsInput {
    outcome: VictoryOutcome;
    /** 主將 id；沒有就沒有出戰武將 */
    commanderId?: string;
    commanderAlive: boolean;
    /** 戰場回合（1 起算）與回合上限；上限缺值時第 3 星不可得 */
    turn: number;
    turnLimit?: number | null;
    /** 斬敵將次數（名聲 +20 每次） */
    enemyCommandersSlain: number;
    /** 首功武將 id（呼叫端把戰報首功名對回武將 id）；沒有則不加首功 */
    mvpGeneralId?: string;
    /** 戰損率 0～1；呼叫端沒有可靠來源時不傳，第 2 星不可得 */
    lostTroopsRate?: number;
    cityCaptured?: boolean;
    bossOrInvasionWin?: boolean;
    /** 戰鬥等級；目前沒有欄位來源，呼叫端傳 1 */
    commanderLevel?: number;
}

/** 組出勝利結算純函式要讀的 VictoryBattleResult；數值全部夾在合理範圍內 */
export function buildVictoryBattleResult(input: BattleVictoryFactsInput): VictoryBattleResult {
    const level = input.commanderLevel && input.commanderLevel > 0 ? Math.floor(input.commanderLevel) : 1;
    const participants = input.commanderId
        ? [{ generalId: input.commanderId, role: 'commander' as const, level, expInLevel: 0 }]
        : [];
    const hasLimit = typeof input.turnLimit === 'number' && input.turnLimit > 0;
    const roundsUsedRatio = hasLimit
        ? Math.min(1, Math.max(0, input.turn / (input.turnLimit as number)))
        : undefined;
    const lostRate = typeof input.lostTroopsRate === 'number' && Number.isFinite(input.lostTroopsRate)
        ? Math.min(1, Math.max(0, input.lostTroopsRate))
        : undefined;
    return {
        outcome: input.outcome,
        participants,
        mvpGeneralId: input.mvpGeneralId,
        ourAvgLevel: level,
        enemyAvgLevel: level,
        lostTroopsRate: lostRate,
        commanderAlive: input.commanderAlive,
        roundsUsedRatio,
        generalsFallen: input.commanderAlive ? 0 : 1,
        enemyCommandersSlain: Math.max(0, Math.floor(input.enemyCommandersSlain)),
        cityCaptured: input.cityCaptured === true,
        bossOrInvasionWin: input.bossOrInvasionWin === true,
    };
}
