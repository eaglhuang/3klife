/** 少主首戰加強案：GEN=少主戰場值 JSON（HP 已依公式 995）。走代打與手動（照代打時機出主將） */
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';
const Y = 'child_starter_seedling';
const V: Record<string, Partial<BattleSpec> & { hp?: number }> = {
    base: {},
    g12: { hp: 'g12' as any }, g14: { hp: 'g14' as any }, g17: { hp: 'g17' as any }, g14d: { hp: 'g14' as any, tune: 's85h80' }, g12d: { hp: 'g12' as any, tune: 's80h70' }, hp1400d3: { hp: 1400, tune: 's80h70' }, hp1690d2: { hp: 1690, tune: 's85h80' }, hp1200d4: { hp: 1200, tune: 's70h60' },
    d1: { tune: 's90' }, d2: { tune: 's85h80' }, d3: { tune: 's80h70' }, d4: { tune: 's70h60' },
    u1: { playerUlt: 'ult-zhang-fei-1' }, dep: { staff: { id: 'zhang-fei' } }, dep_u: { staff: { id: 'zhang-fei' }, playerUlt: 'ult-zhang-fei-1' },
    hp1200: { hp: 1200 }, hp1400: { hp: 1400 }, hp1690: { hp: 1690 }, hp1400u: { hp: 1400, playerUlt: 'ult-zhang-fei-1' }, hp1200d: { hp: 1200, tune: 's85h80' }, hp1400d: { hp: 1400, tune: 's85h80' }, depd: { staff: { id: 'zhang-fei' }, tune: 's85h80' },
};
export function jobs(n: number, seed: number): Job[] {
    const list = (readJson('data/encounters') as any).encounters; const res: Job[] = [];
    const names = (process.env.VARS ?? Object.keys(V).join(',')).split(',');
    for (const enc of ['defense-tier-3', 'encounter-001']) {
        const e = list.find((x: any) => x.id === enc);
        for (const v of names) for (const mode of ['D', 'M']) {
            const { hp, ...rest } = V[v];
            for (let k = 0; k < n; k += 1) res.push({ cell: `${enc}|${v}|${mode}`, spec: { seed: seed + k, player: hp ? `${Y}@${hp}` : Y, enemy: enc.startsWith('defense') ? 'cao-cao' : e.enemyGeneralId, difficulty: 'normal', encounter: enc, cityTroops: 3000, real: { deployCost: false, leadStats: false }, troops: TROOPS['混編'], manual: mode === 'M' ? 'plain' : undefined, early: mode === 'M', ...rest } as BattleSpec });
        }
    }
    return res;
}
