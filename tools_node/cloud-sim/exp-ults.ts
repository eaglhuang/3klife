/**
 * 第 6 項：奧義跨陣容勝率。同一武將「帶這招」對「不放奧義」，同種子、同對手、同地形成對比較。
 * --fixed 改用同一位中立主將（張郃）施放每一招，去掉武將能力差。
 */
import { readJson, type BattleSpec } from './battle-core';
import { POOL } from './exp-caps';
import { eliteHand, TROOPS } from './loadouts';
import type { Job } from './run';

/** 隊長派工的 40 招（ougi-text-full-1225 分支改過效果的招） */
export const FORTY = 'cao-cao-1,4;cao-zhi-3,4,5;diao-chan-3,5;guan-yu-1,2,4,5;guo-jia-2,3,4,5;liu-bei-1,2,3,5;lu-bu-1,2,3,4;sima-yi-4,5;sun-quan-1,2,4;zhang-fei-1,2,4;zhao-yun-1,3,4;zhou-yu-1,3,4,5;zhuge-liang-3,5'
    .split(';').flatMap((g) => { const i = g.lastIndexOf('-', g.indexOf(',') > 0 ? g.indexOf(',') : g.length); return g.slice(i + 1).split(',').map((n) => `ult-${g.slice(0, i)}-${n}`); });
export const LINEUPS: Record<string, Partial<BattleSpec>> = {
    全步: { troops: TROOPS.全步 }, 全騎: { troops: TROOPS.全騎 }, 全弓: { troops: TROOPS.全弓 }, 全盾: { troops: TROOPS.全盾 }, 全槍: { troops: TROOPS.全槍 },
    混編: { troops: TROOPS.混編 }, 滿虎符: { troops: TROOPS.混編, tallies: eliteHand(true) },
};
export function ultNames(): Map<string, string> {
    return new Map((readJson('data/master/ultimate-definitions').data as any[]).filter((d) => !d.id.includes('-tpl-')).map((d) => [d.id, d.name]));
}
export function jobs(n: number, seed: number): Job[] {
    const fixed = process.argv.includes('--fixed'); const res: Job[] = [];
    const only = (process.env.ULTS ?? '').split(',').filter(Boolean);
    const all = Array.from(ultNames().keys());
    const ids = only.length ? all.filter((i) => only.includes(i)) : all;
    if (FORTY.length !== 40 || FORTY.some((f) => !all.includes(f))) throw new Error('40 招清單對不上奧義表');
    const byOwner = new Map<string, string[]>();
    for (const id of ids) { const o = fixed ? 'zhang-he' : id.slice(4).replace(/-\d$/, ''); byOwner.set(o, [...(byOwner.get(o) ?? []), id]); }
    for (const [owner, list] of byOwner) for (const [ln, lu] of Object.entries(LINEUPS)) for (const ult of [null, ...list]) {
        const foes = POOL.filter((p) => p !== owner);
        for (let k = 0; k < n; k += 1) {
            res.push({ cell: `${owner}|${ln}|${ult ?? '不放'}`, spec: {
                seed: seed + k, player: owner, enemy: foes[k % foes.length], terrain: (k * 5 + Math.floor(k / 12)) % 12,
                difficulty: 'hell', playerUlt: ult, ...lu,
            } as BattleSpec });
        }
    }
    return res;
}
