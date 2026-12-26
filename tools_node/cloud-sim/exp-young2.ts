/** 少主主將、養大他的武將當副手（不改任何數值）。丁案成本＋基本兵種。 */
import { TROOPS } from './loadouts';
import { readJson, type BattleSpec } from './battle-core';
import type { Job } from './run';
const Y = 'child_starter_seedling';
const G = ['zhang-fei', 'zhao-yun', 'sun-ce', 'gan-ning', 'diao-chan', 'xiahou-dun', 'zhang-he', 'wei-yan'];
const V: Record<string, Partial<BattleSpec>> = { base: {} };
for (const g of G) V[g] = { staff: { id: g } };
V['base-noclash'] = { clash: 1 };
V['zf-noclash'] = { staff: { id: 'zhang-fei' }, clash: 1 };
V['zf-nosort'] = { staff: { id: 'zhang-fei' }, share: 0.01, clash: 1 };
for (let i = 1; i <= 5; i += 1) V[`zf-u${i}`] = { staff: { id: 'zhang-fei', ult: `ult-zhang-fei-${i}` } };
V['gn+zy'] = { staff: { id: 'gan-ning' }, logistics: { id: 'zhao-yun' } } as any;
V['gn+sc'] = { staff: { id: 'gan-ning' }, logistics: { id: 'sun-ce' } } as any;
V['zy+sc'] = { staff: { id: 'zhao-yun' }, logistics: { id: 'sun-ce' } } as any;
V['zf0+gn'] = { staff: { id: 'zhang-fei', ult: null }, logistics: { id: 'gan-ning' } } as any;
V['zf0+zy'] = { staff: { id: 'zhang-fei', ult: null }, logistics: { id: 'zhao-yun' } } as any;
V['zf+gn'] = { staff: { id: 'zhang-fei' }, logistics: { id: 'gan-ning' } } as any;
V['zf-noult'] = { staff: { id: 'zhang-fei', ult: null } };
V['zf-notac'] = { staff: { id: 'zhang-fei' }, deputyTactics: false };
V['zf-log'] = { logistics: { id: 'zhang-fei' } } as any;
V['zf-early'] = { staff: { id: 'zhang-fei' }, deputyTiming: 'early' };
V['zf-turn3'] = { staff: { id: 'zhang-fei' }, deputyTiming: 'turn3' };
V['zf+zy'] = { staff: { id: 'zhang-fei' }, logistics: { id: 'zhao-yun' } } as any;
V['zf+dc'] = { staff: { id: 'zhang-fei' }, logistics: { id: 'diao-chan' } } as any;
V['zy+dc'] = { staff: { id: 'zhao-yun' }, logistics: { id: 'diao-chan' } } as any;
export function jobs(n: number, seed: number): Job[] {
    const res: Job[] = []; const names = (process.env.VARS ?? Object.keys(V).join(',')).split(',');
    const encs = (process.env.ENCS ?? 'defense-tier-3').split(',');
    for (const enc of encs) for (const v of names) for (const mode of ['D', 'M'])
        for (let k = 0; k < n; k += 1) res.push({ cell: `${enc}|${v}|${mode}`, spec: { seed: seed + k, player: Y, enemy: enc.startsWith('defense') ? 'cao-cao' : (readJson('data/encounters') as any).encounters.find((x: any) => x.id === enc).enemyGeneralId, difficulty: 'normal', encounter: enc, cityTroops: 3000, real: { deployCost: true, leadStats: true }, share: 0.5, clash: 0.6, troops: TROOPS['混編'], manual: mode === 'M' ? 'plain' : undefined, early: mode === 'M', ...V[v] } as BattleSpec });
    return res;
}
