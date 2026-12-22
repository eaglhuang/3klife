/**
 * 季末天下長期模擬：大量種子各跑 N 季，統計統一、獨大、冷場、反覆易主與流亡。
 *
 * 走遊戲內同一條路（buildSeasonCycleWorld ＋ createSeasonCycle ＋部族來犯），只讀資料、不接遊戲流程。
 * 範圍：只有「季末天下演出」的自走世界；不含玩家、戰場與 GameSession 的州歸屬。
 *
 * 用法（專案根目錄；--part=i/n 可切成多個程序平行跑，再用 --merge 合併）：
 *   npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
 *     --project tsconfig.test.json tools_node/sim-season-longrun.ts --seeds=1000 --seasons=60 --part=0/8 --out=part0.json
 *   …同上… --merge=part0.json,part1.json --md=report.md
 */
import * as fs from 'fs';
import * as path from 'path';
import { normalizeGenParams } from '../assets/scripts/core/world/SeasonEventGenerator';
import { normalizeRaidParams } from '../assets/scripts/core/world/FrontierRaidEvents';
import { buildSeasonCycleWorld, seasonSeedOf, type WorldGeoLike } from '../assets/scripts/core/world/SeasonCycleWorld';
import { createSeasonCycle } from '../assets/scripts/core/world/SeasonShowCycle';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8'));
const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);

interface Run {
    readonly seed: number;
    /** 最大勢力首次持有過半／七成五／全部城的季數（第幾季，1 起算）；沒發生為 null */
    readonly half: number | null;
    readonly most: number | null;
    readonly unified: number | null;
    readonly leader: string;
    readonly leaderShare: number;
    readonly alive: number;
    readonly captures: number;
    readonly defections: number;
    /** 沒有任何事件（連部族來犯都沒有）的季數與最長連續季數 */
    readonly quiet: number;
    readonly quietStreak: number;
    /** 整場易主 4 次以上的城數、單城最多易主次數 */
    readonly churnCities: number;
    readonly churnMax: number;
    /** 勢力 → 第幾季第一次失去最後一城 */
    readonly exiled: Readonly<Record<string, number>>;
    /** 勢力 → 終局城數 */
    readonly final: Readonly<Record<string, number>>;
}

interface Batch { readonly seasons: number; readonly cities: number; readonly start: Record<string, number>; readonly runs: Run[] }

function countBy(owner: Readonly<Record<string, string>>): Record<string, number> {
    const out: Record<string, number> = {};
    Object.keys(owner).forEach((c) => { out[owner[c]] = (out[owner[c]] ?? 0) + 1; });
    return out;
}

function leaderOf(cnt: Readonly<Record<string, number>>): string {
    return Object.keys(cnt).sort((a, b) => (cnt[b] - cnt[a]) || (a < b ? -1 : 1))[0];
}

function simulate(total: number, seasons: number, part: number, parts: number): Batch {
    const world = buildSeasonCycleWorld(
        readJson('world-geo.v1.json') as WorldGeoLike,
        (readJson('hall-map/hall-map-events.json') as { nationSeats: Record<string, string> }).nationSeats,
        (readJson('world-city-owner.v1.json') as { overrides: Record<string, string> }).overrides,
    );
    const params = normalizeGenParams(readJson('season-event-gen.provisional.json'));
    const frontier = normalizeRaidParams(readJson('frontier-raids.provisional.json'));
    const nCities = Object.keys(world.startOwners).length;
    const runs: Run[] = [];
    for (let i = part; i < total; i += parts) {
        const seed = seasonSeedOf(`longrun-${i}`);
        const cycle = createSeasonCycle({ world, params, seed, frontier });
        let half: number | null = null;
        let most: number | null = null;
        let unified: number | null = null;
        let captures = 0;
        let defections = 0;
        let quiet = 0;
        let streak = 0;
        let quietStreak = 0;
        const changes: Record<string, number> = {};
        const exiled: Record<string, number> = {};
        for (let s = 0; s < seasons; s++) {
            const step = cycle.step(s);
            for (const g of step.graded) {
                if (g.event.kind === 'city_captured') captures++;
                else if (g.event.kind === 'defection') defections++;
                else continue;
                const id = g.event.cityId as string;
                changes[id] = (changes[id] ?? 0) + 1;
            }
            streak = step.graded.length === 0 ? streak + 1 : 0;
            if (streak > 0) quiet++;
            quietStreak = Math.max(quietStreak, streak);
            step.exiled.forEach((n) => { exiled[n] = exiled[n] ?? s + 1; });
            const cnt = countBy(step.state.cityNation);
            const share = cnt[leaderOf(cnt)] / nCities;
            if (half === null && share > 0.5) half = s + 1;
            if (most === null && share >= 0.75) most = s + 1;
            if (unified === null && share === 1) unified = s + 1;
        }
        const final = countBy(cycle.state.cityNation);
        const leader = leaderOf(final);
        const churn = Object.values(changes);
        runs.push({
            seed, half, most, unified, leader, leaderShare: final[leader] / nCities, alive: Object.keys(final).length,
            captures, defections, quiet, quietStreak, churnCities: churn.filter((n) => n >= 4).length, churnMax: Math.max(0, ...churn),
            exiled, final,
        });
    }
    return { seasons, cities: nCities, start: countBy(world.startOwners), runs };
}

const pct = (n: number, d: number): string => `${((n / d) * 100).toFixed(1)}%`;
const mean = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
function quantile(a: readonly number[], q: number): number {
    const s = a.slice().sort((x, y) => x - y);
    return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN;
}
const dist = (a: readonly number[], d = 1): string =>
    `平均 ${mean(a).toFixed(d)}，中位 ${quantile(a, 0.5).toFixed(d)}，第 5～95 百分位 ${quantile(a, 0.05).toFixed(d)}～${quantile(a, 0.95).toFixed(d)}`;

function report(b: Batch): string {
    const n = b.runs.length;
    const reach = (label: string, pick: (r: Run) => number | null): string => {
        const hit = b.runs.map(pick).filter((v): v is number => v !== null);
        return `| ${label} | ${hit.length}／${n}（${pct(hit.length, n)}） | ${hit.length ? dist(hit) : '沒有發生'} |`;
    };
    const nations = Array.from(new Set([...Object.keys(b.start), ...b.runs.flatMap((r) => Object.keys(r.final))]))
        .sort((x, y) => mean(b.runs.map((r) => r.final[y] ?? 0)) - mean(b.runs.map((r) => r.final[x] ?? 0)) || (x < y ? -1 : 1));
    return [
        `## ${n} 個種子 × ${b.seasons} 季（${b.cities} 城）`, '',
        '| 最大勢力持有 | 發生比例 | 第幾季發生 |', '|---|---|---|',
        reach('全部城（統一）', (r) => r.unified), reach('75% 以上', (r) => r.most), reach('超過一半', (r) => r.half), '',
        '| 項目 | 結果 |', '|---|---|',
        `| 終局最大勢力占比（%） | ${dist(b.runs.map((r) => r.leaderShare * 100))} |`,
        `| 終局還有城的勢力數 | ${dist(b.runs.map((r) => r.alive))} |`,
        `| 每季攻下城數 | ${dist(b.runs.map((r) => r.captures / b.seasons), 2)} |`,
        `| 每季倒戈城數 | ${dist(b.runs.map((r) => r.defections / b.seasons), 2)} |`,
        `| 完全沒事的季（占全部季 %） | ${dist(b.runs.map((r) => (r.quiet / b.seasons) * 100))} |`,
        `| 最長連續沒事季數 | ${dist(b.runs.map((r) => r.quietStreak))}，最多 ${Math.max(...b.runs.map((r) => r.quietStreak))} |`,
        `| 易主 4 次以上的城數 | ${dist(b.runs.map((r) => r.churnCities))} |`,
        `| 單城最多易主次數 | ${dist(b.runs.map((r) => r.churnMax))} |`, '',
        '| 勢力 | 開局城數 | 終局平均城數 | 終局最大的比例 | 終局沒有城的比例 | 曾失去最後一城 |', '|---|---|---|---|---|---|',
        ...nations.map((x) => `| ${x} | ${b.start[x] ?? 0} | ${mean(b.runs.map((r) => r.final[x] ?? 0)).toFixed(1)} | ${pct(b.runs.filter((r) => r.leader === x).length, n)} | ${pct(b.runs.filter((r) => !r.final[x]).length, n)} | ${pct(b.runs.filter((r) => r.exiled[x] !== undefined).length, n)} |`),
        '',
    ].join('\n');
}

const mergeArg = arg('merge');
if (mergeArg) {
    const parts = mergeArg.split(',').map((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as Batch);
    if (parts.some((p) => p.seasons !== parts[0].seasons)) throw new Error('各份季數不同，不能合併');
    const merged: Batch = { ...parts[0], runs: parts.flatMap((p) => p.runs) };
    if (new Set(merged.runs.map((r) => r.seed)).size !== merged.runs.length) throw new Error('種子重複，請檢查 --part');
    const text = report(merged);
    const md = arg('md');
    if (md) fs.writeFileSync(md, text, 'utf8');
    console.log(text);
} else {
    const [part, parts] = (arg('part') ?? '0/1').split('/').map(Number);
    const batch = simulate(Number(arg('seeds') ?? 1000), Number(arg('seasons') ?? 60), part, parts);
    const out = arg('out');
    if (out) fs.writeFileSync(out, JSON.stringify(batch), 'utf8');
    else console.log(report(batch));
}
