import { TROOPS } from './loadouts';
import { boot, readJson, runBattle } from './battle-core';
(async () => {
    await boot(); const list = (readJson('data/encounters') as any).encounters;
    const run = async (label: string, id: string, t: string, cap: number, extra: any): Promise<void> => {
        const e = list.find((x: any) => x.id === id); const N = 600; const rs: any[] = [];
        for (let k = 0; k < N; k += 1) rs.push(await runBattle({ seed: 20261200 + k, player: e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, troops: (TROOPS as any)[t], ...extra, rush: true }));
        const av = (f: (r: any) => number, l = rs): string => (l.reduce((s, r) => s + f(r), 0) / Math.max(1, l.length)).toFixed(2);
        const win = rs.filter((r) => r.result === 'player-win'); const causes: Record<string, number> = {};
        for (const r of rs) { const c = `${r.result === 'player-win' ? '勝' : '敗'}:${r.cause}`; causes[c] = (causes[c] ?? 0) + 1; }
        const so = rs.filter((r) => r.sortieTurn);
        process.stdout.write(`${label} 勝${(100 * win.length / N).toFixed(1)} 回合${av((r) => r.turns)} 出陣率${(100 * so.length / N).toFixed(0)}%@${av((r) => r.sortieTurn, so)} 場上${av((r) => r.alive)} 隊${av((r) => r.dP)} 敵隊${av((r) => r.dE)} 我將血${av((r) => r.playerHp)} 敵將血${av((r) => r.enemyHp)} ${JSON.stringify(causes)}\n`);
    };
    await run('長板府5全盾 沒火', 'encounter-002', '全盾', 4200, {}); await run('長板府5全盾 中火', 'encounter-002', '全盾', 4200, { fire: true });
    await run('博望府1全槍 沒火', 'theme-ambush-bowang', '全槍', 3000, {}); await run('博望府1全槍 中火', 'theme-ambush-bowang', '全槍', 3000, { fire: true });
    await run('硬仗長板 基準混編', 'encounter-002', '混編', 4200, { hard: true, mode: 'mix' }); await run('硬仗長板 A混編', 'encounter-002', '混編', 4200, { hard: true, mode: 'mix', econ: true });
    await run('硬仗博望 基準代打', 'theme-ambush-bowang', '混編', 4200, { hard: true, mode: 'auto' }); await run('硬仗博望 A代打', 'theme-ambush-bowang', '混編', 4200, { hard: true, mode: 'auto', econ: true });
    process.exit(0);
})();
