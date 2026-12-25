/**
 * IntelWarSim — 情報戰抽樣（走真正的 resolveIntelWar，不是另寫一套公式）。
 * 用法：INTEL_WAR_N=100000 npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js
 *       -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tests/IntelWarSim.ts
 * 檔名不是 *.test.ts，不會被 run-cli 自動執行；IntelWar.test.ts 會跑同一支函式。
 *
 * ⚠️ 勝率是換算出來的：假設雙方原本五五波，倍率 1 的計值 11 點勝率（戰場規格初稿第五節 ④ 的代表值）。
 *    計策還沒接進戰鬥，這不是實戰勝率。
 */
import { TerrainType, TroopType, Weather } from '../assets/scripts/shared/CommonEnums';
import { AUTO_COMMAND, resolveIntelWar, type SchemeResult } from '../assets/scripts/core/systems/intel/IntelWar';
import { loadIntelWarTuning, type IntelWarTuning, type SchemeOutcome } from '../assets/scripts/core/systems/intel/IntelWarConfig';
import type { BattlefieldView } from '../assets/scripts/core/systems/intel/SchemePicker';
import { SeededRandom } from '../assets/scripts/core/systems/SeededRandom';

export const WIN_POINTS_PER_STRENGTH = 0.11;
export const SIM_WORLD = { base: 73, median: 70 };

export interface SimCase { readonly ally: number; readonly foe: number; readonly allyIntel: number; readonly foeIntel: number }
export interface SimRow extends SimCase {
    readonly n: number;
    readonly allyOutcomes: Record<SchemeOutcome, number>;
    readonly foeOutcomes: Record<SchemeOutcome, number>;
    readonly allyUsed: number;
    readonly foeUsed: number;
    /** 換算勝率（期望值平均，不再多擲一次勝負） */
    readonly winRate: number;
    /** 換算勝率的 95% 誤差（±） */
    readonly margin: number;
}

const WEATHERS = [Weather.Clear, Weather.Clear, Weather.Clear, Weather.Rain, Weather.Fog, Weather.Windy, Weather.Thunder];
const TERRAINS = Object.values(TerrainType);
const TROOPS = Object.values(TroopType);

function randomField(rng: SeededRandom): BattlefieldView {
    const pick = <T>(list: readonly T[]): T => list[Math.floor(rng.next() * list.length)];
    return {
        weather: pick(WEATHERS),
        terrain: { [TerrainType.Plain]: 20, [pick(TERRAINS)]: 12 },
        attacker: rng.next() < 0.5 ? 'ally' : 'foe',
        troops: { ally: { [pick(TROOPS)]: 1, [pick(TROOPS)]: 1 }, foe: { [pick(TROOPS)]: 1, [pick(TROOPS)]: 1 } },
    };
}

const zero = (): Record<SchemeOutcome, number> => ({ failed: 0, landed: 0, broken: 0, turned: 0, turnFailed: 0 });

export function simulateIntelWar(c: SimCase, n: number, seed: number, tuning: IntelWarTuning = loadIntelWarTuning()): SimRow {
    const rng = new SeededRandom(seed);
    const outcomes = { ally: zero(), foe: zero() };
    const used = { ally: 0, foe: 0 };
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < n; i++) {
        const out = resolveIntelWar({
            seed: Math.floor(rng.next() * 4294967296), world: SIM_WORLD, field: randomField(rng),
            ally: { commanderInt: c.ally, intel: c.allyIntel }, foe: { commanderInt: c.foe, intel: c.foeIntel },
        }, { ally: AUTO_COMMAND, foe: AUTO_COMMAND }, tuning);
        if (out.status !== 'resolved') throw new Error(`模擬不該停在 ${out.status}`);
        const win = 0.5 + WIN_POINTS_PER_STRENGTH * out.results.reduce((acc: number, r: SchemeResult) => {
            outcomes[r.by][r.outcome]++;
            used[r.by]++;
            return acc + (r.victim === 'foe' ? r.strength : r.victim === 'ally' ? -r.strength : 0);
        }, 0);
        sum += win;
        sumSq += win * win;
    }
    const mean = sum / n;
    return {
        ...c, n, allyOutcomes: outcomes.ally, foeOutcomes: outcomes.foe, allyUsed: used.ally, foeUsed: used.foe,
        winRate: mean, margin: 1.96 * Math.sqrt(Math.max(0, sumSq / n - mean * mean) / n),
    };
}

/** 報告用的對照組：智力差 0～40，情報相同與不同 */
export const SIM_CASES: readonly SimCase[] = [
    { ally: 85, foe: 85, allyIntel: 60, foeIntel: 60 },
    { ally: 90, foe: 80, allyIntel: 60, foeIntel: 60 },
    { ally: 95, foe: 75, allyIntel: 60, foeIntel: 60 },
    { ally: 100, foe: 70, allyIntel: 60, foeIntel: 60 },
    { ally: 100, foe: 60, allyIntel: 60, foeIntel: 60 },
    { ally: 75, foe: 95, allyIntel: 60, foeIntel: 60 },
    { ally: 85, foe: 85, allyIntel: 100, foeIntel: 0 },
    { ally: 95, foe: 75, allyIntel: 100, foeIntel: 0 },
    { ally: 75, foe: 95, allyIntel: 100, foeIntel: 0 },
    { ally: 60, foe: 60, allyIntel: 60, foeIntel: 60 },
];

function pct(v: number, digits = 1): string { return `${(v * 100).toFixed(digits)}%`; }

export function simTable(rows: readonly SimRow[]): string {
    const share = (o: Record<SchemeOutcome, number>, n: number): string =>
        [o.landed, o.broken, o.turned, o.turnFailed, o.failed].map((x) => pct(x / n, 0)).join('／');
    return [
        '| 我方智力／敵方 | 情報 我／敵 | 換算勝率（誤差） | 我計：得手／被破／被反制／反制失手／失敗 | 敵計：同左 |',
        '|---|---|---|---|---|',
        ...rows.map((r) => `| ${r.ally}／${r.foe} | ${r.allyIntel}／${r.foeIntel} | ${pct(r.winRate)}（±${pct(r.margin, 2)}） | ${share(r.allyOutcomes, r.allyUsed)} | ${share(r.foeOutcomes, r.foeUsed)} |`),
    ].join('\n');
}

if (require.main === module) {
    const n = Number(process.env.INTEL_WAR_N ?? 100000);
    // eslint-disable-next-line no-console
    console.log(simTable(SIM_CASES.map((c, i) => simulateIntelWar(c, n, 20261226 + i))));
}
