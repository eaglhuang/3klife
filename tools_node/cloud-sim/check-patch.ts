import { boot, runBattle, installCaps } from './battle-core';
import { PATCHES, patchHits } from './ult-patch';
import { LINEUPS } from './exp-ults';
(async () => {
    await boot(); installCaps();
    for (const id of Object.keys(PATCHES)) {
        let diff = 0; let cast = 0; let tu = 0; let tuw = 0;
        for (let k = 0; k < 80; k += 1) {
            const spec: any = { seed: 500 + k, player: 'zhang-he', enemy: 'cao-cao', terrain: k % 12, difficulty: 'hell', playerUlt: id, judge: true, ...LINEUPS.混編 };
            const a = await runBattle(spec); const b = await runBattle({ ...spec, patch: id }); const a2 = await runBattle(spec);
            if (JSON.stringify(a) !== JSON.stringify(a2)) throw new Error(`${id} 覆寫沒有還原 seed ${500 + k}`);
            if (JSON.stringify(a) !== JSON.stringify(b)) diff += 1;
            if (a.playerUltTurn) cast += 1; if (a.cause === 'time-up') { tu += 1; if (a.result === 'player-win') tuw += 1; }
        }
        process.stdout.write([id, '放出', cast, '改前後結果不同', diff, '/80 時間到', tu, '其中判贏', tuw, 'again次數', patchHits[id] ?? '-'].join(" ") + "\n");
    }
    process.exit(0);
})().catch((e) => { process.stderr.write(String(e.stack) + '\n'); process.exit(1); });
