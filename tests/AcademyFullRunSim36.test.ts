/**
 * AcademyFullRunSim36 — 潁川書院整局模擬（sim36，12/09）
 *
 * 固定種子 × 四種策略（只練彩圈、只練專長、常休息、隨機）× 兩種開局好感，從入學跑到 36 回合結業。
 * 斷言只放不變量：不崩、可重現、預覽等於結算、彩圈預測與結算一致。
 * 統計（彩圈次數、首次彩圈回合、五維成長、失敗、重大共鳴、期中達標率）由 buildSim36Report 產出；
 * 設環境變數 ACADEMY_SIM36_REPORT 指向輸出檔即會寫出 Markdown 表。
 *
 * 純邏輯，不依賴 cc。Unity 對照：EditMode 測試裡跑一整局狀態機並做不變量檢查。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import generalsRaw from '../assets/resources/data/generals.json';
import { childBaseStat } from '../assets/scripts/core/systems/BreedingSystem';
import { applyEpBonus, rollEpBonus } from '../assets/scripts/core/systems/EpLegacyBonus';
import { ACADEMY_GROWTH_RULES, midtermGoalMet } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_TUNING, createAcademySnapshot, previewAcademyTrain, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { stationAcademyCourses, type AcademyCourseStation } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import {
    ACADEMY_STAT_KEYS,
    ACADEMY_TOTAL_TURNS,
    AcademyControlMode,
    AcademyId,
    type AcademyActionPayload,
    type AcademyStateSnapshot,
    type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';

export const SIM36_SEEDS: readonly string[] = ['sim36-01', 'sim36-02', 'sim36-03', 'sim36-04', 'sim36-05', 'sim36-06', 'sim36-07', 'sim36-08'];
export const SIM36_BOND_ARMS: readonly number[] = [0, 40];
export type Sim36Strategy = 'rainbow' | 'specialty' | 'rest-often' | 'random';
export const SIM36_STRATEGIES: readonly Sim36Strategy[] = ['rainbow', 'specialty', 'rest-often', 'random'];
const SIM36_MENTOR_IDS: readonly string[] = ['xun-yu', 'guo-jia', 'chen-qun'];
/** 開局五維：8 組子嗣初始值，依 BreedingSystem.createChild 公式（雙親平均 × EP、EP 加成）抽樣，總和 p10/p50/p90 ≈ 238/267/307 */
const SIM36_CHILD_STARTS: readonly Record<AcademyStatKey, number>[] = [
    { str: 36, lea: 30, int: 49, pol: 55, cha: 68 },
    { str: 76, lea: 66, int: 57, pol: 32, cha: 54 },
    { str: 33, lea: 42, int: 66, pol: 67, cha: 50 },
    { str: 53, lea: 39, int: 55, pol: 39, cha: 52 },
    { str: 47, lea: 54, int: 68, pol: 67, cha: 71 },
    { str: 72, lea: 74, int: 83, pol: 62, cha: 67 },
    { str: 62, lea: 66, int: 50, pol: 49, cha: 60 },
    { str: 48, lea: 49, int: 61, pol: 57, cha: 52 },
];
/** 256 組子嗣開局：與 SIM36_CHILD_STARTS 同一公式（createChild：雙親平均 × EP、EP 加成），固定種子，供中位數斷言用 */
function sim36CalibrationStarts(): Record<AcademyStatKey, number>[] {
    const raw = generalsRaw as unknown as { generals?: { stats?: Record<string, number> }[] } | { stats?: Record<string, number> }[];
    const arr = (Array.isArray(raw) ? raw : raw.generals ?? []) as { stats?: Record<string, number>; [k: string]: unknown }[];
    const keys = ['str', 'lea', 'int', 'pol', 'cha'] as const;
    const pool = arr.map((g) => keys.map((k) => (typeof g.stats?.[k] === 'number' ? g.stats![k] : (g[k] as number)))).filter((r) => r.every((v) => typeof v === 'number'));
    let st = 987654321;
    const rnd = (): number => { st = (st * 1103515245 + 12345) & 0x7fffffff; return st / 0x80000000; };
    const out: Record<AcademyStatKey, number>[] = [];
    for (let i = 0; i < 256; i++) {
        const f = pool[Math.floor(rnd() * pool.length)];
        const m = pool[Math.floor(rnd() * pool.length)];
        const ep = 50 + rnd() * 50;
        const row = {} as Record<AcademyStatKey, number>;
        keys.forEach((k, idx) => {
            const base = childBaseStat(f[idx], m[idx], ep);
            row[k] = applyEpBonus(base, Math.round(rollEpBonus(ep, rnd)));
        });
        out.push(row);
    }
    return out;
}

function sim36StartFor(seed: string): Record<AcademyStatKey, number> {
    return SIM36_CHILD_STARTS[SIM36_SEEDS.indexOf(seed)];
}
/** 單局步數上限（36 回合 × 結算確認 × 互動 × 打斷，寬鬆上限防卡死） */
const SIM36_MAX_STEPS = 600;

export interface Sim36RunResult {
    seed: string;
    bond: number;
    strategy: Sim36Strategy;
    graduated: boolean;
    steps: number;
    initialStats: Record<AcademyStatKey, number>;
    finalStats: Record<AcademyStatKey, number>;
    trains: number;
    rests: number;
    /** 彩圈訓練次數（成功且站位有彩圈） */
    rainbowTrains: number;
    /** 第一次彩圈的回合，沒有為 null */
    firstRainbowTurn: number | null;
    /** 失敗訓練次數 */
    failures: number;
    /** 重大共鳴次數（fx.resonance） */
    resonances: number;
    /** 受挫次數（gimmick 倍率低於 100） */
    setbacks: number;
    /** 期中考評當下五維總和是否達標 */
    midtermMet: boolean | null;
    midtermTotal: number | null;
    /** 站位預覽與結算比對次數與不一致數（僅非失敗、非受挫的訓練） */
    previewChecked: number;
    previewMismatch: number;
    /** 彩圈預測與結算不一致數 */
    rainbowMismatch: number;
    /** 第 1 回合前就有彩圈可亮的訓練次數（預測用） */
    rainbowAvailableTurns: number;
    finalSnapshotJson: string;
    firstMismatch: string | null;
    /** 同一訓練步內，除了訓練本身，同一維又被其他來源加點的次數（觀察用） */
    extraStatDeltas: number;
    firstExtraDelta: string | null;
    /** 各維訓練次數與彩圈次數（女神祈禱 sim 驗證用） */
    trainByStat: Record<AcademyStatKey, number>;
    ringByStat: Record<AcademyStatKey, number>;
    /** 本局結束時的心情與教官（id、好感、專長維度），女神祈禱 sim 驗證用 */
    endMood: number | undefined;
    endMentors: { id: string; bond: number; specialty: AcademyStatKey }[];
}

/** 可重現的偽亂數（只給策略用，與引擎亂數分開） */
function mulberryFor(seed: string): () => number {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    let a = h >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function enrollSim36(seed: string, bond: number, startStats: Record<AcademyStatKey, number>): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan-sim36', childId: 'child-sim36', academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { ...startStats }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const defs = SIM36_MENTOR_IDS.map((id) => ({ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id)!, initialBond: bond }));
    return assignYingchuanMentors(base, defs);
}

function statsCopy(stats: Readonly<Record<AcademyStatKey, number>>): Record<AcademyStatKey, number> {
    return { str: stats.str, lea: stats.lea, int: stats.int, pol: stats.pol, cha: stats.cha };
}

/** 依站位挑課：rainbow 先看彩圈數、再看加成；specialty 看專長教官數；其餘給 null 由呼叫端處理 */
function bestStat(station: Record<AcademyStatKey, AcademyCourseStation>, score: (s: AcademyCourseStation) => number): AcademyStatKey {
    let best: AcademyStatKey = ACADEMY_STAT_KEYS[0];
    for (const key of ACADEMY_STAT_KEYS) {
        const a = score(station[key]);
        const b = score(station[best]);
        if (a > b) best = key;
    }
    return best;
}

function chooseAction(
    s: AcademyStateSnapshot, strategy: Sim36Strategy, rand: () => number,
): { action: AcademyActionPayload; target: AcademyStatKey | null } {
    const need = ACADEMY_GROWTH_RULES.energy.trainCost.max + ACADEMY_TUNING.midtermBalanceExtraEnergy;
    const rest = { action: { actionType: 'REST' } as AcademyActionPayload, target: null };
    if (strategy === 'rest-often') {
        if (s.energy < 60) return rest;
        const target = ACADEMY_STAT_KEYS[s.currentTurn % ACADEMY_STAT_KEYS.length];
        return { action: { actionType: 'TRAIN', targetStat: target }, target };
    }
    if (strategy === 'random') {
        if (rand() < 0.2) return rest;
        const target = ACADEMY_STAT_KEYS[Math.floor(rand() * ACADEMY_STAT_KEYS.length)];
        return { action: { actionType: 'TRAIN', targetStat: target }, target };
    }
    if (s.energy < need) return rest;
    const station = stationAcademyCourses(s);
    const target = strategy === 'rainbow'
        ? bestStat(station, (c) => c.rainbowCount * 1000 + c.bonusPct)
        : bestStat(station, (c) => c.mentors.filter((m) => m.isSpecialty).length * 1000 + c.bonusPct);
    return { action: { actionType: 'TRAIN', targetStat: target }, target };
}

/** 跑完一局；任何引擎例外直接拋出（視為崩潰） */
export function runSim36(seed: string, bond: number, strategy: Sim36Strategy, startStats: Record<AcademyStatKey, number> = sim36StartFor(seed)): Sim36RunResult {
    const rand = mulberryFor(`${seed}|${bond}|${strategy}`);
    let s = enrollSim36(seed, bond, startStats);
    const initialStats = statsCopy(s.stats);
    const r: Sim36RunResult = {
        seed, bond, strategy, graduated: false, steps: 0, initialStats, finalStats: initialStats,
        trains: 0, rests: 0, rainbowTrains: 0, firstRainbowTurn: null, failures: 0, resonances: 0, setbacks: 0,
        midtermMet: null, midtermTotal: null, previewChecked: 0, previewMismatch: 0, rainbowMismatch: 0,
        rainbowAvailableTurns: 0, finalSnapshotJson: '', firstMismatch: null, extraStatDeltas: 0, firstExtraDelta: null,
        trainByStat: { str: 0, lea: 0, int: 0, pol: 0, cha: 0 }, ringByStat: { str: 0, lea: 0, int: 0, pol: 0, cha: 0 }, endMood: undefined, endMentors: [],
    };
    let midtermSeen = false;
    for (; r.steps < SIM36_MAX_STEPS && !s.graduated; r.steps++) {
        if (s.pendingInterrupt) {
            if (s.pendingInterrupt === 'MIDTERM' && !midtermSeen) {
                midtermSeen = true;
                r.midtermMet = midtermGoalMet(s.stats);
                r.midtermTotal = ACADEMY_STAT_KEYS.reduce((sum, k) => sum + s.stats[k], 0);
            }
            const option = s.interruptOptions[0];
            s = resolveAcademyAction(s, option === undefined
                ? { actionType: 'RESOLVE_INTERRUPT' }
                : { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option }, YINGCHUAN_GIMMICK);
            continue;
        }
        if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) }, YINGCHUAN_GIMMICK);
            continue;
        }
        const { action, target } = chooseAction(s, strategy, rand);
        if (action.actionType === 'REST' || target === null) {
            r.rests++;
            s = resolveAcademyAction(s, action, YINGCHUAN_GIMMICK);
            continue;
        }
        const pre = s;
        const station = stationAcademyCourses(pre)[target];
        const preview = previewAcademyTrain(pre, target, station.bonusPct);
        if (station.rainbowCount > 0) r.rainbowAvailableTurns++;
        s = resolveAcademyAction(pre, action, YINGCHUAN_GIMMICK);
        r.trains++;
        r.trainByStat[target]++;
        const fx = s.lastTrainFx;
        if (!fx) { r.rainbowMismatch++; continue; }
        if (fx.failed) r.failures++;
        if (fx.resonance) r.resonances++;
        if (fx.setback) r.setbacks++;
        // 彩圈預測：成功且站位有彩圈，結算一定亮彩圈
        const predictedRainbow = !fx.failed && station.rainbowCount > 0;
        if (fx.rainbow !== predictedRainbow) r.rainbowMismatch++;
        if (fx.rainbow && r.firstRainbowTurn === null) r.firstRainbowTurn = pre.currentTurn;
        if (fx.rainbow) { r.rainbowTrains++; r.ringByStat[target]++; }
        // 預覽等於結算：成功且未受挫時，預覽的增益就是引擎結算的增益（兩者都是已套上限的增量）
        if (!fx.failed && !fx.setback) {
            r.previewChecked++;
            // 同一步內其他來源加到同一維的點數（觀察用，不納入斷言）
            const extra = s.stats[target] - pre.stats[target] - fx.gain;
            if (extra !== 0) {
                r.extraStatDeltas++;
                if (!r.firstExtraDelta) r.firstExtraDelta = `turn=${pre.currentTurn} stat=${target} extra=${extra} chronicle=${s.chronicles.slice(pre.chronicles.length).map((c) => c.title).join('|') || '無'}`;
            }
            if (fx.gain !== preview.gain) {
                r.previewMismatch++;
                if (!r.firstMismatch) r.firstMismatch = `turn=${pre.currentTurn} stat=${target} pre=${pre.stats[target]} previewGain=${preview.gain} engineGain=${fx.gain} statDelta=${s.stats[target] - pre.stats[target]} station=${station.bonusPct} fx.bonus=${fx.bonusPct} mood=${pre.mood} energy=${pre.energy}`;
            }
        }
    }
    r.graduated = s.graduated;
    r.steps = Math.min(r.steps, SIM36_MAX_STEPS);
    r.finalStats = statsCopy(s.stats);
    r.endMood = s.mood;
    const seenMentor = new Set<string>();
    const endStation = stationAcademyCourses(s);
    for (const key of ACADEMY_STAT_KEYS) {
        for (const m of endStation[key].mentors) {
            if (!m.isSpecialty || seenMentor.has(m.id)) continue;
            seenMentor.add(m.id);
            r.endMentors.push({ id: m.id, bond: m.bond, specialty: key });
        }
    }
    r.finalSnapshotJson = JSON.stringify(s);
    return r;
}

function avg(xs: readonly number[]): number {
    return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** 統計表（Markdown）：依開局好感與策略分組 */
export function buildSim36Report(results: readonly Sim36RunResult[]): string {
    const lines: string[] = [];
    lines.push('# 學府整局模擬 sim36（潁川書院，36 回合）');
    lines.push('');
    lines.push(`種子 ${SIM36_SEEDS.length} 個 × 策略 ${SIM36_STRATEGIES.length} 種 × 開局好感 ${SIM36_BOND_ARMS.join('/')}；共 ${results.length} 局。`);
    lines.push('');
    lines.push('| 開局好感 | 策略 | 結業 | 彩圈次數(均) | 首次彩圈回合(均，無者不計) | 無彩圈局數 | 五維成長(均 str/lea/int/pol/cha) | 失敗(均) | 重大共鳴(均) | 受挫(均) | 期中達標率 | 期中五維總和(均) | 預覽比對 不一致/次數 | 彩圈預測不一致 |');
    lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const bond of SIM36_BOND_ARMS) {
        for (const strategy of SIM36_STRATEGIES) {
            const rs = results.filter((x) => x.bond === bond && x.strategy === strategy);
            if (rs.length === 0) continue;
            const firsts = rs.map((x) => x.firstRainbowTurn).filter((x): x is number => x !== null);
            const growth = ACADEMY_STAT_KEYS.map((k) => avg(rs.map((x) => x.finalStats[k] - x.initialStats[k])).toFixed(1)).join('/');
            const mids = rs.map((x) => x.midtermMet).filter((x): x is boolean => x !== null);
            const midTotals = rs.map((x) => x.midtermTotal).filter((x): x is number => x !== null);
            lines.push([
                `| ${bond}`, strategy,
                `${rs.filter((x) => x.graduated).length}/${rs.length}`,
                avg(rs.map((x) => x.rainbowTrains)).toFixed(1),
                firsts.length ? avg(firsts).toFixed(1) : '—',
                String(rs.filter((x) => x.rainbowTrains === 0).length),
                growth,
                avg(rs.map((x) => x.failures)).toFixed(1),
                avg(rs.map((x) => x.resonances)).toFixed(1),
                avg(rs.map((x) => x.setbacks)).toFixed(1),
                mids.length ? `${Math.round((100 * mids.filter((x) => x).length) / mids.length)}%` : '—',
                midTotals.length ? avg(midTotals).toFixed(0) : '—',
                `${rs.reduce((a, x) => a + x.previewMismatch, 0)}/${rs.reduce((a, x) => a + x.previewChecked, 0)}`,
                String(rs.reduce((a, x) => a + x.rainbowMismatch, 0)) + ' |',
            ].join(' | '));
        }
    }
    const extraRuns = results.filter((x) => x.firstExtraDelta !== null);
    lines.push('');
    lines.push(`同一訓練步內額外加點（非訓練本身）：${results.reduce((a, x) => a + x.extraStatDeltas, 0)} 次，分布於 ${extraRuns.length}/${results.length} 局。範例：${extraRuns[0]?.firstExtraDelta ?? '無'}`);
    lines.push('');
    lines.push(`門檻：期中達標總和 ≥ ${ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast}（第 ${ACADEMY_GROWTH_RULES.midtermGoal.turn} 回合）；總回合 ${ACADEMY_TOTAL_TURNS}。`);
    return lines.join('\n');
}

let cache: Sim36RunResult[] | null = null;
function allRuns(): Sim36RunResult[] {
    if (cache) return cache;
    const out: Sim36RunResult[] = [];
    for (const bond of SIM36_BOND_ARMS) {
        for (const seed of SIM36_SEEDS) {
            for (const strategy of SIM36_STRATEGIES) out.push(runSim36(seed, bond, strategy));
        }
    }
    cache = out;
    return out;
}

export function createAcademyFullRunSim36Suite(): TestSuite {
    const suite = new TestSuite('AcademyFullRunSim36 (sim36 潁川整局模擬)');

    suite.test('每局都能跑到結業且不超過步數上限', () => {
        for (const r of allRuns()) {
            assert.isTrue(r.graduated, `${r.seed}/${r.bond}/${r.strategy} 未結業（步數 ${r.steps}）`);
            assert.isTrue(r.steps < SIM36_MAX_STEPS, `${r.seed}/${r.strategy} 步數撞上限`);
        }
    });

    suite.test('可重現：同種子同策略兩次跑出的最終快照完全相同', () => {
        for (const strategy of SIM36_STRATEGIES) {
            const a = runSim36(SIM36_SEEDS[0], 0, strategy);
            const b = runSim36(SIM36_SEEDS[0], 0, strategy);
            assert.equals(a.finalSnapshotJson, b.finalSnapshotJson, `${strategy} 不可重現`);
        }
    });

    suite.test('預覽等於結算：非失敗、非受挫的訓練，預覽增益就是引擎結算的增益', () => {
        let checked = 0;
        for (const r of allRuns()) {
            assert.equals(0, r.previewMismatch, `${r.seed}/${r.bond}/${r.strategy} 預覽與結算不一致：${r.firstMismatch}`);
            checked += r.previewChecked;
        }
        assert.isTrue(checked > 0, '沒有任何可比對的訓練');
    });

    suite.test('彩圈預測與結算一致：站位有彩圈且未失敗，結算必亮彩圈', () => {
        for (const r of allRuns()) {
            assert.equals(0, r.rainbowMismatch, `${r.seed}/${r.bond}/${r.strategy} 彩圈預測不一致`);
        }
    });

    suite.test('彩圈時機（PM 12/09）：一般玩法（練專長）第 6 回合前至少亮 1 次，好感 0 與 40 開局都檢查', () => {
        for (const r of allRuns().filter((x) => x.strategy === 'specialty')) {
            assert.isTrue(r.firstRainbowTurn !== null && r.firstRainbowTurn <= 5, `${r.seed}/${r.bond} 第 ${r.firstRainbowTurn} 回合才首次彩圈`);
        }
    });

    suite.test('彩圈次數（PM 12/09）：一般玩法（練專長）整局 6～10 次', () => {
        for (const r of allRuns().filter((x) => x.strategy === 'specialty')) {
            assert.isTrue(r.rainbowTrains >= 6 && r.rainbowTrains <= 10, `${r.seed}/${r.bond} 整局彩圈 ${r.rainbowTrains} 次`);
        }
    });

    suite.test('彩圈次數（PM 12/09、12/10）：256 組子嗣開局、每組（好感）：常休息／隨便練中位數 ≥6，第 6 回合前至少 1 次的局佔 90% 以上（五維彩圈）', () => {
        const starts = sim36CalibrationStarts();
        const floor: Record<'rest-often' | 'random', number> = { 'rest-often': 6, random: 6 };
        for (const bond of SIM36_BOND_ARMS) {
            for (const strategy of ['rest-often', 'random'] as const) {
                const runs = starts.map((s, i) => runSim36(`calib-${i}`, bond, strategy, s));
                const counts = runs.map((r) => r.rainbowTrains).sort((a, b) => a - b);
                const median = (counts[127] + counts[128]) / 2;
                assert.isTrue(median >= floor[strategy], `${strategy}/${bond} 彩圈次數中位數 ${median}`);
                assert.isTrue(counts[255] <= 10, `${strategy}/${bond} 彩圈最多 ${counts[255]} 次`);
                const early = runs.filter((r) => r.firstRainbowTurn !== null && r.firstRainbowTurn <= 5).length;
                assert.isTrue(early / runs.length >= 0.9, `${strategy}/${bond} 第 6 回合前有彩圈的局只有 ${early}/${runs.length}`);
            }
        }
    });

    suite.test('只練彩圈：只要有可亮的彩圈回合，整局至少亮一次彩圈', () => {
        for (const r of allRuns().filter((x) => x.strategy === 'rainbow')) {
            if (r.rainbowAvailableTurns > 0) {
                assert.isTrue(r.rainbowTrains > 0, `${r.seed}/${r.bond} 有可亮彩圈卻整局零次`);
            }
        }
    });

    suite.test('結算後五維不超過上限，且不會低於開局值', () => {
        for (const r of allRuns()) {
            for (const k of ACADEMY_STAT_KEYS) {
                assert.isTrue(r.finalStats[k] >= r.initialStats[k], `${r.seed}/${r.strategy} ${k} 下降`);
                assert.isTrue(r.finalStats[k] <= 500, `${r.seed}/${r.strategy} ${k} 超過屬性上限`);
            }
        }
    });

    suite.test('統計表可產出（報告不崩）', () => {
        const md = buildSim36Report(allRuns());
        assert.isTrue(md.indexOf('| 開局好感') >= 0);
        const reportPath = process.env.ACADEMY_SIM36_REPORT;
        if (reportPath) fs.writeFileSync(reportPath, md + '\n', 'utf8');
    });

    return suite;
}
