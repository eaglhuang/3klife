import { SCEN } from './exp-deploy';
import { boot, readJson, generalConfig } from './battle-core';
import { loadEnemyScale, playerPowerOfGeneral, createGeneral } from '../../assets/scripts/battle/views/BattleSceneLoader';
import { Faction } from '../../assets/scripts/core/config/Constants';
(async () => {
    await boot(); const list = (readJson('data/encounters') as any).encounters; const seen = new Set<string>();
    for (const [, id] of SCEN) {
        if (seen.has(id)) continue; seen.add(id); const e = list.find((x: any) => x.id === id);
        const p: any = await createGeneral(e.playerGeneralId, Faction.Player);
        const sc = await loadEnemyScale(id, 'normal', undefined, playerPowerOfGeneral(p), e.enemyGeneralId);
        const q: any = await createGeneral(e.enemyGeneralId, Faction.Enemy, sc!);
        const f = (g: any): string => `${g.name} 統${g.lea} 武${g.str} 智${g.int} → 兵×${Math.max(0.85, Math.min(1.15, 1 + (g.lea - 70) * 0.005)).toFixed(3)} 士氣+${(g.str > 87 ? 10 : 0) + (g.int > 88 ? 10 : 0)}（原始 統${generalConfig(g.id).lea} 武${generalConfig(g.id).str} 智${generalConfig(g.id).int}）`;
        process.stdout.write(`${id}\t我 ${f(p)}\t敵 ${f(q)}\n`);
    }
    process.exit(0);
})();
