/**
 * 學府期末難度模擬（三種打法：認真／普通／亂按）。
 *
 * 只讀正式規則，不改任何規則檔。勝負走正式 rivalResultOf（期末＝第 36 回合結束那一步）。
 * 驅動方式同 tests/AcademyFullRunSmoke.test.ts：潁川、三位教官、夏訓 BALANCED、第 5/14/23/32 回合外出。
 *
 * 執行（工作樹根目錄 C:/Users/User/worktrees/academy-mobile-1224）：
 *   npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
 *     --project tsconfig.test.json "<本檔絕對路徑>" --runs=200 --start=0 --seed=final1228 \
 *     --styles=serious,normal,random --out="<輸出 json 絕對路徑>"
 *
 * 參數（一律 --k=v）：
 *   --runs     每種打法局數（預設 200）
 *   --start    局號起點（雲端分段用；第 i 局的種子與 start 無關，合併時直接加總計數）
 *   --seed     世界種子前綴
 *   --styles   要跑的打法，逗號分隔（serious,normal,random）
 *   --override 可選。只在記憶體中覆蓋勁敵數值的 json（深合併進 ACADEMY_RIVAL_RULES），不寫回 academy-rivals.json
 *   --out      可選。把結果 json 寫到這個路徑（stdout 一定會印）
 *
 * 三種打法（只差「訓練選哪一維」與「何時休息」；開局、外出、夏訓、期中打斷點的選項規則三種共用）：
 *   認真 serious：精力不足（< 訓練耗精力上限 + 校訓額外）就休息；否則練「彩圈數 ×1000 + 加成%」最高的一維。
 *                 平手時選「對手在本回合這一維最弱」的那一維（對手五維越低越優先）。
 *                 打斷點一律選第一項。
 *   敏感度用 normal-apt（不是正式三種之一）：同普通，但練的維度改用認真的「彩圈優先」規則（不看對手）。
 *   普通 normal：精力不足就休息；每 6 的倍數回合（6、12…）偶爾休息一次；其餘照固定順序
 *                 str → lea → int → pol → cha 輪流練（不看彩圈、不看對手）。打斷點一律選第一項。
 *   亂按 random：夏訓窗口、外出、學府互動等排程同上；其餘每回合從「五維訓練 + 休息」六個選項裡均勻隨機一個。
 *                 打斷點也隨機選一項。精力不足時訓練仍會執行（精力歸零、失敗率升高），不擋。
 *
 * 勝率 = 期末勝局 ÷ 局數（平手與負都不算勝）。另附 Wilson 95% 區間。
 */
import * as fs from 'fs';
import { ACADEMY_GROWTH_RULES } from '../../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_TUNING, createAcademySnapshot, resolveAcademyAction, startAcademySummerCamp } from '../../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { stationAcademyCourses, type AcademyCourseStation } from '../../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { canStartSummerCamp, summerCampStartTurn } from '../../assets/scripts/core/systems/nurture/AcademySummerCamp';
import { ACADEMY_OUTING_PLACE_IDS } from '../../assets/scripts/core/systems/nurture/AcademyOutingPlaces';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { ACADEMY_STAT_KEYS, AcademyControlMode, AcademyId, type AcademyStateSnapshot, type AcademyStatKey } from '../../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_RIVAL_RULES, rivalResultOf, rivalStatsAtRound, type AcademyRivalResult } from '../../assets/scripts/core/systems/nurture/AcademyRival';

type Style = 'serious' | 'normal' | 'random' | 'normal-apt';

// ---------- 參數 ----------
function arg(name: string, def: string): string {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : def;
}
const RUNS = Math.max(1, Math.floor(Number(arg('runs', '200'))));
const START = Math.max(0, Math.floor(Number(arg('start', '0'))));
const SEED = arg('seed', 'final1228');
const STYLES = arg('styles', 'serious,normal,random').split(',').map((x) => x.trim()) as Style[];
const OVERRIDE = arg('override', '');
const OUT = arg('out', '');

// ---------- 常數（同 AcademyFullRunSmoke） ----------
const SCHOOL = AcademyId.YINGCHUAN as unknown as string;
const MENTOR_IDS: readonly string[] = ['xun-yu', 'guo-jia', 'chen-qun'];
const START_STATS: Record<AcademyStatKey, number> = { str: 50, lea: 48, int: 52, pol: 46, cha: 50 };
const OUTING_TURNS: ReadonlySet<number> = new Set([5, 14, 23, 32]);
const MAX_STEPS = 800;
const NORMAL_ORDER: readonly AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const NORMAL_REST_EVERY = 6;
const STYLE_SALT: Record<Style, number> = { serious: 1, normal: 2, random: 3, 'normal-apt': 4 };
const NEED_ENERGY = ACADEMY_GROWTH_RULES.energy.trainCost.max + ACADEMY_TUNING.midtermBalanceExtraEnergy;

// ---------- 覆蓋（只在記憶體） ----------
function mergeInto(target: Record<string, unknown>, patch: Record<string, unknown>): void {
    for (const k of Object.keys(patch)) {
        if (k.startsWith('_')) continue;
        const pv = patch[k];
        if (pv && typeof pv === 'object' && !Array.isArray(pv)) {
            if (!target[k] || typeof target[k] !== 'object') target[k] = {};
            mergeInto(target[k] as Record<string, unknown>, pv as Record<string, unknown>);
        } else {
            target[k] = pv;
        }
    }
}
if (OVERRIDE) {
    mergeInto(ACADEMY_RIVAL_RULES as unknown as Record<string, unknown>, JSON.parse(fs.readFileSync(OVERRIDE, 'utf8')) as Record<string, unknown>);
}

// ---------- 開局（同 rival-sim：五維 ±5，固定 LCG） ----------
function lcg(seed: number): () => number {
    let x = seed >>> 0;
    return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 0x100000000; };
}

function enroll(i: number): AcademyStateSnapshot {
    const r = lcg(i * 7919 + 17);
    const start = {} as Record<AcademyStatKey, number>;
    for (const k of ACADEMY_STAT_KEYS) start[k] = START_STATS[k] + Math.floor(r() * 11) - 5;
    const base = createAcademySnapshot({
        worldSeed: `${SEED}-${i}`, clanUuid: `clan-${SEED}-${i}`, childId: `child-${SEED}-${i}`,
        academyId: AcademyId.YINGCHUAN, admissionTurn: 1, initialStats: start,
        controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const defs = MENTOR_IDS.map((id) => ({ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id)!, initialBond: 40 }));
    return assignYingchuanMentors(base, defs);
}

// ---------- 打法 ----------
/** 認真：適性（彩圈×1000＋加成%）優先；平手時選對手本回合最弱的一維。 */
function seriousStat(s: AcademyStateSnapshot): AcademyStatKey {
    const station: Record<AcademyStatKey, AcademyCourseStation> = stationAcademyCourses(s);
    const rv = rivalStatsAtRound(SCHOOL, s.currentTurn);
    const maxRv = Math.max(1, ...ACADEMY_STAT_KEYS.map((k) => (rv ? rv[k] : 0)));
    let best: AcademyStatKey = ACADEMY_STAT_KEYS[0];
    let bestApt = -Infinity;
    let bestWeak = -Infinity;
    for (const k of ACADEMY_STAT_KEYS) {
        const apt = station[k].rainbowCount * 1000 + station[k].bonusPct;
        const weak = rv ? (maxRv - rv[k]) / maxRv : 0;
        if (apt > bestApt || (apt === bestApt && weak > bestWeak)) {
            best = k; bestApt = apt; bestWeak = weak;
        }
    }
    return best;
}

interface RunResult {
    mid: AcademyRivalResult | null;
    fin: AcademyRivalResult | null;
    finMulti: number;
    total: number;
    error: string | null;
}

function runOne(i: number, style: Style): RunResult {
    const out: RunResult = { mid: null, fin: null, finMulti: 0, total: 0, error: null };
    let s = enroll(i);
    const rng = lcg(i * 104729 + STYLE_SALT[style] * 31 + 7);
    const campTurn = summerCampStartTurn();
    let camp = false;
    let outings = 0;
    let trainCount = 0;

    const step = (next: AcademyStateSnapshot): void => {
        const res = rivalResultOf(s, next);
        if (res) {
            if (res.exam === 'midterm') {
                if (!out.mid) out.mid = res;
            } else if (out.fin) {
                out.finMulti++;
            } else {
                out.fin = res;
            }
        }
        s = next;
    };
    const act = (payload: Parameters<typeof resolveAcademyAction>[1]): void => step(resolveAcademyAction(s, payload, YINGCHUAN_GIMMICK));

    for (let n = 0; !s.graduated; n++) {
        if (n > MAX_STEPS) throw new Error(`第 ${i} 局超過步數上限，停在第 ${s.currentTurn} 回合`);
        const turn = s.currentTurn;

        if (s.pendingInterrupt) {
            const opts = s.interruptOptions;
            const pick = style === 'random' ? opts[Math.floor(rng() * opts.length)] : opts[0];
            act({ actionType: 'RESOLVE_INTERRUPT', selectedOptionId: pick });
            continue;
        }
        if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) {
            act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) });
            continue;
        }
        if (!s.summerCamp && !camp && turn >= campTurn && turn < campTurn + 5 && canStartSummerCamp(s.energy).ok) {
            s = startAcademySummerCamp(s, 'BALANCED');
            camp = true;
            continue;
        }
        if (OUTING_TURNS.has(turn)) {
            act({ actionType: 'OUTING', selectedOptionId: ACADEMY_OUTING_PLACE_IDS[outings % ACADEMY_OUTING_PLACE_IDS.length] });
            outings++;
            continue;
        }
        if (!s.summerCamp && !camp && turn >= campTurn && turn < campTurn + 5) {
            act({ actionType: 'REST' });
            continue;
        }

        if (style === 'random') {
            const choices: Array<Parameters<typeof resolveAcademyAction>[1]> = [
                ...ACADEMY_STAT_KEYS.map((k) => ({ actionType: 'TRAIN' as const, targetStat: k })),
                { actionType: 'REST' as const },
            ];
            act(choices[Math.floor(rng() * choices.length)]);
            continue;
        }
        if (s.energy < NEED_ENERGY) {
            act({ actionType: 'REST' });
            continue;
        }
        if ((style === 'normal' || style === 'normal-apt') && turn % NORMAL_REST_EVERY === 0) {
            act({ actionType: 'REST' });
            continue;
        }
        const stat = style === 'normal' ? NORMAL_ORDER[trainCount % NORMAL_ORDER.length] : seriousStat(s);
        trainCount++;
        act({ actionType: 'TRAIN', targetStat: stat });
    }
    out.total = ACADEMY_STAT_KEYS.reduce((sum, k) => sum + s.stats[k], 0);
    return out;
}

// ---------- 彙總 ----------
interface StyleCounts {
    n: number; win: number; draw: number; lose: number; noFinal: number; finMulti: number; error: number;
    sumTotal: number; sumRival: number; midWin: number; midN: number;
}

function emptyCounts(): StyleCounts {
    return { n: 0, win: 0, draw: 0, lose: 0, noFinal: 0, finMulti: 0, error: 0, sumTotal: 0, sumRival: 0, midWin: 0, midN: 0 };
}

function wilson(win: number, n: number): [number, number] {
    if (n === 0) return [0, 0];
    const z = 1.96;
    const p = win / n;
    const d = 1 + (z * z) / n;
    const c = (p + (z * z) / (2 * n)) / d;
    const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
    return [Math.max(0, c - h), Math.min(1, c + h)];
}

const t0 = Date.now();
const results: Record<string, StyleCounts> = {};
for (const style of STYLES) {
    const c = emptyCounts();
    for (let i = START; i < START + RUNS; i++) {
        c.n++;
        let r: RunResult;
        try {
            r = runOne(i, style);
        } catch (e) {
            c.error++;
            process.stderr.write(`[${style}] 第 ${i} 局錯誤：${(e as Error).message}\n`);
            continue;
        }
        if (r.mid) {
            c.midN++;
            if (r.mid.outcome === 'win') c.midWin++;
        }
        if (!r.fin) {
            c.noFinal++;
            continue;
        }
        c.finMulti += r.finMulti;
        if (r.fin.outcome === 'win') c.win++;
        else if (r.fin.outcome === 'draw') c.draw++;
        else c.lose++;
        c.sumTotal += r.total;
        c.sumRival += r.fin.rivalScore;
    }
    results[style] = c;
    process.stderr.write(`[${style}] 完成 ${RUNS} 局，耗時 ${Math.round((Date.now() - t0) / 1000)} 秒\n`);
}

const finalRule = ACADEMY_RIVAL_RULES.exams.final.scoreBonus;
const rival = ACADEMY_RIVAL_RULES.rivals[SCHOOL];
const summary: Record<string, unknown> = {
    tool: 'final-difficulty-sim',
    school: SCHOOL,
    seed: SEED,
    start: START,
    runsPerStyle: RUNS,
    override: OVERRIDE || null,
    effectiveFinalScoreBonus: finalRule,
    effectiveDrawMargin: ACADEMY_RIVAL_RULES.drawMargin,
    shapeCurvesEnabled: ACADEMY_RIVAL_RULES.shapeCurves?.enabled ?? false,
    rivalCurve: rival ? rival.curve : null,
    elapsedSec: Math.round((Date.now() - t0) / 1000),
    styles: Object.fromEntries(Object.entries(results).map(([style, c]) => {
        const [lo, hi] = wilson(c.win, c.n - c.error - c.noFinal);
        const decided = c.n - c.error - c.noFinal;
        return [style, {
            counts: c,
            winRate: decided ? +(100 * c.win / decided).toFixed(2) : null,
            wilson95: decided ? [+(100 * lo).toFixed(2), +(100 * hi).toFixed(2)] : null,
            drawRate: decided ? +(100 * c.draw / decided).toFixed(2) : null,
            loseRate: decided ? +(100 * c.lose / decided).toFixed(2) : null,
            midtermWinRate: c.midN ? +(100 * c.midWin / c.midN).toFixed(2) : null,
            avgPlayerTotal: decided ? +(c.sumTotal / decided).toFixed(1) : null,
            avgRivalFinal: decided ? +(c.sumRival / decided).toFixed(1) : null,
        }];
    })),
};
const text = JSON.stringify(summary, null, 2) + '\n';
if (OUT) fs.writeFileSync(OUT, text, 'utf8');
process.stdout.write(text);
