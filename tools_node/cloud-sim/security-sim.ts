/**
 * security-sim — 治安設計試算（第三輪；只讀，不改遊戲；單行程，多條軌跡）。
 *
 * 輸入：多條 ten-year-regression run 的子結果（TRACES=逗號分隔的檔；每檔為 {origin, seed, result:{seasons}} 或 {seasons}）。
 * 遊戲正式函式：CityEconomy 的 clampMorale／MORALE_DELTA／INITIAL_MORALE，SortieDeploy 的 TALLY_SHORTAGE_FOOD_THRESHOLD。
 * 沒有正式函式的部分（民變判定、參數組、巡察與主動巡察假設）是本檔自寫的純函式，標明為「假設」。
 *
 * 用法（在含 tests/ 與 tsconfig.test.json 的工作樹執行，TS_NODE_PROJECT=tsconfig.test.json）：
 *   GAME_ROOT=<含 assets/ 的工作樹> TRACES=<a.json,b.json,...> SEEDS=300 node -r ts-node/register/transpile-only \
 *     tools_node/cloud-sim/security-sim.ts
 *   GROUPS_JSON / MANUAL_JSON 可覆蓋參數組（見下方預設）。
 *
 * 民變判定（假設）：
 *   roll：民心低於 line 時，每低 1 點 +REVOLT_SLOPE，封頂 maxP。
 *   streak：民心低於 line 連續 streak 季必民變；第 streak-1 季結束即顯示警告。
 * 巡察（假設）：trace＝軌跡實際有「內政:commerce」的季；sparse＝每年只算首次；always＝每季；never＝完全不巡察。
 *   巡察季糧足 +recov；非巡察季糧足 +offFood（預設 0，即提案原樣；設 1 則為現行基底的 foodEnough）。
 * 主動巡察（假設）：press={D,C,policy}。policy=warn：上一季結束已顯示警告（連續低於 streak-1 季）才按；always：每季按。
 *   按一次 +D 民心、花 C 銀；含免治安年（Y1–2）也可按；不回溯抵消已發生的民變（假設）。
 * 基準檢查：只套現行民心規則（季末糧足 +foodEnough／缺糧 −5、戰敗 −3、年終守城勝 +2），與 driver 的民心逐季比對。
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
const DEF_LOSS = Number(process.env.DEF_LOSS || 0); // 年終守城敗的民心：基底 defenseDefeat=−3 但 driver 只在部分季扣（未查明）；預設 0，−3 為敏感度
const GARRISON_LOW = 1500;        // 假設：守軍低於此數 = 出征掏空守軍（開局 3000 的一半）
const REVOLT_SLOPE = 0.02;        // 假設：roll 版，民心每低於門檻 1 點，民變機率 +2%
const REVOLT_MORALE_HIT = -10;    // 假設：民變後果民心 −10（人口 −3% 未追蹤）
const SEEDS = Number(process.env.SEEDS || 300);
const INCOME_LOW = 40;            // intel-cost-1231.md：季收入最低
const INCOME_MID = 90;            // intel-cost-1231.md：一般約 78～104，取中間

// ---- 參數組（提案；糧足 +3 為巡察季 recov）----
interface Press { D: number; C: number; policy: 'warn' | 'always' }
interface Group { key: string; name: string; line: number; recov: number; maxP: number; cool: number; garr: number; immune: number; mode?: 'roll' | 'streak'; streak?: number; defLoss?: number; offFood?: number; press?: Press }
const GROUPS: Group[] = process.env.GROUPS_JSON ? JSON.parse(process.env.GROUPS_JSON) : [
    { key: 'R9', name: '擲骰：門檻63、+3、上限50%、冷卻8、守軍−4', line: 63, recov: 3, maxP: 0.5, cool: 8, garr: -4, immune: 2, mode: 'roll' },
    { key: 'R9cur', name: 'r9 現行：糧足每季+3（非巡察季也+3）＋R9 門檻63、冷卻8、上限50%', line: 63, recov: 3, maxP: 0.5, cool: 8, garr: -4, immune: 2, mode: 'roll', offFood: 3 },
    { key: 'R11', name: '可預期：民心<60連3季必民變、冷卻12、+3、守軍−4', line: 60, recov: 3, maxP: 1, cool: 12, garr: -4, immune: 2, mode: 'streak', streak: 3 },
];

// ---- 主動巡察（第三輪新增）：基於 R11 的民變規則，只換成「主動安排巡察」行動 ----
const MANUAL: { D: number; C: number; policy: 'warn' | 'always' }[] = process.env.MANUAL_JSON ? JSON.parse(process.env.MANUAL_JSON) : (() => {
    const out: { D: number; C: number; policy: 'warn' | 'always' }[] = [];
    for (const D of [5, 8, 10]) for (const C of [10, 20, 30]) for (const policy of ['warn', 'always'] as const) out.push({ D, C, policy });
    return out;
})();
const manualGroup = (m: { D: number; C: number; policy: 'warn' | 'always' }): Group => ({
    key: `M+${m.D}/${m.C}銀/${m.policy === "warn" ? "警告才按" : "每季按"}`, name: `主動巡察 +${m.D}、${m.C}銀/次；${m.policy === 'warn' ? '警告才按' : '每季按'}；R11 民變規則`,
    line: 60, recov: 0, maxP: 1, cool: 12, garr: -4, immune: 2, mode: 'streak', streak: 3, press: { D: m.D, C: m.C, policy: m.policy },
});

type Patrol = 'sparse' | 'trace' | 'always' | 'never';
const PATROLS: { key: Patrol; label: string }[] = [
    { key: 'never', label: '完全不巡察' },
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

function patrolFlags(seasons: Season[], mode: Patrol): boolean[] {
    const seen = new Set<number>();
    return seasons.map((c) => {
        if (mode === 'never') return false;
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

interface RunOut { revolts: number; firstYear: number | null; earlyRevolt: boolean; presses: number }

/** g=null：現行規則（無民變）。g 有值：提案規則（糧足只在巡察季 +recov；守軍空虛扣分；民變判定；可選主動巡察）。 */
function run(g: Group | null, t: Traj, pf: boolean[], seed: number): RunOut {
    const r = rng(seed);
    const S = t.seasons;
    let morale = INITIAL_MORALE; let revolts = 0; let firstYear: number | null = null; let early = false; let cool = 0; let below = 0; let presses = 0;
    for (let i = 0; i < S.length; i++) {
        const cur = S[i];
        const prevFood = i === 0 ? cur.end.food : S[i - 1].end.food;
        const lost = cur.battles.some((b) => b.result === 'enemy-win');
        if (i > 0) {
            if (prevFood < FOOD_SHORT) morale = clampMorale(morale + MORALE_DELTA.foodShortage);
            else if (g === null) morale = clampMorale(morale + MORALE_DELTA.foodEnough);
            else if (pf[i]) morale = clampMorale(morale + g.recov);
            else morale = clampMorale(morale + (g.offFood ?? 0));
            if (lost) morale = clampMorale(morale + MORALE_ON_LOSS);
            if (cur.done.some((d) => d.startsWith('年終守城:') && d.endsWith(':勝'))) morale = clampMorale(morale + MORALE_ON_DEFENSE_WIN);
            if (cur.done.some((d) => d.startsWith('年終守城:') && d.endsWith(':敗'))) morale = clampMorale(morale + (g?.defLoss ?? DEF_LOSS));
        }
        if (g !== null) {
            if (i > 0 && cur.end.troops < GARRISON_LOW) morale = clampMorale(morale + g.garr);
            cool = Math.max(0, cool - 1);
            if (g.press && i > 0) {
                // warn：上一季結束已連續低於門檻 streak-1 季（即警告已顯示）才按
                const want = g.press.policy === 'always' || below >= (g.streak ?? 3) - 1;
                if (want) { morale = clampMorale(morale + g.press.D); presses++; }
            }
            if (g.mode === 'streak') {
                below = morale < g.line ? below + 1 : 0;
                if (below >= (g.streak ?? 3) && cool === 0 && cur.y > g.immune) {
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
    return { revolts, firstYear, earlyRevolt: early, presses };
}

function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const pct = (n: number, d: number) => `${(100 * n / d).toFixed(1)}%`;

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
process.stdout.write(`基準檢查：foodEnough=${MORALE_DELTA.foodEnough}（CityEconomy.ts:44）；現行規則重算民心與 driver 逐季最大差 = ${maxDiff}（0 表示一致）\n\n`);

// ---- 2. 提案 × 巡察假設；主動巡察 × 完全不巡察；每條軌跡 × SEEDS 次擲骰 ----
const cases: { label: string; g: Group | null; patrol: Patrol | null; name: string }[] = [
    { label: '現行', g: null, patrol: null, name: '無民變（對照）' },
    ...GROUPS.flatMap((g) => PATROLS.map((p) => ({ label: g.key, g, patrol: p.key, name: g.name }))),
    ...MANUAL.map((m) => ({ label: manualGroup(m).key, g: manualGroup(m), patrol: 'never' as Patrol, name: manualGroup(m).name })),
];

const rows: string[] = [];
rows.push('| 組別 | 參數 | 巡察假設 | 0次% | 中位 | 1～3次% | 首次年份(中位) | 最早是否<第3年 | 各軌跡中位範圍 | 按次/局 | 銀/局 |');
rows.push('|---|---|---|---|---|---|---|---|---|---|---|');
const distRows: string[] = [];
distRows.push('| 組別 | 巡察假設 | Y3 | Y4 | Y5 | Y6 | Y7 | Y8 | Y9 | Y10 | 整局無民變 |');
distRows.push('|---|---|---|---|---|---|---|---|---|---|---|');
for (const c of cases) {
    const counts: number[] = []; const firsts: number[] = []; let early = 0; const perTraj: number[] = [];
    const yearHist: Record<number, number> = {}; const presses: number[] = [];
    let games = 0;
    trajs.forEach((t, ti) => {
        const pf = patrolFlags(t.seasons, c.patrol ?? 'trace');
        const tc: number[] = [];
        for (let k = 0; k < SEEDS; k++) {
            const o = run(c.g, t, pf, 1000 + ti * 10007 + k);
            counts.push(o.revolts); tc.push(o.revolts); games++;
            presses.push(o.presses);
            if (o.firstYear !== null) { firsts.push(o.firstYear); yearHist[o.firstYear] = (yearHist[o.firstYear] ?? 0) + 1; }
            if (o.earlyRevolt) early++;
        }
        perTraj.push(med(tc));
    });
    const N = counts.length;
    const zero = counts.filter((n) => n === 0).length;
    const mid = counts.filter((n) => n >= 1 && n <= 3).length;
    const pLabel = c.patrol ? PATROLS.find((p) => p.key === c.patrol)!.label : '—';
    const range = `${Math.min(...perTraj)}～${Math.max(...perTraj)}`;
    const isManual = !!c.g?.press;
    const pressCol = isManual ? mean(presses).toFixed(1) : '—';
    const silverCol = isManual ? (mean(presses) * c.g!.press!.C).toFixed(0) : '—';
    rows.push(`| ${c.label} | ${c.name} | ${pLabel} | ${pct(zero, N)} | ${med(counts)} | ${pct(mid, N)} | ${firsts.length ? med(firsts) : '—'} | ${pct(early, N)} | ${range} | ${pressCol} | ${silverCol} |`);
    if (c.g && (c.label === 'R9' || c.label === 'R11' || c.label === '現行' || c.patrol === 'never')) {
        const yrs = [3, 4, 5, 6, 7, 8, 9, 10].map((y) => pct(yearHist[y] ?? 0, games));
        distRows.push(`| ${c.label} | ${pLabel} | ${yrs.join(' | ')} | ${pct(zero, N)} |`);
    }
}
process.stdout.write(rows.join('\n') + '\n\n');
process.stdout.write('首次民變年份分布（占全部局；只列 R9／R11／完全不巡察）：\n' + distRows.join('\n') + '\n');
const costCs = [...new Set(MANUAL.map((m) => m.C))];
process.stdout.write(`\n按一次成本占季收入：${costCs.map((C) => `${C}銀＝${(100 * C / INCOME_LOW).toFixed(0)}%(收入40)／${(100 * C / INCOME_MID).toFixed(0)}%(收入90)`).join('；')}\n`);
