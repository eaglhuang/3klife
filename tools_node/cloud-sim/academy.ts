/**
 * 第 4 項：學府 36 回合自動培育。直接用 tests/AcademyFullRunSim36.test.ts 的 runSim36（走正式引擎）。
 * 用法：node tools_node/cloud-sim/sim.js --script tools_node/cloud-sim/academy.ts [--n 每種練法局數] [--workers 4] [--out 檔]
 * 每種練法用同一批子嗣開局與種子，可成對比較。
 */
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as station from '../../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { ACADEMY_STAT_KEYS, type AcademyStateSnapshot, type AcademyStatKey } from '../../assets/scripts/core/systems/nurture/AcademyTypes';
import { academyGradeOf, academyRatingScore, midtermMissRatingDeduction } from '../../assets/scripts/core/systems/nurture/AcademyGraduation';
import { runSim36, sim36CalibrationStarts, type Sim36Strategy } from '../../tests/AcademyFullRunSim36.test';

const arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
type Pick = (s: AcademyStateSnapshot, start: Record<AcademyStatKey, number>, real: ReturnType<typeof station.stationAcademyCourses>) => AcademyStatKey;
const by = (f: (k: AcademyStatKey) => number): AcademyStatKey => ACADEMY_STAT_KEYS.reduce((a, k) => (f(k) > f(a) ? k : a), ACADEMY_STAT_KEYS[0]);

/** 前五種是 sim36 內建策略；其餘由 pick 指定當回合要練哪一科（精力不夠一樣先休息） */
const STYLES: Array<{ id: string; name: string; base: Sim36Strategy; pick?: Pick }> = [
    { id: 'rainbow', name: '追彩圈', base: 'rainbow' },
    { id: 'specialty', name: '追教官專長', base: 'specialty' },
    { id: 'rest-often', name: '常休息、五科輪流', base: 'rest-often' },
    { id: 'random', name: '隨便練', base: 'random' },
    { id: 'casual', name: '一般玩家', base: 'casual' },
    { id: 'single', name: '只練開局最強一科', base: 'rainbow', pick: (_s, st) => by((k) => st[k]) },
    { id: 'lowest', name: '永遠補最弱一科', base: 'rainbow', pick: (s) => by((k) => -s.stats[k]) },
    { id: 'top2', name: '主攻最強兩科、看加成選', base: 'rainbow', pick: (_s, st, r) => { const o = [...ACADEMY_STAT_KEYS].sort((a, b) => st[b] - st[a]).slice(0, 2); return r[o[1]].rainbowCount * 1000 + r[o[1]].bonusPct > r[o[0]].rainbowCount * 1000 + r[o[0]].bonusPct ? o[1] : o[0]; } },
    { id: 'highest', name: '永遠練目前最高一科', base: 'rainbow', pick: (s) => by((k) => s.stats[k]) },
    { id: 'rotate', name: '五科輪流、少休息', base: 'rainbow', pick: (s) => ACADEMY_STAT_KEYS[s.currentTurn % ACADEMY_STAT_KEYS.length] },
];
let pick: Pick | null = null; let start: Record<AcademyStatKey, number>;
const original = station.stationAcademyCourses;
// 只在策略選課（chooseAction）那一次換掉「看起來最好」的科目；結算、預覽、引擎內部都拿原本的站位
(station as any).stationAcademyCourses = (s: AcademyStateSnapshot) => {
    const real = original(s);
    if (!pick || !new Error().stack?.split('\n').slice(2, 3).join('').includes('chooseAction')) return real;
    const k = pick(s, start, real);
    return { ...real, [k]: { ...real[k], rainbowCount: 99 } };
};

interface Row { i: number; st: string; g: string; score: number; total: number; max: number; top2: number; rb: number; fail: number; rest: number; missed: boolean; grad: boolean; share: number }
async function main(): Promise<void> {
    const n = Number(arg('n', '1200')); const W = Number(arg('workers', '4')); const base = arg('out', 'temp/cloud-sim-academy.json');
    const seed = arg('seed', 'cloud-20261225');
    if (arg('shard', '')) {
        const starts = sim36CalibrationStarts(); const rows: string[] = []; const say = process.stdout.write.bind(process.stdout); void say;
        console.log = () => undefined; console.warn = () => undefined;
        for (let i = Number(arg('shard', '0')); i < n; i += W) for (const s of STYLES) {
            pick = s.pick ?? null; start = starts[i % starts.length];
            // 開局好感 0／40、第幾屆再入學 0～5 輪流；整局機制全開
            const r = runSim36(`${seed}-${i}`, i % 2 ? 40 : 0, s.base, start, { full: true, cohort: Math.floor(i / 2) % 6 });
            const d = midtermMissRatingDeduction(r.midtermMissed); const v = ACADEMY_STAT_KEYS.map((k) => r.finalStats[k]).sort((a, b) => b - a);
            const t = ACADEMY_STAT_KEYS.map((k) => r.trainByStat[k]);
            rows.push(JSON.stringify({ i, st: s.id, g: academyGradeOf(r.finalStats, d), score: academyRatingScore(r.finalStats, d), total: v.reduce((a, b) => a + b, 0), max: v[0], top2: v[0] + v[1], rb: r.rainbowTrains, fail: r.failures, rest: r.rests, missed: r.midtermMissed, grad: r.graduated, share: Math.max(...t) / Math.max(1, r.trains) } as Row));
        }
        fs.writeFileSync(arg('part', ''), rows.join('\n')); process.exit(0);
    }
    fs.mkdirSync(path.dirname(base), { recursive: true });
    const parts = Array.from({ length: W }, (_, k) => `${base}.part${k}`);
    await Promise.all(parts.map((p, k) => new Promise<void>((ok, bad) => {
        spawn(process.execPath, [path.join(__dirname, 'sim.js'), ...process.argv.slice(2), '--shard', String(k), '--part', p], { stdio: ['ignore', 'ignore', 'inherit'] })
            .on('exit', (c) => (c === 0 ? ok() : bad(new Error(`分片 ${k} 失敗`))));
    })));
    const rows: Row[] = parts.flatMap((p) => { const t = fs.readFileSync(p, 'utf-8').split('\n').map((l) => JSON.parse(l)); fs.unlinkSync(p); return t; }).sort((a, b) => a.i - b.i);
    const avg = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length; const q = (v: number[], p: number): number => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))];
    const g = new Map(STYLES.map((s) => [s.id, rows.filter((r) => r.st === s.id)]));
    const table = STYLES.map((s) => {
        const r = g.get(s.id)!; const pc = (x: string): number => r.filter((y) => y.g === x).length / r.length;
        return { id: s.id, name: s.name, n: r.length, S: pc('S'), A: pc('A'), B: pc('B'), C: pc('C'), score: avg(r.map((x) => x.score)), scoreP10: q(r.map((x) => x.score), 0.1), scoreP50: q(r.map((x) => x.score), 0.5), scoreP90: q(r.map((x) => x.score), 0.9), total: avg(r.map((x) => x.total)), max: avg(r.map((x) => x.max)), top2: avg(r.map((x) => x.top2)), rainbow: avg(r.map((x) => x.rb)), fail: avg(r.map((x) => x.fail)), rest: avg(r.map((x) => x.rest)), missed: avg(r.map((x) => (x.missed ? 1 : 0))), grad: avg(r.map((x) => (x.grad ? 1 : 0))), share: avg(r.map((x) => x.share)) };
    });
    // 同一個孩子、同一個種子：練法兩兩比評級分數，平手算半勝；best＝九種練法裡單獨最高
    const duel = STYLES.map((a) => STYLES.map((b) => avg(g.get(a.id)!.map((x, i) => { const y = g.get(b.id)![i]; return x.score > y.score ? 1 : x.score === y.score ? 0.5 : 0; }))));
    const best = STYLES.map((a) => avg(g.get(a.id)!.map((x, i) => (STYLES.every((b) => b.id === a.id || g.get(b.id)![i].score < x.score) ? 1 : 0))));
    fs.writeFileSync(base, JSON.stringify({ n, seed, games: rows.length, table, duel, best }, null, 1));
    for (const [i, t] of table.entries()) process.stdout.write(`${t.name}\tS${(t.S * 100).toFixed(1)} A${(t.A * 100).toFixed(1)} B${(t.B * 100).toFixed(1)} C${(t.C * 100).toFixed(1)}\t分${t.score.toFixed(1)}(${t.scoreP10}/${t.scoreP50}/${t.scoreP90})\t總${t.total.toFixed(0)} 最高科${t.max.toFixed(0)}\t彩${t.rainbow.toFixed(1)} 失${t.fail.toFixed(1)} 休${t.rest.toFixed(1)}\t期中未達${(t.missed * 100).toFixed(1)}%\t單科占${(t.share * 100).toFixed(0)}%\t獨贏${(best[i] * 100).toFixed(1)}%\t對戰${duel[i].map((x) => (x * 100).toFixed(0)).join('/')}\n`);
    process.stdout.write(`共 ${rows.length} 局 → ${base}\n`);
    process.exit(0);
}
main().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exit(1); });
