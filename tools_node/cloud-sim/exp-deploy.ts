/** 戰場規格 1226：base／A／B／AB × 情境 × 出兵法 */
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';

export const SCEN: Array<[string, string, number, boolean]> = [
    ['前六:虎牢', 'encounter-001', 3000, false], ['前六:長板', 'encounter-002', 3000, false], ['前六:瓦口', 'theme-canyon-wakou', 3000, false],
    ['前六:水淹', 'theme-flood-fancheng', 3000, false], ['前六:濡須', 'theme-night-ruxu', 3000, false], ['前六:博望', 'theme-ambush-bowang', 3000, false],
    ['中期:守城中', 'defense-tier-2', 4200, false], ['長板府5', 'encounter-002', 4200, false], ['博望府5', 'theme-ambush-bowang', 4200, false],
    ['硬仗:長板', 'encounter-002', 4200, true], ['硬仗:博望', 'theme-ambush-bowang', 4200, true], ['硬仗:守城中', 'defense-tier-2', 4200, true],
];
/** [版本, 出兵法, 早出陣, 改法] */
export const PAIRS: Array<[string, string, boolean, string]> = [];
for (const v of ['base', 'A', 'B', 'AB']) {
    for (const m of ['mix', 'militia', 'fill', 'auto', 'combo']) PAIRS.push([v, m, false, '']);
    for (const m of ['mix', 'militia', 'fill', 'combo']) PAIRS.push([v, m, true, '']);
}
for (const c of ['food15', 'init45', 'limit4']) {
    for (const m of ['mix', 'fill', 'auto']) PAIRS.push(['AB', m, false, c]);
    for (const m of ['mix', 'fill', 'militia']) PAIRS.push(['AB', m, true, c]);
}
for (const c of ['lock4', 'lock7', 'pen']) for (const v of ['base', 'AB']) for (const m of ['mix', 'fill']) PAIRS.push([v, m, true, c]);

export function jobs(n: number, seed: number): Job[] {
    const list = (readJson('data/encounters') as any).encounters; const res: Job[] = [];
    for (const [name, id, cap, hard] of SCEN) {
        const e = list.find((x: any) => x.id === id);
        for (const [v, mode, rush, c] of PAIRS) for (let k = 0; k < n; k += 1) {
            const lock = c === 'lock4' ? 4 : c === 'lock7' ? 7 : undefined; const pen = c === 'pen'; const comp = lock || pen ? '' : c;
            res.push({ cell: `${name}|${v}|${mode}|${rush ? 'rush' : 'std'}|${c || '-'}`, spec: { seed: seed + k, player: e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, hard, econ: v.includes('A'), lead: v.includes('B'), mode: mode as any, rush, comp: comp || undefined, lock, pen, troops: TROOPS['混編'] } as BattleSpec });
        }
    }
    return res;
}
export function report(t: any[]): string {
    return t.map((c) => `${c.cell}\t${(c.win * 100).toFixed(1)}%\t回合${c.turns.toFixed(1)}\t超時${(c.timeUp * 100).toFixed(0)}%\t隊${c.squads.toFixed(1)}\t場上${c.alive.toFixed(1)}\t堵口${(c.blocked * 100).toFixed(0)}%\t奧義${c.ults.toFixed(2)}`).join('\n');
}
