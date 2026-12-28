/**
 * battle-regress-131458-235f2a6e09.ts — 戰鬥回歸：基準 131458dc39 對 235f2a6e09，開關全關時逐場比對。
 *
 * 執行（於 3klife 根目錄）：
 *   git worktree add --detach ../bA 131458dc39
 *   git worktree add --detach ../bB 235f2a6e09
 *   兩邊各做 ln -sfn <3klife>/node_modules <worktree>/node_modules
 *   ROSTER=<名冊快照 json 路徑，必填> npx ts-node --transpile-only tools_node/cloud-sim/battle-regress-131458-235f2a6e09.ts
 *
 * 可選環境變數：A_ROOT／B_ROOT（預設 ../bA、../bB）、STAGES（逗號分隔關卡 id）、MODES（預設 slow,guided,auto）、
 *   N（每種子場數，預設 5）、SEEDS（預設 20261227）、T（季數，預設 17）、OUT（輸出資料夾，預設 scratch/battle-regress-131458-235f2a6e09）
 *
 * 做法：把 battle-share.ts 複製進兩個 worktree 的 tools_node/cloud-sim，各自在根目錄執行
 *   （PERGAME=1、LUCK_CLASSIFY=1），逐場比對 G 行（勝負、回合、殘存單位數、部署數）與 RC 行（各亂數來源呼叫次數）。
 * 退出碼：0＝全部一致；1＝有不一致（明細在 OUT/diff.txt）；2＝執行失敗。
 * 不改遊戲程式；worktree 本身由執行者自行 remove。
 */
import * as cp from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const REPO = path.join(__dirname, '..', '..');
const env = process.env;
if (!env.ROSTER) {
    console.error('缺 ROSTER（名冊快照 json 路徑）');
    process.exit(2);
}
const ROSTER = path.resolve(env.ROSTER);
const ROOTS: Record<'A' | 'B', string> = {
    A: path.resolve(REPO, env.A_ROOT ?? '../bA'),
    B: path.resolve(REPO, env.B_ROOT ?? '../bB'),
};
const STAGES = (env.STAGES ?? 'encounter-001,theme-canyon-wakou,theme-flood-fancheng,theme-ambush-bowang').split(',');
const MODES = (env.MODES ?? 'slow,guided,auto').split(',');
const OUT = path.resolve(REPO, env.OUT ?? 'scratch/battle-regress-131458-235f2a6e09');
const TSNODE = path.join(REPO, 'node_modules', '.bin', 'ts-node');
const SRC = path.join(__dirname, 'battle-share.ts');

interface Game { g: string; rc: string }

function runOne(label: 'A' | 'B', stage: string, mode: string): string {
    const root = ROOTS[label];
    const dir = path.join(root, 'tools_node', 'cloud-sim');
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(SRC, path.join(dir, 'battle-share.ts'));
    const r = cp.spawnSync(TSNODE, [
        '--transpile-only', '-r', './tests/register-cc-test-stub.js', '-r', './tests/register-tsconfig-test-paths.js',
        '--project', 'tsconfig.test.json', 'tools_node/cloud-sim/battle-share.ts',
    ], {
        cwd: root,
        env: {
            ...env, ROSTER, STAGE: stage, MODES: mode, N: env.N ?? '5', SEEDS: env.SEEDS ?? '20261227',
            T: env.T ?? '17', PERGAME: '1', LUCK_CLASSIFY: '1',
        },
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
    });
    if (r.status !== 0) {
        throw new Error(`${label} ${stage} ${mode} 失敗 status=${r.status}\n${(r.stderr ?? '').slice(-800)}`);
    }
    fs.writeFileSync(path.join(OUT, `${label}-${stage}-${mode}.txt`), r.stdout);
    return r.stdout;
}

/** 解析輸出：每場一筆（G 行＋緊接的 RC 行），以 seed 為鍵 */
function parse(out: string): Map<string, Game> {
    const games = new Map<string, Game>();
    let lastG: { seed: string; line: string } | null = null;
    for (const line of out.split('\n')) {
        const g = /^G seed=(\d+) /.exec(line);
        if (g) { lastG = { seed: g[1], line }; continue; }
        const rc = /^RC seed=(\d+) /.exec(line);
        if (rc && lastG && lastG.seed === rc[1]) {
            games.set(rc[1], { g: lastG.line, rc: line });
            lastG = null;
        }
    }
    return games;
}

function main(): number {
    fs.mkdirSync(OUT, { recursive: true });
    const diffs: string[] = [];
    let total = 0;
    let matched = 0;
    for (const stage of STAGES) {
        for (const mode of MODES) {
            const outA = runOne('A', stage, mode);
            const outB = runOne('B', stage, mode);
            const ga = parse(outA);
            const gb = parse(outB);
            const seeds = new Set([...ga.keys(), ...gb.keys()]);
            for (const seed of seeds) {
                total += 1;
                const a = ga.get(seed);
                const b = gb.get(seed);
                if (!a || !b) {
                    diffs.push(`${stage} ${mode} seed=${seed} 只有一邊有結果`);
                } else if (a.g !== b.g || a.rc !== b.rc) {
                    diffs.push(`${stage} ${mode} seed=${seed}\n  A ${a.g} | ${a.rc}\n  B ${b.g} | ${b.rc}`);
                } else {
                    matched += 1;
                }
            }
            const resA = outA.split('\n').filter((l) => l.startsWith('RES '));
            const resB = outB.split('\n').filter((l) => l.startsWith('RES '));
            if (resA.join() !== resB.join()) diffs.push(`${stage} ${mode} 彙總行不同\n  A ${resA.join()}\n  B ${resB.join()}`);
        }
    }
    const report = [`場數 ${total}，一致 ${matched}，不一致 ${total - matched}`, ...diffs].join('\n');
    fs.writeFileSync(path.join(OUT, 'diff.txt'), report + '\n');
    console.log(report.split('\n').slice(0, 20).join('\n'));
    return total > 0 && matched === total ? 0 : 1;
}

try {
    process.exit(main());
} catch (e) {
    console.error(String(e));
    process.exit(2);
}
