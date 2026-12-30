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
    /** 挑路方式：laneScore＝§5.11 公式（預設，使用者 12/12 本人確認）；fewestPlayer＝我方最少的路（保守備案） */
    readonly lanePick: 'fewestPlayer' | 'laneScore';
    readonly laneWeights: { readonly pressure: number; readonly gap: number; readonly danger: number };
}

/** §5.11 算分所需的各路事實（0～1），與武將個性（0～100，缺值 50） */
export interface AllyLaneFacts {
    /** 該路敵方兵力占全場敵方的比例 */
    readonly pressure: number;
    /** 該路我方兵力相對短缺的程度 */
    readonly gap: number;
    /** 該路出現敵方主將（或相剋兵種）的程度 */
    readonly danger: number;
}
/** 戰後結算要用的盟軍識別（邀請成功、開戰 commit 後由入口參數帶進戰場） */
export interface AllyAidRef { readonly battleId: string; readonly nationId: string; readonly generalId: string; readonly enemyNationId?: string }
export interface AllyPersona { readonly aggression?: number; readonly honor?: number; readonly caution?: number }

/** §5.11 laneScore；個性缺值取 50 */
export function allyLaneScore(facts: AllyLaneFacts, persona: AllyPersona, weights: AllyAidBattleTuning['laneWeights']): number {
    const aggression = persona.aggression ?? 50, honor = persona.honor ?? 50, caution = persona.caution ?? 50;
    return weights.pressure * facts.pressure * (0.5 + aggression / 100)
        + weights.gap * facts.gap * (0.5 + honor / 100)
        - weights.danger * facts.danger * (caution / 100);
}

/** 依 §5.11 挑一路：取最高分，同分取離中路近者（再同分取小路號）；開放路為空回 null */
export function pickLaneByScore(
    openLanes: readonly number[],
    factsByLane: readonly AllyLaneFacts[],
    persona: AllyPersona,
    weights: AllyAidBattleTuning['laneWeights'],
    laneCount: number,
): number | null {
    if (openLanes.length === 0) return null;
    const mid = (laneCount - 1) / 2;
    const zero: AllyLaneFacts = { pressure: 0, gap: 0, danger: 0 };
    let best = openLanes[0], bestScore = -Infinity;
    for (const lane of openLanes) {
        const score = allyLaneScore(factsByLane[lane] ?? zero, persona, weights);
        const better = score > bestScore + 1e-9
            || (Math.abs(score - bestScore) <= 1e-9 && (Math.abs(lane - mid) < Math.abs(best - mid) || (Math.abs(lane - mid) === Math.abs(best - mid) && lane < best)));
        if (better) { best = lane; bestScore = score; }
    }
    return best;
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
