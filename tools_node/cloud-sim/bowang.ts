/** 博望坡上限 4200／5000 同種子對照：勝率、勝因、主將出陣 */
import { jobs } from './exp-stages';
import { boot, installCaps, runBattle } from './battle-core';

export async function main(): Promise<void> {
    await boot(); installCaps();
    process.env.CAPS = '4200,5000';
    const all = jobs(400, 20261200).filter((j) => j.cell.startsWith('theme-ambush-bowang') && !j.cell.includes('混編'));
    const acc = new Map<string, any>();
    for (const j of all) {
        const r = await runBattle(j.spec);
        const a = acc.get(j.cell) ?? acc.set(j.cell, { n: 0, win: 0, sortie: 0, st: 0, cause: {} as Record<string, number> }).get(j.cell);
        a.n += 1; if (r.result === 'player-win') a.win += 1;
        if (r.sortieTurn) { a.sortie += 1; a.st += r.sortieTurn; }
        const k = `${r.result}/${r.cause}`; a.cause[k] = (a.cause[k] ?? 0) + 1;
    }
    for (const [c, a] of acc) process.stdout.write([c, (100 * a.win / a.n).toFixed(0), '出陣%', (100 * a.sortie / a.n).toFixed(0), '回合', (a.st / (a.sortie || 1)).toFixed(1), JSON.stringify(a.cause)].join(' ') + '\n');
}
main().then(() => process.exit(0));
