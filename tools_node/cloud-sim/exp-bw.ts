/** 博望坡第一次打微調（新規則開）。VS＝<打法>:<tune>；e＝手動第1回合出、l＝手動照代打時機、n＝手動主將不出陣、a＝代打 */
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';
export function jobs(n: number, seed: number): Job[] {
    const e = (readJson('data/encounters') as any).encounters.find((x: any) => x.id === 'theme-ambush-bowang'); const res: Job[] = [];
    for (const t of (process.env.TUNES ?? '-').split(',')) for (const m of (process.env.MODES ?? 'a,l,e,n').split(',')) for (let k = 0; k < n; k += 1)
        res.push({ cell: `${t}|${m}`, spec: { seed: seed + k, player: process.env.LEAD ?? e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: e.id, cityTroops: 3000, real: { deployCost: true, leadStats: true }, manual: m === 'a' ? undefined : 'plain', early: m === 'e', noGen: m === 'n', tune: t === '-' ? undefined : t, troops: TROOPS['混編'] } as BattleSpec });
    return res;
}
