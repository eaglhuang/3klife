/**
 * ougi-winrate-sim.ts — 第一代 vs 第二代 配對勝率差模擬（奧義／孩子出生技能繼承平衡檢查）
 *
 * 用法（單執行緒，不開平行）：
 *   npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
 *     --project tsconfig.test.json tools_node/ougi-winrate-sim.ts --pairs 300 --seed-start 1 --opponent <武將id|auto> --out <結果檔.json>
 *
 * 參數：--pairs N（預設 300）、--seed-start（預設 1）、--opponent（武將 id；省略或 auto＝先掃候選挑第一代勝率最接近 50% 者）、
 *       --out 結果檔路徑、--scan-games（每個候選的掃描局數，預設 10）、--scan-candidates（候選數，預設 8）。
 *
 * 做法（配對種子）：同一個種子 → 同一組父母與同一個對手、同一條戰鬥亂數，
 *   第一代＝父親本人，第二代＝官方 BreedingSystem.createChild（內含 inheritChildSkills）產生的孩子，各打一次。
 *   以每對的差（第二代得分 − 第一代得分）算平均與標準誤，比兩組獨立抽樣的誤差小很多。得分：勝 1、平 0.5、負 0。
 *
 * 戰鬥入口：正式戰鬥場景（BattleController）依賴 Cocos 場景，Node 下無法無畫面整場跑；
 *   本腳本使用正式「自動」鈕／極速決戰／戰票重演共用的無畫面解算 core/systems/AutoResolve.quickResolveOutcome
 *   （經 QuickSortieController.quickSortieSide 組陣容），不另寫簡化戰鬥，也不改戰鬥核心。
 *   注意：該解算只看 武／統／智／魅 與兵力，看不到技能、戰法、奧義，
 *   所以孩子的 skillId／tacticSlots 只會被記錄、不會影響勝負；差值反映的是屬性面，不是技能面。
 *
 * 【舊結果無效】scratchpad/ougi-sim-300-probe.json（差值 −42.5 個百分點）比的是剛出生、尚未成長的孩子與成年父親，
 *   原因：兩代成長狀態不同（孩子只有出生天賦，父親是成年卡面數值），該結果不能用來判斷平衡；檔案保留不刪。
 *
 * 【兩代同成長狀態】第二代走正式成長流程再比：createChild → unveilGeneral（5 歲開獎）→ chooseFate(accept)
 *   → createNurtureSession → executeRound ×36（排程用正式 resolveAutoSchedule，手動回合、無自動培育懲罰、無教官）
 *   → graduate → buildBattleConfig（戰場實際讀取的屬性：實力層 ÷ PROWESS_PER_BATTLE_STAT × 巔峰曲線倍率）。
 *   第一代（父親）同樣過 buildBattleConfig（成年卡面數值）。沒有自訂成長公式。
 *
 * 停止規則（總PM 定）：先跑 300 對，回報差值與 95% 信賴區間（配對差的標準誤 ×1.96，單位百分點）。
 *   區間上限 < 3 個百分點（且下限 > -3）＝通過；
 *   區間下限 > 3（或上限 < -3）＝停下，告訴總PM；
 *   區間跨過 3 ＝ 加到 1000 對再判一次（已到 1000 仍跨過則回報「無法判定」）。
 */
/* eslint-disable @typescript-eslint/no-require-imports */
import * as fs from 'fs';
import * as path from 'path';
import { createChild, type BreedingGeneral, type EpBreakdown } from '../assets/scripts/core/systems/BreedingSystem';
import { quickResolveOutcome } from '../assets/scripts/core/systems/AutoResolve';
import { quickSortieSide } from '../assets/scripts/ui/core/QuickSortieController';
import { unveilGeneral, chooseFate, UNVEILING_AGE, type UnveilingGeneral } from '../assets/scripts/core/systems/Unveiling';
import { createNurtureSession, executeRound, graduate, NURTURE_TOTAL_ROUNDS } from '../assets/scripts/core/systems/NurtureSystem';
import { resolveAutoSchedule } from '../assets/scripts/core/systems/AutoNurture';
import { buildBattleConfig } from '../assets/scripts/core/systems/BattleRoster';
import { Faction } from '../assets/scripts/shared/CommonEnums';

export const THRESHOLD_PP = 3;
export const EXTEND_TO = 1000;

export interface PairRecord {
    seed: number;
    father: string;
    mother: string;
    gen1: 'win' | 'draw' | 'loss';
    gen2: 'win' | 'draw' | 'loss';
    childHasSkill: boolean;
}

export interface SimSummary {
    pairs: number;
    opponent: string;
    gen1Rate: number;
    gen2Rate: number;
    diffPp: number;
    sePp: number;
    ciLowPp: number;
    ciHighPp: number;
    verdict: 'PASS' | 'STOP' | 'EXTEND_TO_1000' | 'INCONCLUSIVE';
}

/** 小型可重現亂數（mulberry32） */
export function makeRng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const FIXED_EP: EpBreakdown = {
    ep: 100, resonance: 0, outcross: 0, affinity: 0, vitalityFull: 0, fate: 0, topTag: null, topTagCount: 0, familyTradition: false, rating: 'B',
};

type Gen = BreedingGeneral & { id: string; str?: number; int?: number; lea?: number; cha?: number; hp: number; gender?: string };

let cachedRoster: Gen[] | null = null;
export function loadRoster(): Gen[] {
    if (cachedRoster) return cachedRoster;
    const file = path.resolve(__dirname, '../assets/resources/data/generals.json');
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    const list = (Array.isArray(raw) ? raw : Object.values(raw as object)) as Gen[];
    cachedRoster = list.filter((g) => typeof g.str === 'number' && typeof g.lea === 'number' && typeof g.int === 'number' && g.hp > 0);
    return cachedRoster;
}

function score(r: 'player-win' | 'enemy-win' | 'draw'): 'win' | 'draw' | 'loss' {
    return r === 'player-win' ? 'win' : r === 'draw' ? 'draw' : 'loss';
}
const pts = (s: 'win' | 'draw' | 'loss'): number => (s === 'win' ? 1 : s === 'draw' ? 0.5 : 0);

/** 孩子走正式成長流程到畢業，回傳戰場實際使用的 GeneralConfig（不自訂公式） */
export function growChildToBattle(child: Gen, seed: number): Gen {
    const rng = makeRng((seed ^ 0x9e3779b1) >>> 0);
    const aged = { ...child, age: UNVEILING_AGE } as unknown as UnveilingGeneral;
    const fated = chooseFate(unveilGeneral(aged).general, 'accept', rng);
    let session = createNurtureSession({ sessionId: `sim-nurture-${seed}`, child: fated, mentors: [], startSeason: 0, random: rng });
    const schedule = resolveAutoSchedule(session.prowess);
    for (let i = 0; i < NURTURE_TOTAL_ROUNDS; i++) session = executeRound(session, schedule[i], rng).session;
    const graduated = graduate(session, fated, NURTURE_TOTAL_ROUNDS).general;
    return buildBattleConfig(graduated as never, Faction.Player) as unknown as Gen;
}

function fight(player: Gen, enemy: Gen, seed: number): 'win' | 'draw' | 'loss' {
    const rng = makeRng(seed ^ 0x5bd1e995);
    const out = quickResolveOutcome(quickSortieSide(player), quickSortieSide(enemy), rng);
    return score(out.result);
}

/** 同一個種子：固定父母、孩子、戰鬥亂數；第一代（父親）與第二代（孩子）各打一次 */
export function runPair(seed: number, opponent: Gen, roster: Gen[] = loadRoster()): PairRecord {
    const rng = makeRng(seed);
    const fathers = roster.filter((g) => g.gender !== '女' && g.id !== opponent.id);
    const mothers = roster.filter((g) => g.gender === '女' && g.id !== opponent.id);
    const father = fathers[Math.floor(rng() * fathers.length)];
    const mother = mothers[Math.floor(rng() * mothers.length)];
    const child = createChild({
        id: `sim-child-${seed}`, father, mother, ep: FIXED_EP, factors: [], pedigree: {} as never, random: rng, birthSeason: 0,
    }) as unknown as Gen;
    return {
        seed, father: father.id, mother: mother.id,
        gen1: fight(buildBattleConfig(father as never, Faction.Player) as unknown as Gen, opponent, seed),
        gen2: fight(growChildToBattle(child, seed), opponent, seed),
        childHasSkill: !!child.skillId || (child.tacticSlots?.length ?? 0) > 0,
    };
}

export function summarize(records: PairRecord[], opponent: string): SimSummary {
    const n = records.length;
    const d = records.map((r) => pts(r.gen2) - pts(r.gen1));
    const mean = d.reduce((a, b) => a + b, 0) / n;
    const variance = n > 1 ? d.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) : 0;
    const se = Math.sqrt(variance / n);
    const diffPp = mean * 100;
    const sePp = se * 100;
    const lo = diffPp - 1.96 * sePp;
    const hi = diffPp + 1.96 * sePp;
    let verdict: SimSummary['verdict'];
    if (hi < THRESHOLD_PP && lo > -THRESHOLD_PP) verdict = 'PASS';
    else if (lo > THRESHOLD_PP || hi < -THRESHOLD_PP) verdict = 'STOP';
    else verdict = n < EXTEND_TO ? 'EXTEND_TO_1000' : 'INCONCLUSIVE';
    return {
        pairs: n, opponent,
        gen1Rate: records.reduce((a, r) => a + pts(r.gen1), 0) / n,
        gen2Rate: records.reduce((a, r) => a + pts(r.gen2), 0) / n,
        diffPp, sePp, ciLowPp: lo, ciHighPp: hi, verdict,
    };
}

/** 掃候選對手：固定種子各打 scanGames 局第一代，挑勝率最接近 50% 者 */
export function pickOpponent(roster: Gen[], candidates: number, scanGames: number, seedStart: number): { opponent: Gen; scan: Array<{ id: string; rate: number }> } {
    const sorted = [...roster].sort((a, b) => (a.str! + a.int! + a.lea!) - (b.str! + b.int! + b.lea!));
    const picks: Gen[] = [];
    for (let i = 0; i < candidates; i++) picks.push(sorted[Math.floor(((i + 0.5) / candidates) * sorted.length)]);
    const scan = picks.map((opp) => {
        let sum = 0;
        for (let k = 0; k < scanGames; k++) sum += pts(runPair(seedStart + k, opp, roster).gen1);
        return { id: opp.id, rate: sum / scanGames };
    });
    let best = 0;
    scan.forEach((s, i) => { if (Math.abs(s.rate - 0.5) < Math.abs(scan[best].rate - 0.5)) best = i; });
    return { opponent: picks[best], scan };
}

function arg(name: string, def?: string): string | undefined {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

function main(): void {
    const pairs = Number(arg('pairs', '300'));
    const seedStart = Number(arg('seed-start', '1'));
    const out = arg('out');
    const roster = loadRoster();
    const t0 = Date.now();
    const wanted = arg('opponent', 'auto');
    let opponent: Gen | undefined;
    let scan: Array<{ id: string; rate: number }> = [];
    if (wanted && wanted !== 'auto') {
        opponent = roster.find((g) => g.id === wanted);
        if (!opponent) throw new Error(`找不到對手 ${wanted}`);
    } else {
        const picked = pickOpponent(roster, Number(arg('scan-candidates', '8')), Number(arg('scan-games', '10')), seedStart);
        opponent = picked.opponent;
        scan = picked.scan;
        console.log('對手掃描（第一代勝率）：', scan.map((s) => `${s.id}=${(s.rate * 100).toFixed(0)}%`).join(' '));
    }
    const records: PairRecord[] = [];
    for (let i = 0; i < pairs; i++) records.push(runPair(seedStart + i, opponent, roster));
    const summary = summarize(records, opponent.id);
    const totalSec = (Date.now() - t0) / 1000;
    console.log(`對手 ${summary.opponent}，${summary.pairs} 對，第一代 ${(summary.gen1Rate * 100).toFixed(1)}%，第二代 ${(summary.gen2Rate * 100).toFixed(1)}%`);
    console.log(`差值 ${summary.diffPp.toFixed(2)} 個百分點，標準誤 ${summary.sePp.toFixed(2)}，95% 區間 [${summary.ciLowPp.toFixed(2)}, ${summary.ciHighPp.toFixed(2)}]，判定 ${summary.verdict}`);
    console.log(`總耗時 ${totalSec.toFixed(3)} 秒（含載入與對手掃描），每對 ${(totalSec / pairs * 1000).toFixed(3)} 毫秒（每對含第一代與第二代各一局）`);
    if (out) {
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, JSON.stringify({ summary, scan, totalSec, records }, null, 2), 'utf8');
        console.log(`結果檔：${out}`);
    }
}

if (typeof require !== 'undefined' && require.main === module) main();
