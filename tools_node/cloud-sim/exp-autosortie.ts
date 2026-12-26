/** 代打派兵不變，只改主將出陣時機：能出就出（rush）／第 4 回合起能出就出（lock4） */
import { SCEN } from './exp-deploy';
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';
export function jobs(n: number, seed: number): Job[] {
    const list = (readJson('data/encounters') as any).encounters; const res: Job[] = [];
    for (const [name, id, cap, hard] of SCEN) {
        const e = list.find((x: any) => x.id === id);
        for (const v of ['base', 'A', 'B', 'AB']) for (const lock of [1, 4]) for (let k = 0; k < n; k += 1) {
            res.push({ cell: `${name}|${v}|lock${lock}`, spec: { seed: seed + k, player: e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, hard, econ: v.includes('A'), lead: v.includes('B'), mode: 'auto', rush: true, lock, troops: TROOPS['混編'] } as BattleSpec });
        }
    }
    return res;
}
