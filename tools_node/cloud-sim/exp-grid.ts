/** 代打出陣參數掃描（真程式）。VS＝逗號分隔的 s<快輸%>c<折損%>t<保底回合,0=無>；off＝現行 */
import { SCEN } from './exp-deploy';
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';
export function jobs(n: number, seed: number): Job[] {
    const list = (readJson('data/encounters') as any).encounters; const res: Job[] = [];
    const VS = (process.env.VS ?? 'off').split(',');
    for (const [name, id, cap, hard] of SCEN) {
        const e = list.find((x: any) => x.id === id);
        const m = name.includes('博望') && name !== '博望府5' ? Number(process.env.BIG ?? 1000) : n;
        for (const v of VS) for (let k = 0; k < m; k += 1) {
            const g = /^s(\d+)c(\d+)t(\d+)(?:k(\d))?(?:m(\d+))?(?:p(\d))?(?:q(\d))?$/.exec(v); const on = !!g;
            res.push({ cell: `${name}|${v}`, spec: { seed: seed + k, player: e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, hard, real: { deployCost: on, leadStats: on }, share: g ? Number(g[1]) / 100 : undefined, clash: g ? Number(g[2]) / 100 : undefined, force: g && Number(g[3]) ? Number(g[3]) : undefined, keep: g?.[4] ? Number(g[4]) : undefined, after: g?.[5] ? Number(g[5]) : undefined, press: g?.[6] ? Number(g[6]) : undefined, pressN: g?.[7] ? Number(g[7]) : undefined, troops: TROOPS['混編'] } as BattleSpec });
        }
    }
    return res;
}
