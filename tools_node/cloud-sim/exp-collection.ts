/** 第 5 項（戰鬥部分）：收藏庫兵種攻擊 +5%。成對比較不加／只加騎兵／五兵種全加／騎兵加倍（對照） */
import type { BattleSpec } from './battle-core';
import { matchup } from './exp-caps';
import { eliteHand, TROOPS } from './loadouts';
import type { Job } from './run';

const L: Record<string, Partial<BattleSpec>> = { 全騎: { troops: TROOPS.全騎 }, 混編: { troops: TROOPS.混編 }, 滿虎符: { troops: TROOPS.混編, tallies: eliteHand(true) } };
const B: Record<string, BattleSpec['troopAttackBonus']> = { 不加: undefined, '騎兵+5%': { cavalry: 0.05 }, '全兵種+5%': { all: 0.05 }, '騎兵+10%': { cavalry: 0.1 } };
export function jobs(n: number, seed: number): Job[] {
    const res: Job[] = [];
    for (const [ln, l] of Object.entries(L)) for (const [bn, b] of Object.entries(B)) for (let k = 0; k < n; k += 1) {
        res.push({ cell: `${ln}|${bn}`, spec: { ...matchup(k, seed), difficulty: 'hell', troopAttackBonus: b, ...l } as BattleSpec });
    }
    return res;
}
