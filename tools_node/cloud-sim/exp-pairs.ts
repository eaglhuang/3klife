/**
 * 第 2 項：兩位副將各帶一招全軍增益奧義。主將一律不放奧義，只看副將。
 * --timing turn3（預設，第 3 回合起放）／early（第 1 回合起）／real（照性格）。
 * --scale 敵將武統智倍率；不給＝地獄難度原值 2.0。
 * --all 改掃全部 65 招專屬奧義的副將單招，找非增益的高勝率搭檔。
 */
import type { BattleSpec } from './battle-core';
import { matchup } from './exp-caps';
import { ultNames } from './exp-ults';
import { TROOPS } from './loadouts';
import type { Job } from './run';
import { TEAM_AURA_PARAMS, TEAM_AURA_RIDERS } from '../../assets/scripts/battle/shared/TeamAura';
import { TEAM_RECOVER_PARAMS } from '../../assets/scripts/battle/shared/TeamRecover';

/** 壓制方案：只在模擬程序的記憶體裡改參數，不改遊戲檔 */
const halveAura = (): void => {
    for (const t of [TEAM_AURA_PARAMS, TEAM_AURA_RIDERS]) for (const a of Object.values(t) as any[]) {
        for (const k of ['attackMultiplier', 'defenseMultiplier']) a[k] = 1 + (a[k] - 1) / 2;
        a.damageReduction /= 2;
    }
};
const shortAura = (): void => { for (const t of [TEAM_AURA_PARAMS, TEAM_AURA_RIDERS]) for (const a of Object.values(t) as any[]) a.durationTurns = Math.ceil(a.durationTurns / 2); };
const nerfMercy = (): void => { (TEAM_RECOVER_PARAMS as any)['ult-liu-bei-3'].healPct /= 2; (TEAM_AURA_RIDERS as any)['ult-liu-bei-3'].damageReduction /= 2; };
export const VARIANTS: Record<string, () => void> = {
    halve: halveAura, short: shortAura, mercy: nerfMercy,
    // 昭烈的減傷已含在 halveAura 裡，這裡只再減回復量，避免減傷被砍兩次
    'halve-mercy': () => { halveAura(); (TEAM_RECOVER_PARAMS as any)['ult-liu-bei-3'].healPct /= 2; },
};

/** 全軍增益表（TeamAura.ts：PARAMS＋RIDERS）內的 13 招 */
export const BUFFS = ['guan-yu-4', 'liu-bei-2', 'liu-bei-5', 'zhao-yun-4', 'cao-cao-1', 'cao-cao-4', 'guo-jia-2', 'sun-quan-2', 'sun-quan-4', 'sima-yi-5', 'zhou-yu-4', 'liu-bei-3', 'cao-zhi-3'].map((x) => `ult-${x}`);
const owner = (u: string): string => u.slice(4).replace(/-\d$/, '');
/** 主將換成不會和副將撞人的 */
const LEADS = ['zhang-he', 'zhang-liao', 'huang-zhong', 'ma-chao', 'taishi-ci', 'lu-xun'];

function base(k: number, seed: number, enemyStatScale?: number): BattleSpec {
    const m = matchup(k, seed); const lead = LEADS[k % LEADS.length];
    return { ...m, player: lead, enemy: m.enemy === lead ? 'cao-cao' : m.enemy, difficulty: enemyStatScale === 1 ? 'normal' : 'hell', enemyStatScale: enemyStatScale === 1 ? undefined : enemyStatScale, playerUlt: null, troops: k % 2 ? TROOPS.混編 : TROOPS.全騎, deputyTactics: false };
}
export function jobs(n: number, seed: number): Job[] {
    const opt = (k: string): string | undefined => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
    const timing = opt('timing') ?? 'turn3'; const scale = opt('scale') ? Number(opt('scale')) : undefined; const res: Job[] = [];
    if (process.argv.includes('--calibrate')) {
        for (const sc of [2, 3, 4, 6]) for (let k = 0; k < n; k += 1) res.push({ cell: `倍率${sc}`, spec: base(k, seed, sc) });
        return res;
    }
    const pairs: Array<[string | null, string | null]> = [[null, null]];
    const singles = process.argv.includes('--all') ? Array.from(ultNames().keys()) : BUFFS;
    for (const b of singles) pairs.push([b, null]);
    if (!process.argv.includes('--all')) for (let i = 0; i < BUFFS.length; i += 1) for (let j = i + 1; j < BUFFS.length; j += 1) if (owner(BUFFS[i]) !== owner(BUFFS[j])) pairs.push([BUFFS[i], BUFFS[j]]);
    const variant = opt('variant');
    if (variant) VARIANTS[variant]();
    const only = opt('only')?.split(',');
    for (const [a, b] of only ? only.map((x) => x.split('+').map((y) => (y === '無' ? null : `ult-${y}`)) as [string | null, string | null]) : pairs) for (let k = 0; k < n; k += 1) {
        res.push({ cell: `${a ?? '無'}|${b ?? '無'}`, spec: {
            ...base(k, seed, scale), ...(timing === 'real' ? {} : { deputyTiming: timing as 'early' | 'turn3' }),
            staff: a ? { id: owner(a), ult: a } : { id: 'xiahou-dun', ult: null }, logistics: b ? { id: owner(b), ult: b } : { id: 'gan-ning', ult: null },
        } });
    }
    return res;
}
