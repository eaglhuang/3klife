/**
 * security-sim — 治安設計試算（只讀，不改遊戲；單行程）。
 *
 * 輸入：TenYearPlayDriver 的逐季結果 JSON（TEN_OUT 輸出；每季 end.food／troops／morale、battles、done）。
 * 遊戲正式函式：CityEconomy 的 clampMorale／MORALE_DELTA／INITIAL_MORALE／applyPopulationRout，
 *               TALLY_SHORTAGE_FOOD_THRESHOLD（SortieDeploy）。
 * 沒有正式函式的部分（民變判定、三案規則）是本檔自寫的純函式，標明為「假設」。
 *
 * 用法：
 *   GAME_ROOT=<含 assets/ 的遊戲根目錄> TRACE=<ten-fy1.json> node -r ts-node/register/transpile-only \
 *     tools_node/cloud-sim/security-sim.ts
 *
 * 基準檢查：只套現行民心規則（季末糧足 +3／缺糧 −5），與 driver 的民心逐季比對，應幾乎完全相同。
 */
import { readFileSync } from 'fs';
import { join } from 'path';

const GAME_ROOT = process.env.GAME_ROOT || '';
const TRACE = process.env.TRACE || '';
if (!GAME_ROOT || !TRACE) { process.stderr.write('需要 GAME_ROOT 與 TRACE 環境變數\n'); process.exit(2); }

const CE = require(join(GAME_ROOT, 'assets/scripts/core/systems/CityEconomy'));
const SD = require(join(GAME_ROOT, 'assets/scripts/core/systems/SortieDeploy'));
const { clampMorale, MORALE_DELTA, INITIAL_MORALE, applyPopulationRout } = CE;
const FOOD_SHORT: number = SD.TALLY_SHORTAGE_FOOD_THRESHOLD;

// ---- 既有規則（遊戲已有）----
// 戰敗民心 −3：BattleAftermath.ts:41 moraleOnLoss；trace 顯示一季最多扣一次（Y9S4 兩場敗仗只扣 3，未查明原因）
const MORALE_ON_LOSS = -3;
const MORALE_ON_DEFENSE_WIN = 2; // defense-battle.json moraleOnVictory

// ---- 假設參數（全部用既有欄位：民心、守軍人數、糧草、季末結果）----
const GARRISON_LOW = 1500;      // 守軍低於此數 = 出征掏空守軍（開局 3000 的一半）
const PENALTY_GARRISON = -4;    // 守軍空虛：季末民心 −4（新規則）
const PATROL_RECOVERY = 3;      // 方案 B：只有市集巡察（內政 commerce）那季才回升 +3
const REVOLT_LINE = Number(process.env.REVOLT_LINE || 60); // 民變門檻（沿用 GROWTH_PIVOT 40）
const REVOLT_MAX_P = 0.5;       // 民變最高機率
const REVOLT_MORALE_HIT = -10;  // 民變後果：民心 −10（人口另扣 3%，此處不追蹤）
const REVOLT_COOLDOWN = Number(process.env.COOLDOWN || 4); // 民變後幾季內不再擲骰（4＝一年最多一次）
const SEEDS = Number(process.env.SEEDS || 500);

interface Season { y: number; s: number; end: { food: number; troops: number; morale: number }; battles: { result: string }[]; done: string[] }
const trace = JSON.parse(readFileSync(TRACE, 'utf8'));
const seasons: Season[] = trace.seasons;

function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** 民變機率（假設）：民心低於門檻才有；越低越高，封頂 REVOLT_MAX_P */
export function revoltChance(morale: number): number {
    return morale < REVOLT_LINE ? Math.min(REVOLT_MAX_P, REVOLT_MAX_P * (REVOLT_LINE - morale) / REVOLT_LINE) : 0;
}

// 方案：baseline＝現行規則（對照，無民變）；A＝加守軍空虛扣分＋民變擲骰；B＝A 加上「只有巡察季才回升」
type Scheme = 'baseline' | 'A' | 'B';
interface RunOut { revolts: number; firstYear: number | null; moraleTrace: number[]; reasons: string[] }

function run(scheme: Scheme, seed: number): RunOut {
    const r = rng(seed);
    let morale = INITIAL_MORALE;
    let revolts = 0; let firstYear: number | null = null; let cool = 0;
    const moraleTrace: number[] = []; const reasons: string[] = [];
    for (let i = 0; i < seasons.length; i++) {
        const cur = seasons[i];
        const prevFood = i === 0 ? cur.end.food : seasons[i - 1].end.food;
        const patrol = cur.done.some((d) => d === '內政:commerce');
        const lost = cur.battles.some((b) => b.result === 'enemy-win');
        // 季末結算：與遊戲同一公式（糧足 +3／缺糧 −5）；方案 B 只有巡察季才回升
        if (i > 0) {
            const short = prevFood < FOOD_SHORT;
            if (short) morale = clampMorale(morale + MORALE_DELTA.foodShortage);
            else if (scheme !== 'B') morale = clampMorale(morale + MORALE_DELTA.foodEnough);
            else if (patrol) morale = clampMorale(morale + PATROL_RECOVERY);
        }
        // 戰敗（既有規則）：一季最多 −3。第一季沒有季末結算，與 trace 一致不計
        if (i > 0 && lost) morale = clampMorale(morale + MORALE_ON_LOSS);
        // 年終守城勝：+2（defense-battle.json moraleOnVictory）
        if (i > 0 && cur.done.some((d) => d.startsWith('年終守城:') && d.endsWith(':勝'))) morale = clampMorale(morale + MORALE_ON_DEFENSE_WIN);
        if (scheme !== 'baseline') {
            if (cur.end.troops < GARRISON_LOW) morale = clampMorale(morale + PENALTY_GARRISON);
            const p = cool > 0 ? 0 : revoltChance(morale);
            cool = Math.max(0, cool - 1);
            if (p > 0 && r() < p) {
                revolts++; cool = REVOLT_COOLDOWN;
                if (firstYear === null) firstYear = cur.y;
                morale = clampMorale(morale + REVOLT_MORALE_HIT);
                if (reasons.length < 3) reasons.push(`Y${cur.y}S${cur.s} 守軍 ${cur.end.troops}、民心 ${morale}`);
            }
        }
        moraleTrace.push(morale);
    }
    return { revolts, firstYear, moraleTrace, reasons };
}

// ---- 1. 基準檢查：現行規則 vs driver 民心 ----
const base = run('baseline', 1);
let maxDiff = 0;
seasons.forEach((s, i) => { maxDiff = Math.max(maxDiff, Math.abs(base.moraleTrace[i] - s.end.morale)); });
process.stdout.write(`基準檢查：現行規則重算民心與 driver 逐季最大差 = ${maxDiff}（0 表示一致）\n`);
process.stdout.write(`trace 季數 ${seasons.length}，缺糧季（食<${FOOD_SHORT}）= ${seasons.filter((s) => s.end.food < FOOD_SHORT).length}，守軍<${GARRISON_LOW} 季 = ${seasons.filter((s) => s.end.troops < GARRISON_LOW).length}，有敗仗季 = ${seasons.filter((s) => s.battles.some((b) => b.result === 'enemy-win')).length}，市集巡察季 = ${seasons.filter((s) => s.done.includes('內政:commerce')).length}\n`);

// ---- 2. 三案 × 多種子（同一條玩家軌跡，只換民變擲骰）----
const schemes: { key: Scheme; name: string; rule: string }[] = [
    { key: 'baseline', name: '現行（對照）', rule: '民心：季末糧足+3、缺糧−5、戰敗−3；沒有民變' },
    { key: 'A', name: 'A 守軍空虛扣分', rule: `在現行上：季末守軍<1500 再−4；民心<${REVOLT_LINE} 擲骰民變（機率最高 50%，越低越高；一年最多一次）` },
    { key: 'B', name: 'B 巡察才回補', rule: `同 A，但糧足的 +3 只在「市集巡察」季才給（其餘季不回升）；民心<${REVOLT_LINE} 擲骰` },
];
const rows: string[] = [];
rows.push('| 方案 | 規則（一句話） | 十年民變中位數 | 平均 | 0次 | 1～3次 | 4次以上 | 首次民變年（中位） |');
rows.push('|---|---|---|---|---|---|---|---|');
const detail: string[] = [];
for (const sc of schemes) {
    const counts: number[] = []; const firsts: number[] = []; let sample: string[] = [];
    for (let k = 0; k < SEEDS; k++) {
        const o = run(sc.key, 1000 + k);
        counts.push(o.revolts);
        if (o.firstYear !== null) firsts.push(o.firstYear);
        if (k === 0) sample = o.reasons;
    }
    const sorted = [...counts].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
    const pct = (f: (n: number) => boolean) => (100 * counts.filter(f).length / counts.length).toFixed(1) + '%';
    const firstMed = firsts.length ? [...firsts].sort((a, b) => a - b)[Math.floor(firsts.length / 2)] : '—';
    rows.push(`| ${sc.name} | ${sc.rule} | ${med} | ${mean.toFixed(2)} | ${pct((n) => n === 0)} | ${pct((n) => n >= 1 && n <= 3)} | ${pct((n) => n >= 4)} | ${firstMed} |`);
    detail.push(`${sc.name} 玩家看到的原因範例：${sample.join('；') || '（本種子無民變）'}`);
}
process.stdout.write('\n' + rows.join('\n') + '\n\n' + detail.join('\n') + '\n');
