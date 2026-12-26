/** 真程式（基本兵種補丁）代打過關線：off＝旗標全關（現行）、on＝兩旗標開、on52＝開＋快輸門檻 0.52（補丁未併時用模擬覆寫） */
import { SCEN } from './exp-deploy';
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';
export function jobs(n: number, seed: number): Job[] {
    const list = (readJson('data/encounters') as any).encounters; const res: Job[] = [];
    const VS = (process.env.VS ?? 'off,on,on52').split(',');
    for (const [name, id, cap, hard] of SCEN) {
        const e = list.find((x: any) => x.id === id);
        const m = name.includes('博望') && name !== '博望府5' ? Number(process.env.BIG ?? 1000) : n;
        for (const v of VS) for (let k = 0; k < m; k += 1) {
            const on = v !== 'off';
            res.push({ cell: `${name}|${v}`, spec: { seed: seed + k, player: process.env.LEAD ?? e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, hard, real: { deployCost: on && !v.startsWith('ls'), leadStats: on && !v.startsWith('dc') }, share: v.length > 2 ? Number(v.slice(2)) / 100 : undefined, clash: process.env.CL ? Number(process.env.CL) / 100 : undefined, troops: TROOPS['混編'], tune: process.env.TUNE } as BattleSpec });
        }
    }
    return res;
}
