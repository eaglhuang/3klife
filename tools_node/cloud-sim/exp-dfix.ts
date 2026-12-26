/** 代打修法（出陣時機規則不變）：reserve＝留一個出兵口給主將／first＝先出主將再派兵 */
import { SCEN } from './exp-deploy';
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';
export function jobs(n: number, seed: number): Job[] {
    const list = (readJson('data/encounters') as any).encounters; const res: Job[] = [];
    for (const [name, id, cap, hard] of SCEN) {
        const e = list.find((x: any) => x.id === id);
        for (const v of (process.env.VS ?? 'base,A,B,AB').split(',')) for (const dfix of (process.env.DFIX ?? 'none,reserve,first').split(',')) for (let k = 0; k < n; k += 1) {
            res.push({ cell: `${name}|${v}|${dfix}`, spec: { seed: seed + k, player: e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, hard, econ: v.includes('A'), lead: v.includes('B'), mode: 'auto', dfix: dfix === 'none' ? undefined : dfix, troops: TROOPS['混編'] } as BattleSpec });
        }
    }
    return res;
}
