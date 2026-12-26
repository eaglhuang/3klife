import { boot, runBattle, out, generalConfig, allGenerals } from './battle-core';
import { TROOPS } from './loadouts';
(async () => {
    await boot();
    const N = 1000; const cases: [string, any][] = [['張飛主將', { player: 'zhang-fei' }], ['少主主將', { player: 'child_starter_seedling' }], ['張飛＋少主副將', { player: 'zhang-fei', staff: { id: 'child_starter_seedling' } }]];
    for (const enc of ['defense-tier-3', 'encounter-001']) for (const [name, c] of cases) {
        let w = 0; const e = (require('./battle-core').readJson('data/encounters') as any).encounters.find((x: any) => x.id === enc);
        for (let k = 0; k < N; k++) { const r = await runBattle({ seed: 20261200 + k, enemy: enc.startsWith('defense') ? 'cao-cao' : e.enemyGeneralId, difficulty: 'normal', encounter: enc, cityTroops: 3000, real: { deployCost: false, leadStats: false }, troops: TROOPS['混編'], ...c } as any); if (r.result === 'player-win') w++; }
        out(`${enc} ${name} ${(100 * w / N).toFixed(1)}`);
    }
    process.exit(0);
})();
