/** 軍隊成長：主線六關 × 出兵種類 × 城市兵源上限（3000＋每級 300 或 500），正式開戰流程 */
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';

export const CAPS = [3000, 3300, 3600, 3900, 4200, 3500, 4000, 4500, 5000];
export const STAGES = ['encounter-001', 'encounter-002', 'theme-canyon-wakou', 'theme-flood-fancheng', 'theme-night-ruxu', 'theme-ambush-bowang'];
export function jobs(n: number, seed: number): Job[] {
    const list = (readJson('data/encounters') as any).encounters; const res: Job[] = [];
    for (const id of STAGES) {
        const e = list.find((x: any) => x.id === id);
        for (const t of ['全步', '全騎', '全弓', '全盾', '全槍', '混編']) for (const cap of (process.env.CAPS ? process.env.CAPS.split(',').map(Number) : CAPS)) for (let k = 0; k < n; k += 1) {
            res.push({ cell: `${id}|${t}|${cap}`, spec: { seed: seed + k, player: e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, judge: process.env.NOJUDGE !== '1', troops: TROOPS[t] } as BattleSpec });
        }
    }
    return res;
}
