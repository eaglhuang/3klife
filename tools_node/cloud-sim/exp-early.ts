/** 出陣代價 A 案：主將在場時每回合出兵上限 −N。VS＝<打法><N>：e＝手動第 1 回合出、l＝手動照代打時機出、a＝代打（快輸 0.56）；off＝現行（旗標關） */
import { SCEN } from './exp-deploy';
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';
export function jobs(n: number, seed: number): Job[] {
    const list = (readJson('data/encounters') as any).encounters; const res: Job[] = [];
    const VS = (process.env.VS ?? 'e0,l0,e2,l2,a0,a2').split(',');
    for (const [name, id, cap, hard] of SCEN) {
        const e = list.find((x: any) => x.id === id);
        for (const v of VS) for (let k = 0; k < n; k += 1) {
            const g = /^(off)?([ela])(\d)$/.exec(v)!; const on = !g[1];
            res.push({ cell: `${name}|${v}`, spec: { seed: seed + k, player: e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, hard, real: { deployCost: on, leadStats: on }, dlim: Number(g[3]) || undefined, manual: g[2] === 'a' ? undefined : 'plain', early: g[2] === 'e', share: g[2] === 'a' && on ? 0.56 : undefined, troops: TROOPS['混編'] } as BattleSpec });
        }
    }
    return res;
}
