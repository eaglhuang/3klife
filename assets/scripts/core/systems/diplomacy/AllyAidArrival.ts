/**
 * AllyAidArrival — 盟軍援軍戰場到場（純邏輯，不依賴 cc）
 *
 * PROG-2-12167（規格 §14.1、§5.11）：
 *   - 第 N 回合（預設 2）自動到場，只到一次；全自動作戰，不佔部署點數與卡組槽。
 *   - 挑路：先走我方部隊最少的路（保守版，不碰五路對撞規則）；同數取亂數。
 *   - 戰場端只回報事實（到場與否、存活），勝負與冷卻由 AllyAidFlow.settleAid 結算。
 * 數值全來自 ally-aid-battle-tuning.json（暫定，待裁決）。
 */
import tuningJson from '../../../../resources/data/world-stage/ally-aid-battle-tuning.json';
import { pickDefenseReinforceLane } from '../DefenseBattle';
import type { AidAllyStatus } from './AllyAidFlow';

export interface AllyAidBattleTuning {
    readonly version: number;
    readonly arrivalTurn: number;
    readonly squadSize: number;
    readonly militia: boolean;
}

export function loadAllyAidBattleTuning(): AllyAidBattleTuning {
    return tuningJson as AllyAidBattleTuning;
}

/** 到場時機：回合數（1 起算）達到到場回合、且還沒到過。 */
export function isAllyArrivalDue(turn: number, arrived: boolean, tuning: AllyAidBattleTuning): boolean {
    return !arrived && turn >= tuning.arrivalTurn;
}

/**
 * 替援軍每一隊挑一路：逐隊挑我方最少的開放路，挑完該路計數 +1，讓三隊盡量分散。
 * 開放路不夠時，回傳的路數少於 squadSize。
 */
export function pickAllyArrivalLanes(
    openLanes: readonly number[],
    playerCountByLane: readonly number[],
    squadSize: number,
    random: () => number,
): number[] {
    const counts = [...playerCountByLane];
    const open = [...openLanes];
    const picked: number[] = [];
    for (let i = 0; i < squadSize; i++) {
        const lane = pickDefenseReinforceLane(open, counts, random);
        if (lane === null) break;
        picked.push(lane);
        counts[lane] = (counts[lane] ?? 0) + 1;
        open.splice(open.indexOf(lane), 1);
    }
    return picked;
}

/** 戰場事實 → 結算用的盟軍狀態：沒到場或有人活著是 intact；到場後全數陣亡是 defeated（受傷休養，不寫死亡）。 */
export function allyAidStatusFromUnits(deployed: boolean, aliveCount: number): AidAllyStatus {
    if (!deployed) return 'intact';
    return aliveCount > 0 ? 'intact' : 'defeated';
}
