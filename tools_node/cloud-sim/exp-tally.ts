/** 虎符值不值得出：同樣軍勢，手動打法「全出普通兵」對「先出虎符」；現行（旗標關）對新規則（開）。HANDS／BUFFS／EARLY 可選 */
import { SCEN } from './exp-deploy';
import { TROOPS, eliteHand } from './loadouts';
import { readJson, type BattleSpec, type TallySpec } from './battle-core';
import type { Job } from './run';
const { Cavalry: C, Infantry: I, Shield: S, Archer: A } = require('../../assets/scripts/core/config/Constants').TroopType;
const card = (id: string, type: any, quality: string, star: number): TallySpec => ({ templateId: `tiger-tally-${id}`, type, quality, star, infusion: 0 });
export const HANDS: Record<string, TallySpec[]> = {
    R: [card('cavalry-shock', C, 'R', 1), card('teng-jia', I, 'R', 1), card('da-qiao', A, 'R', 1)],
    SR: [card('infantry-wall', I, 'SR', 3), card('wu-dang', A, 'SR', 3), card('changshan-nu', C, 'SR', 3), card('bai-er', S, 'SR', 3)],
    TOP: eliteHand(false).slice(0, 4).map((c) => ({ ...c, star: 5 })),
};
export function jobs(n: number, seed: number): Job[] {
    const list = (readJson('data/encounters') as any).encounters; const res: Job[] = [];
    const hands = (process.env.HANDS ?? 'R,SR,TOP').split(','); const buffs = (process.env.BUFFS ?? 'none').split(',');
    const earlies = (process.env.EARLY ?? '1,0').split(',');
    for (const [name, id, cap, hard] of SCEN) {
        const e = list.find((x: any) => x.id === id);
        for (const v of (process.env.VS ?? 'off,on').split(',')) for (const early of earlies) {
            const on = v === 'on';
            const add = (label: string, manual: 'plain' | 'tally' | 'late', hand?: string, buff?: string): void => {
                for (let k = 0; k < n; k += 1) res.push({ cell: `${name}|${v}|e${early}|${label}`, spec: { seed: seed + k, player: e.playerGeneralId, enemy: e.enemyGeneralId, difficulty: 'normal', encounter: id, cityTroops: cap, hard, real: { deployCost: on, leadStats: on }, manual, early: early === '1', buff, tallies: hand ? HANDS[hand] : undefined, troops: TROOPS['混編'] } as BattleSpec });
            };
            if (process.env.NOPLAIN !== '1') add('plain', 'plain');
            if (process.env.LATE === '1') { for (const h of hands) add(h, 'late', h); continue; }
            for (const h of hands) for (const b of buffs) add(b === 'none' ? h : `${h}+${b}`, 'tally', h, b === 'none' ? undefined : b);
        }
    }
    return res;
}
