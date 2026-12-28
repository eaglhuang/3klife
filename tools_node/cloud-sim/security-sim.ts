/**
 * security-sim — 治安設計試算（第二輪；只讀，不改遊戲；單行程，多條軌跡）。
 *
 * 輸入：多條 TenYearPlayDriver 軌跡（TRACES=逗號分隔的檔；每檔為 TEN_OUT 格式 {seasons}，
 *       或 ten-year-regression run 的子結果 {origin, seed, result:{seasons}}）。
 * 遊戲正式函式：CityEconomy 的 clampMorale／MORALE_DELTA／INITIAL_MORALE，SortieDeploy 的 TALLY_SHORTAGE_FOOD_THRESHOLD。
 * 沒有正式函式的部分（民變判定、參數組、巡察假設）是本檔自寫的純函式，標明為「假設」。
 *
 * 用法：
 *   GAME_ROOT=<含 assets/ 的遊戲根目錄> TRACES=<a.json,b.json,...> SEEDS=300 node -r ts-node/register/transpile-only \
 *     tools_node/cloud-sim/security-sim.ts
 *   GROUPS_JSON='[{"key":"X","name":"…","line":60,"recov":3,"maxP":0.5,"cool":4,"garr":-4,"immune":2}]' 可換參數組。
 *
 * 民變機率（假設）：民心低於門檻 line 時，每低 1 點 +SLOPE，封頂 maxP。
 * 巡察假設：trace＝軌跡實際有「內政:commerce」的季；sparse＝每年只算第一次巡察（少巡察）；always＝每季都算（勤巡察，上界）。
 * 基準檢查：只套現行民心規則（季末糧足 +3／缺糧 −5、戰敗 −3、年終守城勝 +2），與 driver 的民心逐季比對。
 */
import { readFileSync } from 'fs';
import { basename, join } from 'path';

const GAME_ROOT = process.env.GAME_ROOT || '';
const TRACES = (process.env.TRACES || process.env.TRACE || '').split(',').map((s) => s.trim()).filter(Boolean);
if (!GAME_ROOT || TRACES.length === 0) { process.stderr.write('需要 GAME_ROOT 與 TRACES 環境變數\n'); process.exit(2); }

const CE = require(join(GAME_ROOT, 'assets/scripts/core/systems/CityEconomy'));
const SD = require(join(GAME_ROOT, 'assets/scripts/core/systems/SortieDeploy'));
const { clampMorale, MORALE_DELTA, INITIAL_MORALE } = CE;
const FOOD_SHORT: number = SD.TALLY_SHORTAGE_FOOD_THRESHOLD;

// ---- 既有規則（遊戲已有）----
const MORALE_ON_LOSS = -3;        // BattleAftermath.ts:41；trace 顯示一季最多扣一次
const MORALE_ON_DEFENSE_WIN = 2;  // defense-battle.json moraleOnVictory
const DEF_LOSS = Number(process.env.DEF_LOSS || 0); // 年終守城敗的民心（未查明；預設 0）
const GARRISON_LOW = 1500;        // 假設：守軍低於此數 = 出征掏空守軍（開局 3000 的一半）
const REVOLT_SLOPE = 0.02;        // 假設：民心每低於門檻 1 點，民變機率 +2%
const REVOLT_MORALE_HIT = -10;    // 假設：民變後果民心 −10（人口 −3% 未追蹤）
const SEEDS = Number(process.env.SEEDS || 300);

// ---- 參數組（假設；可用 GROUPS_JSON 覆蓋）----
interface Group { key: string; name: string; line: number; recov: number; maxP: number; cool: number; garr: number; immune: number; mode?: 'roll' | 'streak'; streak?: number; defLoss?: number }
const GROUPS: Group[] = process.env.GROUPS_JSON ? JSON.parse(process.env.GROUPS_JSON) : [
    { key: 'G1', name: '門檻60 回升+3 上限50% 冷卻4季 守軍−4 Y1–2免', line: 60, recov: 3, maxP: 0.5, cool: 4, garr: -4, immune: 2 },
    { key: 'G2', name: '門檻65 回升+3 上限50% 冷卻2季 守軍−4 Y1–2免', line: 65, recov: 3, maxP: 0.5, cool: 2, garr: -4, immune: 2 },
    { key: 'G3', name: '門檻60 回升+2 上限60% 冷卻3季 守軍−2 Y1–2免', line: 60, recov: 2, maxP: 0.6, cool: 3, garr: -2, immune: 2 },
];

type Patrol = 'sparse' | 'trace' | 'always';
const PATROLS: { key: Patrol; label: string }[] = [
    { key: 'sparse', label: '少巡察（每年首次）' },
    { key: 'trace', label: '一般（軌跡實際）' },
    { key: 'always', label: '勤巡察（每季）' },
];

interface Season { y: number; s: number; end: { food: number; troops: number; morale: number }; battles: { result: string }[]; done: string[] }
interface Traj { name: string; seasons: Season[] }

function loadTrace(f: string): Traj | null {
    const j = JSON.parse(readFileSync(f, 'utf8'));
    if (j.crashed) { process.stdout.write(`略過（子行程失敗）：${basename(f)}\n`); return null; }
    const seasons: Season[] = j.seasons ?? j.result?.seasons;
    const origin = j.origin ?? j.result?.origin ?? '';
    const seed = j.seed ?? j.result?.seed ?? '';
    return { name: origin ? `${origin}-${seed}` : basename(f), seasons };
}
const trajs = TRACES.map(loadTrace).filter((t): t is Traj => t !== null);

function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function patrolFlags(seasons: Season[], mode: Patrol): boolean[] {
    const seen = new Set<number>();
    return seasons.map((c) => {
        if (mode === 'always') return true;
        const p = c.done.includes('內政:commerce');
        if (mode === 'trace') return p;
        if (p && !seen.has(c.y)) { seen.add(c.y); return true; }
        return false;
    });
}

export function revoltChance(morale: number, g: Group): number {
    return morale < g.line ? Math.min(g.maxP, REVOLT_SLOPE * (g.line - morale)) : 0;
}

interface RunOut { revolts: number; firstYear: number | null; earlyRevolt: boolean }

/** g=null：現行規則（無民變）。g 有值：現行上加 守軍空虛扣分、巡察季才回升、民變擲骰。 */
function run(g: Group | null, t: Traj, pf: boolean[], seed: number): RunOut {
    const r = rng(seed);
    const S = t.seasons;
    let morale = INITIAL_MORALE; let revolts = 0; let firstYear: number | null = null; let early = false; let cool = 0; let below = 0;
    for (let i = 0; i < S.length; i++) {
        const cur = S[i];
        const prevFood = i === 0 ? cur.end.food : S[i - 1].end.food;
        const lost = cur.battles.some((b) => b.result === 'enemy-win');
        if (i > 0) {
            if (prevFood < FOOD_SHORT) morale = clampMorale(morale + MORALE_DELTA.foodShortage);
            else if (g === null) morale = clampMorale(morale + MORALE_DELTA.foodEnough);
            else if (pf[i]) morale = clampMorale(morale + g.recov);
            if (lost) morale = clampMorale(morale + MORALE_ON_LOSS);
            if (cur.done.some((d) => d.startsWith('年終守城:') && d.endsWith(':勝'))) morale = clampMorale(morale + MORALE_ON_DEFENSE_WIN);
            if (cur.done.some((d) => d.startsWith('年終守城:') && d.endsWith(':敗'))) morale = clampMorale(morale + (g?.defLoss ?? DEF_LOSS));
        }
        if (g !== null) {
            if (i > 0 && cur.end.troops < GARRISON_LOW) morale = clampMorale(morale + g.garr);
            cool = Math.max(0, cool - 1);
            if (g.mode === 'streak') {
                below = morale < g.line ? below + 1 : 0;
                if (below >= (g.streak ?? 2) && cool === 0 && cur.y > g.immune) {
                    revolts++; cool = g.cool; below = 0;
                    if (firstYear === null) firstYear = cur.y;
                    if (cur.y <= 2) early = true;
                    morale = clampMorale(morale + REVOLT_MORALE_HIT);
                }
                continue;
            }
            const p = cool > 0 || cur.y <= g.immune ? 0 : revoltChance(morale, g);
            if (p > 0 && r() < p) {
                revolts++; cool = g.cool;
                if (firstYear === null) firstYear = cur.y;
                if (cur.y <= 2) early = true;
                morale = clampMorale(morale + REVOLT_MORALE_HIT);
            }
        }
    }
    return { revolts, firstYear, earlyRevolt: early };
}

const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

// ---- 0. 軌跡假設 ----
process.stdout.write(`軌跡 ${trajs.length} 條：${trajs.map((t) => t.name).join('、')}\n`);
for (const t of trajs) {
    const S = t.seasons;
    process.stdout.write(`  ${t.name}：季數 ${S.length}，缺糧季 ${S.filter((s) => s.end.food < FOOD_SHORT).length}，守軍<${GARRISON_LOW} 季 ${S.filter((s) => s.end.troops < GARRISON_LOW).length}，敗仗季 ${S.filter((s) => s.battles.some((b) => b.result === 'enemy-win')).length}，巡察季（實際）${S.filter((s) => s.done.includes('內政:commerce')).length}\n`);
}

// ---- 1. 基準檢查：現行規則重算民心 vs driver ----
let maxDiff = 0;
for (const t of trajs) {
    const S = t.seasons; let morale = INITIAL_MORALE;
    S.forEach((cur, i) => {
        const prevFood = i === 0 ? cur.end.food : S[i - 1].end.food;
        if (i > 0) {
            if (prevFood < FOOD_SHORT) morale = clampMorale(morale + MORALE_DELTA.foodShortage);
            else morale = clampMorale(morale + MORALE_DELTA.foodEnough);
            if (cur.battles.some((b) => b.result === 'enemy-win')) morale = clampMorale(morale + MORALE_ON_LOSS);
            if (cur.done.some((d) => d.startsWith('年終守城:') && d.endsWith(':勝'))) morale = clampMorale(morale + MORALE_ON_DEFENSE_WIN);
            if (cur.done.some((d) => d.startsWith('年終守城:') && d.endsWith(':敗'))) morale = clampMorale(morale + DEF_LOSS);
        }
        maxDiff = Math.max(maxDiff, Math.abs(morale - cur.end.morale));
    });
}
process.stdout.write(`基準檢查：現行規則重算民心與 driver 逐季最大差 = ${maxDiff}（0 表示一致）\n\n`);

// ---- 2. 參數組 × 巡察假設；每條軌跡 × SEEDS 次擲骰 ----
const rows: string[] = [];
rows.push('| 組別 | 參數 | 巡察假設 | 0次% | 中位 | 1～3次% | 首次年份(中位) | 最早是否<第3年 | 各軌跡中位範圍 |');
rows.push('|---|---|---|---|---|---|---|---|---|');
const pct = (n: number, d: number) => `${(100 * n / d).toFixed(1)}%`;

const cases: { label: string; g: Group | null; patrol: Patrol | null; name: string }[] = [
    { label: '現行', g: null, patrol: null, name: '無民變（對照）' },
    ...GROUPS.flatMap((g) => PATROLS.map((p) => ({ label: g.key, g, patrol: p.key, name: g.name }))),
];
for (const c of cases) {
    const counts: number[] = []; const firsts: number[] = []; let early = 0; const perTraj: number[] = [];
    trajs.forEach((t, ti) => {
        const pf = patrolFlags(t.seasons, c.patrol ?? 'trace');
        const tc: number[] = [];
        for (let k = 0; k < SEEDS; k++) {
            const o = run(c.g, t, pf, 1000 + ti * 10007 + k);
            counts.push(o.revolts); tc.push(o.revolts);
            if (o.firstYear !== null) firsts.push(o.firstYear);
            if (o.earlyRevolt) early++;
        }
        perTraj.push(med(tc));
    });
    const N = counts.length;
    const zero = counts.filter((n) => n === 0).length;
    const mid = counts.filter((n) => n >= 1 && n <= 3).length;
    const pLabel = c.patrol ? PATROLS.find((p) => p.key === c.patrol)!.label : '—';
    const range = `${Math.min(...perTraj)}～${Math.max(...perTraj)}`;
    rows.push(`| ${c.label} | ${c.name} | ${pLabel} | ${pct(zero, N)} | ${med(counts)} | ${pct(mid, N)} | ${firsts.length ? med(firsts) : '—'} | ${pct(early, N)} | ${range} |`);
}
process.stdout.write(rows.join('\n') + '\n');
