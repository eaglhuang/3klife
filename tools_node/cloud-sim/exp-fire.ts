/** 長板坡、博望坡：敵方火攻沒識破（fire）對 識破（現況），府 1（3000）與府 5（4200） */
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';

export function jobs(n: number, seed: number): Job[] {
    const list = (readJson('data/encounters') as any).encounters; const res: Job[] = [];
    for (const id of ['encounter-002', 'theme-ambush-bowang']) {
        const e = list.find((x: any) => x.id === id);
        for (const t of ['全步', '全騎', '全弓', '全盾', '全槍', '混編']) for (const cap of [3000, 4200]) for (const fire of [false, true]) for (let k = 0; k < n; k += 1) {
            res.push({ cell: `${id}|${t}|${cap}|${fire ? 'fire' : 'seen'}`, spec: { seed: seed + k, player: e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, fire, troops: TROOPS[t] } as BattleSpec });
        }
    }
    return res;
}
