import { jobs } from './exp-stages';
import { boot, installCaps, runBattle } from './battle-core';
async function main(): Promise<void> {
    await boot(); installCaps(); process.env.CAPS = '4200,5000';
    const all = jobs(400, 20261200).filter((j) => j.cell.startsWith('theme-ambush-bowang|全弓'));
    let shown = 0;
    for (let k = 0; k < 400 && shown < 1; k += 1) {
        const a = await runBattle(all[k].spec); const b = await runBattle(all[400 + k].spec);
        if (a.result === 'player-win' && a.cause === 'camp' && b.result !== 'player-win') {
            shown += 1; process.env.TRACE = '1';
            for (const j of [all[k], all[400 + k]]) { process.stdout.write(`== ${j.cell} seed ${j.spec.seed}\n`); const r = await runBattle(j.spec); process.stdout.write(`${r.result} ${r.cause} ${r.turns}\n`); }
        }
    }
}
main().then(() => process.exit(0));
