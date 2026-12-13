/**
 * server-replay-cpu-bench.ts — 伺服器重演 CPU 估算（PROG-2-11930，Grok H4）
 *
 * 用現有戰鬥核心（BattleController，cc 以測試替身載入）在 Node 跑整場戰鬥，
 * 量每場與每回合的 CPU 毫秒數，給 SRV-08 成本表用。
 * 執行：ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tools_node/bench/server-replay-cpu-bench.ts
 *（BENCH_RUNS、BENCH_TURNS 環境變數可調場數與回合上限；最後以 process.exit 結束，避免服務計時器讓程序不退出）
 *
 * Unity 對照：像在 Editor 外用 headless 跑 BattleSimulator 並用 Stopwatch 計時。
 */
import { EVENT_NAMES, Faction, TroopType } from '../../assets/scripts/core/config/Constants';
import { BattleController } from '../../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../../assets/scripts/core/models/GeneralUnit';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';
import { runSim36, SIM36_SEEDS, SIM36_STRATEGIES } from '../../tests/AcademyFullRunSim36.test';

const TURN_CAP = Number(process.env.BENCH_TURNS ?? 30);
const RUNS = Number(process.env.BENCH_RUNS ?? 30);

function lcg(seed: number): () => number {
    let s = seed >>> 0;
    return () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
}

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 0,
        str: 90, int: 70, lea: 85, pol: 50, cha: 60, luk: 50, tacticSlots: [],
    });
}

function runOne(seed: number): { cpuMs: number; turns: number } {
    services().initialize();
    services().session.setRandomSource(lcg(seed));
    const ctrl = new BattleController();
    ctrl.initBattle(general('zhang-fei', Faction.Player), general('lu-bu', Faction.Enemy));
    ctrl.placeGeneralOnBoard(2, 2);
    let ended = false;
    services().event.on(EVENT_NAMES.BattleEnded, () => { ended = true; });
    const types = [TroopType.Infantry, TroopType.Cavalry, TroopType.Archer];
    const t0 = process.cpuUsage();
    let turns = 0;
    for (; turns < TURN_CAP; turns++) {
        const tm = (ctrl as unknown as { turnManager: { enemyFood: number; playerFood?: number } }).turnManager;
        tm.enemyFood = 100000;
        tm.playerFood = 100000;
        ctrl.deployTroop(types[turns % types.length], turns % 5); // 玩家每回合出一隊，接近實戰兵力
        ctrl.resolvePlayerTurn();
        ctrl.resolveEnemyTurn();
        ctrl.finalizeEnemyTurn();
        if (ended) { turns++; break; }
    }
    const d = process.cpuUsage(t0);
    return { cpuMs: (d.user + d.system) / 1000, turns };
}

function pct(sorted: number[], p: number): number {
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

for (let i = 0; i < 5; i++) runOne(1000 + i); // 預熱，讓 V8 JIT 進入穩定狀態
const results = Array.from({ length: RUNS }, (_, i) => runOne(i + 1));
const ms = results.map(r => r.cpuMs).sort((a, b) => a - b);
const perTurn = results.map(r => r.cpuMs / Math.max(1, r.turns)).sort((a, b) => a - b);
// 培育：一局書院（入學到結業）逐步重跑，換算每一步（一筆培育命令）的 CPU
for (let i = 0; i < 3; i++) runSim36(SIM36_SEEDS[0], 0, 'random');
const trainPerStep: number[] = [];
for (const seed of SIM36_SEEDS) {
    for (const strategy of SIM36_STRATEGIES) {
        const t = process.cpuUsage();
        const r = runSim36(seed, 0, strategy);
        const d = process.cpuUsage(t);
        trainPerStep.push((d.user + d.system) / 1000 / Math.max(1, r.steps));
    }
}
trainPerStep.sort((a, b) => a - b);

console.log(JSON.stringify({
    trainCmdCpuMs: { median: +pct(trainPerStep, 0.5).toFixed(3), p95: +pct(trainPerStep, 0.95).toFixed(3) },
    node: process.version, turnCap: TURN_CAP, runs: RUNS,
    battleCpuMs: { median: +pct(ms, 0.5).toFixed(2), p95: +pct(ms, 0.95).toFixed(2), max: +ms[ms.length - 1].toFixed(2) },
    perTurnCpuMs: { median: +pct(perTurn, 0.5).toFixed(3), p95: +pct(perTurn, 0.95).toFixed(3) },
    avgTurns: +(results.reduce((a, r) => a + r.turns, 0) / RUNS).toFixed(1),
}, null, 2));
process.exit(0);
