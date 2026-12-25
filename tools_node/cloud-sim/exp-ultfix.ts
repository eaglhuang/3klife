/** 6 招複驗：不放／現況／改後；張郃施放與原主人施放；--late＝軍糧 10000＋升階補兵 */
import type { BattleSpec } from './battle-core';
import { POOL } from './exp-caps';
import { LINEUPS } from './exp-ults';
import { PATCHES } from './ult-patch';
import type { Job } from './run';

export function jobs(n: number, seed: number): Job[] {
    const late = process.argv.includes('--late'); const res: Job[] = [];
    const ids = Object.keys(PATCHES);
    const groups: Array<[string, string, string[]]> = [['張郃', 'zhang-he', ids], ...ids.map((id): [string, string, string[]] => ['原主', id.slice(4).replace(/-\d$/, ''), [id]])];
    for (const [who, owner, list] of groups) for (const [ln, lu] of Object.entries(LINEUPS)) {
        const foes = POOL.filter((p) => p !== owner);
        const variants: Array<[string, string | null, boolean]> = [['不放', null, false]];
        for (const id of list) variants.push([`現況:${id}`, id, false], [`改後:${id}`, id, true]);
        for (const [v, ult, patch] of variants) for (let k = 0; k < n; k += 1) {
            res.push({ cell: `${who}|${owner}|${ln}|${v}`, spec: {
                seed: seed + k, player: owner, enemy: foes[k % foes.length], terrain: (k * 5 + Math.floor(k / 12)) % 12,
                difficulty: 'hell', playerUlt: ult, judge: true, late, patch: patch ? ult! : undefined, ...lu,
            } as BattleSpec });
        }
    }
    return res;
}
