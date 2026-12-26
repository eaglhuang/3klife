import { TROOPS } from './loadouts';
import { boot, readJson, runBattle, fireHits } from './battle-core';
(async () => {
    await boot();
    const list = (readJson('data/encounters') as any).encounters; const say = process.stdout.write.bind(process.stdout);
    for (const [id, t, cap] of [['theme-ambush-bowang', '全槍', 3000], ['encounter-002', '全盾', 4200], ['encounter-002', '全騎', 3000], ['theme-ambush-bowang', '全盾', 4200]] as Array<[string, string, number]>) {
        const e = list.find((x: any) => x.id === id); let win = 0; let turns = 0; fireHits.n = 0; const N = 400;
        for (let k = 0; k < N; k += 1) {
            const r: any = await runBattle({ seed: 20261200 + k, player: e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, fire: process.env.FM !== 'none', troops: (TROOPS as any)[t] } as any);
            if (r.win || r.result === 'player-win') win += 1; turns += r.turns;
        }
        say(`${process.env.FM ?? 'full'} ${id} ${t} ${cap} 勝${(100 * win / N).toFixed(1)} 回合${(turns / N).toFixed(1)} 發作${fireHits.n}/${N}\n`);
    }
    process.exit(0);
})();
