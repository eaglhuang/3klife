/** 第 1 項：攻擊總上限 4 倍、防禦總上限 2／3／4 倍 */
import type { Job } from './run';
import type { BattleSpec } from './battle-core';
import { burstHand, eliteHand, TROOPS } from './loadouts';

/** 對陣武將池：史實一線，能力相近，敵我輪流 */
export const POOL = ['zhang-he', 'zhang-liao', 'cao-cao', 'guan-yu', 'liu-bei', 'zhuge-liang', 'zhou-yu', 'lu-bu', 'sun-quan', 'huang-zhong', 'ma-chao', 'taishi-ci', 'lu-xun', 'sima-yi', 'zhang-fei', 'zhao-yun'];
/** 第 k 場的對陣：武將、地形錯開 */
export function matchup(k: number, seed: number): Pick<BattleSpec, 'seed' | 'player' | 'enemy' | 'terrain'> {
    const p = k % POOL.length; const off = 1 + (Math.floor(k / POOL.length) % (POOL.length - 1));
    return { seed: seed + k, player: POOL[p], enemy: POOL[(p + off) % POOL.length], terrain: (k * 5 + Math.floor(k / 12)) % 12 };
}
type Diff = NonNullable<BattleSpec['difficulty']>;
const AURA = { staff: { id: 'guan-yu', ult: 'ult-guan-yu-4' }, logistics: { id: 'liu-bei', ult: 'ult-liu-bei-5' } };
const L: Array<{ name: string; even?: number; spec: Partial<BattleSpec> }> = [
    { name: '一般兵混編', even: 2.8, spec: { troops: TROOPS.混編 } },
    { name: '一般兵全騎', even: 3.2, spec: { troops: TROOPS.全騎 } },
    { name: '高階虎符1星0灌注', even: 2.8, spec: { troops: TROOPS.混編, tallies: eliteHand(false) } },
    { name: '高階虎符滿星滿灌注', even: 6, spec: { troops: TROOPS.混編, tallies: eliteHand(true) } },
    { name: '爆發虎符滿星滿灌注', even: 12, spec: { troops: TROOPS.混編, tallies: burstHand(true) } },
    { name: '滿虎符＋雙增益副將（照性格）', even: 6.5, spec: { troops: TROOPS.混編, tallies: eliteHand(true), ...AURA } },
    { name: '滿虎符＋雙增益副將（開場就放）', even: 8, spec: { troops: TROOPS.混編, tallies: eliteHand(true), ...AURA, deputyTiming: 'early' } },
];
const INF = Infinity;
export const CAPS: Array<[string, number, number]> = [['不封', INF, INF], ['攻4', 4, INF], ['防2', INF, 2], ['防3', INF, 3], ['防4', INF, 4], ['攻4防2', 4, 2], ['攻4防3', 4, 3], ['攻4防4', 4, 4]];
function specOf(l: (typeof L)[number], k: number, seed: number, difficulty: Diff, enemyStatScale?: number): BattleSpec {
    const m = matchup(k, seed);
    // 副將不可與主將同一人
    const swap = (x?: BattleSpec['staff']): BattleSpec['staff'] => (x && x.id === m.player ? { ...x, id: 'zhang-he' } : x);
    return { ...m, difficulty, enemyStatScale, ...l.spec, staff: swap(l.spec.staff), logistics: swap(l.spec.logistics) } as BattleSpec;
}
export function jobs(n: number, seed: number): Job[] {
    // --even：把敵將武統智倍率調到各配置約五成勝率，避免勝率頂到天花板看不出差別；--calibrate 找倍率
    const even = process.argv.includes('--even'); const res: Job[] = [];
    // --keep-lea：加強敵將時不加統率（對照：掉幅有多少來自主將防禦變高）
    const keepEnemyLea = process.argv.includes('--keep-lea');
    if (process.argv.includes('--calibrate')) {
        for (const l of L) for (const sc of [3, 5, 8, 12]) for (let k = 0; k < n; k += 1) res.push({ cell: `${l.name}|${sc}`, spec: specOf(l, k, seed, 'hell', sc) });
        return res;
    }
    for (const l of L) for (const d of (even ? ['hell'] : ['normal', 'hell']) as Diff[]) for (const [c, attack, defense] of even ? [...CAPS, ['攻6', 6, INF], ['攻8', 8, INF], ['攻12', 12, INF], ['無踩格加攻', INF, INF]] as Array<[string, number, number]> : CAPS) {
        for (let k = 0; k < n; k += 1) {
            res.push({ cell: `${l.name}|${even ? '均勢' : d}|${c}`, spec: { ...specOf(l, k, seed, d, even ? l.even : undefined), keepEnemyLea }, cap: { attack, defense, noTileAttack: c === '無踩格加攻' }, log: c === '不封' || c === '無踩格加攻' });
        }
    }
    return res;
}
