/**
 * AcademyPlaySim — 學府整局模擬執行器（5 種玩法 × 開局好感 × 開局五維），沿用 AcademyFullRunSim36 的引擎呼叫與策略骨架。
 *
 * 純模擬腳本：不改任何遊戲本體邏輯，只在「引擎結算完一步」之後，把三個尚未接進本體的純函式疊上去，
 * 各有一個開關，預設全開（代表真實玩法）：
 * - 校訓（AcademyTermTheme，SIM_TERM_THEME）：每學期（季）抽一條，依其修正值調整文／武訓練收穫、外出收穫、休息回復。
 *   學識點、教官好感、外出遇人、受傷機率這四項目前模擬器沒有對應的量，不模擬。
 * - 靈感閃光（AcademyTrainBreakthrough，SIM_INSPIRATION）：每次成功訓練擲一次，觸發則該科目當次成長加乘。
 * - 賭一把（AcademyGambleOption，SIM_GAMBLE）：每季第一回合一則事件；精力 50 以上且沒受傷就賭，否則走安全選項。
 *   成長點加在「專長站位最強」的那一科（與 specialty 玩法的選課一致）。
 * 開關關掉（設 0／off／false）時，結果與疊加前完全相同，可作對照組。
 *
 * 用法：SIM_OUT=<檔> NSTART=200 node ts-node ... tests/AcademyPlaySim.ts
 * 檔名不是 *.test.ts，不會被 run-cli 自動執行；單元測試在 tests/AcademySimNewMech.test.ts。
 */
import * as fs from 'fs';
import { pickTermTheme, applyTermPct, type AcademyTermModifiers } from '../assets/scripts/core/systems/nurture/AcademyTermTheme';
import { rollBreakthrough, applyBreakthroughGrowth } from '../assets/scripts/core/systems/nurture/AcademyTrainBreakthrough';
import { listGambleEvents, resolveGamble, resolveSafeOption, type GambleEffects } from '../assets/scripts/core/systems/nurture/AcademyGambleOption';
import { deriveAcademyRootSeed } from '../assets/scripts/core/systems/nurture/AcademyDeterministicRng';
import generalsRaw from '../assets/resources/data/generals.json';
import { childBaseStat } from '../assets/scripts/core/systems/BreedingSystem';
import { applyEpBonus, rollEpBonus } from '../assets/scripts/core/systems/EpLegacyBonus';
import { ACADEMY_GROWTH_RULES, clampMood, midtermGoalMet } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_TUNING, createAcademySnapshot, previewAcademyTrain, resolveAcademyAction, AcademyActionError } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { academyCourseRoster, stationAcademyCourses, type AcademyCourseStation } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { academyGradeOf, academyRatingScore, ACADEMY_GRADE_SCORE_MIN } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { prayerCreditedStats, readGoddessPrayerResults } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import { midtermMissRatingDeduction } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { ACADEMY_INJURY_RULES, readAcademyInjury, isInjured } from '../assets/scripts/core/systems/nurture/AcademyInjury';
import { canStartSummerCamp, startSummerCamp, summerCampStartTurn, type AcademySummerCampPolicy } from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import type { AcademyPrayerMentor } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import {
    ACADEMY_STAT_KEYS, ACADEMY_STAT_CAP, ACADEMY_STAT_TOTAL_CAP, ACADEMY_TACTIC_SLOTS, ACADEMY_TOTAL_TURNS, AcademyControlMode, AcademyId,
    type AcademyActionPayload, type AcademyStateSnapshot, type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { purchaseTacticWithKnowledge, readSnapshotKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { resolveOpportunityReplace } from '../assets/scripts/core/systems/nurture/AcademyOpportunityTrigger';
import tacticTierTable from '../assets/resources/data/academy-tactic-tiers.json';

export type Style = 'rest-often' | 'random' | 'specialty' | 'balanced' | 'ai';
export const SIM_STYLES: Style[] = ['specialty', 'rest-often', 'random', 'balanced', 'ai'];
const BONDS = [0, 40];
export const BOND_OF = (i: number): number => BONDS[i % 2];
const MENTORS = ['xun-yu', 'guo-jia', 'chen-qun'];
const MAX_STEPS = 600;
const SEASON_TURNS = ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason;
const LOW_ENERGY = 40;

export function simStarts(count: number): Record<AcademyStatKey, number>[] {
    const raw = generalsRaw as unknown as { generals?: { stats?: Record<string, number> }[] } | { stats?: Record<string, number> }[];
    const arr = (Array.isArray(raw) ? raw : raw.generals ?? []) as { stats?: Record<string, number>; [k: string]: unknown }[];
    const keys = ['str', 'lea', 'int', 'pol', 'cha'] as const;
    const pool = arr.map((g) => keys.map((k) => (typeof g.stats?.[k] === 'number' ? g.stats![k] : (g[k] as number)))).filter((r) => r.every((v) => typeof v === 'number'));
    let st = 987654321;
    const rnd = (): number => { st = (st * 1103515245 + 12345) & 0x7fffffff; return st / 0x80000000; };
    const out: Record<AcademyStatKey, number>[] = [];
    for (let i = 0; i < count; i++) {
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


/** 三個新機制的開關，預設全開（代表真實玩法）。 */
export interface SimMechanics { termTheme: boolean; inspirationFlash: boolean; gamble: boolean }
export const ALL_MECHANICS_ON: SimMechanics = { termTheme: true, inspirationFlash: true, gamble: true };
export const ALL_MECHANICS_OFF: SimMechanics = { termTheme: false, inspirationFlash: false, gamble: false };
function envSwitch(v: string | undefined): boolean { return !(v !== undefined && /^(0|off|false|no)$/i.test(v.trim())); }
/** 由環境變數 SIM_TERM_THEME／SIM_INSPIRATION／SIM_GAMBLE 讀開關；沒設一律開。 */
export function mechanicsFromEnv(env: Record<string, string | undefined> = process.env): SimMechanics {
    return { termTheme: envSwitch(env.SIM_TERM_THEME), inspirationFlash: envSwitch(env.SIM_INSPIRATION), gamble: envSwitch(env.SIM_GAMBLE) };
}

const WEN_STATS: readonly AcademyStatKey[] = ['int', 'pol'];
const WU_STATS: readonly AcademyStatKey[] = ['str', 'lea'];
const ACADEMY_SCHOOL_ID = 'ACAD_YINGCHUAN';

/** 加點到某科：受單科與總和上限限制，回傳實際加了多少。 */
function addStatCapped(s: AcademyStateSnapshot, key: AcademyStatKey, delta: number): { s: AcademyStateSnapshot; added: number } {
    const total = ACADEMY_STAT_KEYS.reduce((a, k) => a + s.stats[k], 0);
    const room = Math.min(ACADEMY_STAT_CAP - s.stats[key], ACADEMY_STAT_TOTAL_CAP - total);
    const added = Math.max(0, Math.min(delta, room));
    if (added === 0) return { s, added: 0 };
    return { s: { ...s, stats: { ...s.stats, [key]: s.stats[key] + added } } as AcademyStateSnapshot, added };
}
function clampEnergyTo(s: AcademyStateSnapshot, v: number): number { return Math.max(0, Math.min(s.energyMax ?? 100, v)); }

/** 校訓疊加：依動作種類，把本步的收穫（或精力回復）依修正值再調整一次。 */
function applyTermOverlay(prev: AcademyStateSnapshot, cur: AcademyStateSnapshot, kind: 'TRAIN' | 'OUTING' | 'REST', mod: AcademyTermModifiers, r: Run): AcademyStateSnapshot {
    let s = cur;
    if (kind === 'REST') {
        const gain = cur.energy - prev.energy;
        if (gain > 0 && mod.restRecoverPct !== 0) {
            const e = clampEnergyTo(cur, prev.energy + applyTermPct(gain, mod.restRecoverPct));
            r.termEnergy += e - cur.energy;
            s = { ...cur, energy: e } as AcademyStateSnapshot;
        }
        return s;
    }
    for (const k of ACADEMY_STAT_KEYS) {
        const g = cur.stats[k] - prev.stats[k];
        if (g <= 0) continue;
        const pct = kind === 'OUTING' ? mod.outingGainPct
            : WEN_STATS.includes(k) ? mod.wenTrainPct : WU_STATS.includes(k) ? mod.wuTrainPct : 0;
        if (pct === 0) continue;
        const extra = applyTermPct(g, pct) - g;
        if (extra > 0) { const x = addStatCapped(s, k, extra); s = x.s; r.termStat += x.added; }
        else if (extra < 0) { s = { ...s, stats: { ...s.stats, [k]: s.stats[k] + extra } } as AcademyStateSnapshot; r.termStat += extra; }
    }
    return s;
}

export function mulberryFor(seed: string): () => number {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
    let a = h >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}


export function enroll(seed: string, bond: number, start: Record<AcademyStatKey, number>, facLv: number, hasLine: boolean): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan-simall', childId: 'child-simall', academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { ...start }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const defs = MENTORS.map((id) => ({ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id)!, initialBond: bond }));
    const s = assignYingchuanMentors(base, defs);
    const lineageBurst = { policy: 'steady' as const, saveSeed: 7000 + seed.length * 131 + Number(seed.split('-')[1]), childKey: seed + '#1', contributors: [
        { sourceId: 'T1', role: 'teacher' as const, attr: 'int', compatTotal: 0, hasSecret: true },
        { sourceId: 'T2', role: 'teacher' as const, attr: 'str', compatTotal: 0, hasSecret: true },
        { sourceId: 'G1', role: 'grand' as const, attr: 'lea', compatTotal: 0, hasSecret: false },
        { sourceId: 'G2', role: 'grand' as const, attr: 'pol', compatTotal: 0, hasSecret: false },
        { sourceId: 'G3', role: 'grand' as const, attr: 'cha', compatTotal: 0, hasSecret: false },
        { sourceId: 'G4', role: 'grand' as const, attr: 'int', compatTotal: 0, hasSecret: false }] };
    return { ...s, ...(hasLine ? { lineageBurst } : {}), facilityLevel: facLv, injury: { kind: 'none', turnsLeft: 0 }, yearTrainByStat: {}, yearRingByStat: {} } as AcademyStateSnapshot;
}
function bestStat(station: Record<AcademyStatKey, AcademyCourseStation>, score: (s: AcademyCourseStation) => number): AcademyStatKey {
    let best: AcademyStatKey = ACADEMY_STAT_KEYS[0];
    for (const key of ACADEMY_STAT_KEYS) {
        if (score(station[key]) > score(station[best])) best = key;
    }
    return best;
}

function chooseTrain(s: AcademyStateSnapshot, style: Style, rand: () => number): { action: AcademyActionPayload; target: AcademyStatKey | null } {
    const rest = { action: { actionType: 'REST' } as AcademyActionPayload, target: null };
    const need = ACADEMY_GROWTH_RULES.energy.trainCost.max + ACADEMY_TUNING.midtermBalanceExtraEnergy;
    if (style === 'rest-often') {
        if (s.energy < 60) return rest;
        const target = ACADEMY_STAT_KEYS[s.currentTurn % ACADEMY_STAT_KEYS.length];
        return { action: { actionType: 'TRAIN', targetStat: target }, target };
    }
    if (style === 'random') {
        if (rand() < 0.2) return rest;
        const target = ACADEMY_STAT_KEYS[Math.floor(rand() * ACADEMY_STAT_KEYS.length)];
        return { action: { actionType: 'TRAIN', targetStat: target }, target };
    }
    if (style === 'ai') {
        if (s.energy < need) return rest;
        const station = stationAcademyCourses(s);
        const target = bestStat(station, (c) => c.mentors.length * 1000 + c.mentors.filter((m) => m.isSpecialty).length * 500 + c.bonusPct);
        return { action: { actionType: 'TRAIN', targetStat: target }, target };
    }
    if (style === 'balanced') {
        if (s.energy < need) return rest;
        let low: AcademyStatKey = ACADEMY_STAT_KEYS[0];
        for (const k of ACADEMY_STAT_KEYS) if (s.stats[k] < s.stats[low]) low = k;
        return { action: { actionType: 'TRAIN', targetStat: low }, target: low };
    }
    if (s.energy < need) return rest;
    const station = stationAcademyCourses(s);
    const target = bestStat(station, (c) => c.mentors.filter((m) => m.isSpecialty).length * 1000 + c.bonusPct);
    return { action: { actionType: 'TRAIN', targetStat: target }, target };
}


interface TacticTs { season: number; purchases: number; spent: number }
const TIER_RANK: Record<string, number> = { small: 0, medium: 1, large: 2 };
/** AI 買戰法：格滿就不買；季初機遇若出現待替換候選，一律選放棄（resolveOpportunityReplace(null)）。 */
function aiTactic(s: AcademyStateSnapshot, ts: TacticTs): { s: AcademyStateSnapshot; bought: number; abandoned: number } {
    if (s.opportunityPending) {
        return { s: resolveOpportunityReplace(s, null), bought: 0, abandoned: 1 };
    }
    const season = Math.floor((s.currentTurn - 1) / SEASON_TURNS);
    if (ts.season !== season) { ts.season = season; ts.purchases = 0; ts.spent = 0; }
    if (s.learnedTactics.length >= ACADEMY_TACTIC_SLOTS) return { s, bought: 0, abandoned: 0 };
    const table = tacticTierTable as unknown as { tiers: Record<string, string>; secretTacticIds?: string[] };
    const secretIds = table.secretTacticIds ?? [];
    const ids = Object.keys(table.tiers).sort((a, b) => TIER_RANK[table.tiers[a]] - TIER_RANK[table.tiers[b]]);
    for (const id of ids) {
        if (s.learnedTactics.includes(id)) continue;
        const tier = table.tiers[id] as 'small' | 'medium' | 'large';
        const res = purchaseTacticWithKnowledge(readSnapshotKnowledgeLedger(s), id, tier, {
            purchasesThisSeason: ts.purchases, spentThisSeason: ts.spent, learnedIds: s.learnedTactics, secretIds, turn: s.currentTurn,
        });
        if (res.ok) {
            ts.purchases++; ts.spent += res.price;
            return { s: { ...s, knowledgeLedger: res.ledger, academyPointsMigrated: true, learnedTactics: [...s.learnedTactics, id] } as AcademyStateSnapshot, bought: 1, abandoned: 0 };
        }
    }
    return { s, bought: 0, abandoned: 0 };
}

/** 靈感閃光疊加：成功訓練後擲一次，觸發就把該科這一步的成長依倍率補上差額。 */
function playInspiration(prev: AcademyStateSnapshot, cur: AcademyStateSnapshot, target: AcademyStatKey, streak: number, seedHex: string, r: Run): AcademyStateSnapshot {
    const bondMax = academyCourseRoster(prev).reduce((a, m) => Math.max(a, m.bond), 0);
    const res = rollBreakthrough({ mood: clampMood(prev.mood), bondMax, sameStatStreak: streak }, seedHex);
    if (!res.triggered) return cur;
    const gain = cur.stats[target] - prev.stats[target];
    if (gain <= 0) return cur;
    r.flash++;
    const x = addStatCapped(cur, target, applyBreakthroughGrowth(gain, res) - gain);
    r.flashStat += x.added;
    return x.s;
}

/** 賭一把疊加：精力 50 以上且沒受傷就賭，否則走安全選項；效果直接加在快照上（精力心情夾限）。 */
function playGamble(s: AcademyStateSnapshot, style: Style, seed: string, season: number, rand: () => number, r: Run): AcademyStateSnapshot {
    const events = listGambleEvents();
    const ev = events[Math.floor(rand() * events.length)];
    const injured = isInjured(readAcademyInjury(s.injury));
    const risk = s.energy >= 50 && !injured;
    let fx: GambleEffects;
    r.gambles++;
    if (risk) {
        const res = resolveGamble(ev, deriveAcademyRootSeed(`${seed}|${style}`, 'clan-simall', 'child-simall', AcademyId.YINGCHUAN, season + 1));
        fx = res.effects;
        if (res.outcome === 'bigSuccess') r.gambleBig++; else r.gambleFail++;
    } else {
        fx = resolveSafeOption(ev).effects;
        r.gambleSafe++;
    }
    let out = s;
    if (fx.growth > 0) {
        const target = bestStat(stationAcademyCourses(out), (c) => c.mentors.filter((m) => m.isSpecialty).length * 1000 + c.bonusPct);
        const x = addStatCapped(out, target, fx.growth); out = x.s; r.gambleGrowth += x.added;
    }
    out = { ...out, mood: clampMood(clampMood(out.mood) + fx.mood), energy: clampEnergyTo(out, out.energy + fx.energy) } as AcademyStateSnapshot;
    if (fx.injured && !isInjured(readAcademyInjury(out.injury))) {
        out = { ...out, injury: { kind: 'sprain', turnsLeft: ACADEMY_INJURY_RULES.sprain.durationTurns } } as AcademyStateSnapshot;
    }
    return out;
}

export interface Run {
    bought: number; abandoned: number; outOk: number; outFail: number; recFail: number;
    style: Style; bond: number; idx: number; graduated: boolean; steps: number; grade: string | null;
    midMet: boolean | null; midTotal: number; missed: boolean; trains: number; rainbow: number; failures: number;
    injuries: number; injuredTurns: number; injFail: number; energyZero: number; rec: number; lowRest: number;
    prayers: number; burst: number[]; applied: number[]; overflow: number[]; statTotal: number; score: number;
    termStat: number; termEnergy: number; flash: number; flashStat: number; gambles: number; gambleBig: number; gambleFail: number; gambleSafe: number; gambleGrowth: number;
    snapshot?: AcademyStateSnapshot; camp: string; campStartTurn: number; burstHit: number; rainbowTurns: number[]; chronPrayer: number; clampHits: number; clampCut: number; stats: Record<AcademyStatKey, number>;
}

export function runOne(style: Style, bond: number, idx: number, start: Record<AcademyStatKey, number>, mech: SimMechanics = ALL_MECHANICS_ON, keepSnapshot = false): Run {
    const mix = mulberryFor(`mix|${idx}`); const facLv = 1 + Math.floor(mix() * 5); const hasLine = mix() < 0.5;
    const seed = `simall-${idx}`;
    const rand = mulberryFor(`${seed}|${bond}|${style}`);
    let s = enroll(seed, bond, start, facLv, hasLine);
    const tts: TacticTs = { season: -1, purchases: 0, spent: 0 };
    const r: Run = { termStat: 0, termEnergy: 0, flash: 0, flashStat: 0, gambles: 0, gambleBig: 0, gambleFail: 0, gambleSafe: 0, gambleGrowth: 0, outOk: 0, outFail: 0, recFail: 0, bought: 0, abandoned: 0, style, bond, idx, graduated: false, steps: 0, grade: null, midMet: null, midTotal: 0, missed: false, trains: 0, rainbow: 0, failures: 0,
        injuries: 0, injuredTurns: 0, injFail: 0, energyZero: 0, rec: 0, lowRest: 0, prayers: 0, burst: [], applied: [], overflow: [], statTotal: 0, score: 0, camp: '', campStartTurn: 0, burstHit: 0, rainbowTurns: [], chronPrayer: 0, clampHits: 0, clampCut: 0, stats: {} as Record<AcademyStatKey, number> };
    let midtermSeen = false;
    const outed = new Set<number>();
    let burstDone = false; let campDone = false;
    let theme = pickTermTheme(seed, ACADEMY_SCHOOL_ID, 0); let themeSeason = -1;
    const gambled = new Set<number>(); const gambleRand = mulberryFor(`${seed}|${bond}|${style}|gamble`);
    let streak = 0; let lastTarget: AcademyStatKey | null = null;
    const after = (prev: AcademyStateSnapshot, cur: AcademyStateSnapshot): void => {
        if (cur.energy <= 0) r.energyZero++;
        const wasInj = isInjured(readAcademyInjury(prev.injury));
        const nowInj = isInjured(readAcademyInjury(cur.injury));
        if (wasInj) r.injuredTurns++;
        if (!wasInj && nowInj) r.injuries++;
    };
    for (; r.steps < MAX_STEPS && !s.graduated; r.steps++) {
        if (s.pendingInterrupt) {
            if (s.pendingInterrupt === 'MIDTERM' && !midtermSeen) {
                midtermSeen = true; r.midMet = midtermGoalMet(s.stats);
                r.midTotal = ACADEMY_STAT_KEYS.reduce((a, k) => a + s.stats[k], 0);
            }
            const option = s.interruptOptions[0];
            s = resolveAcademyAction(s, option === undefined ? { actionType: 'RESOLVE_INTERRUPT' } : { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option }, YINGCHUAN_GIMMICK);
            continue;
        }
        if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) }, YINGCHUAN_GIMMICK);
            continue;
        }
        if (!campDone && s.summerCamp == null && s.currentTurn >= 19 && s.currentTurn <= 22 && !canStartSummerCamp(s.energy).ok) {
            const prevR = s;
            s = resolveAcademyAction(s, { actionType: 'REST' } as AcademyActionPayload, YINGCHUAN_GIMMICK);
            if (mech.termTheme) s = applyTermOverlay(prevR, s, 'REST', theme.modifiers, r);
            after(prevR, s); continue;
        }
        if (s.currentTurn >= summerCampStartTurn() && s.currentTurn <= summerCampStartTurn() + 3 && !campDone && s.summerCamp == null && canStartSummerCamp(s.energy).ok) {
            campDone = true;
            const st = s.stats;
            let pol: AcademySummerCampPolicy = 'BALANCED';
            if (style === 'specialty' || style === 'rest-often') {
                const wen = st.int + st.pol, wu = st.str + st.lea, you = st.cha * 2;
                pol = wen >= wu && wen >= you ? 'WEN' : wu >= you ? 'WU' : 'YOUXUE';
            }
            s = { ...s, summerCamp: startSummerCamp(pol) } as AcademyStateSnapshot;
            r.camp = pol; r.campStartTurn = s.currentTurn;
        }
        const tk = aiTactic(s, tts); s = tk.s; r.bought += tk.bought; r.abandoned += tk.abandoned;
        const season = Math.floor((s.currentTurn - 1) / SEASON_TURNS);
        const first = (s.currentTurn - 1) % SEASON_TURNS === 0;
        if (mech.termTheme && season !== themeSeason) { themeSeason = season; theme = pickTermTheme(seed, ACADEMY_SCHOOL_ID, season); }
        if (mech.gamble && first && !gambled.has(season)) {
            gambled.add(season);
            s = playGamble(s, style, seed, season, gambleRand, r);
        }
        const prev = s;
        if (first && !outed.has(season)) {
            try { const nx = resolveAcademyAction(s, { actionType: 'OUTING' }, YINGCHUAN_GIMMICK); outed.add(season); r.outOk++; s = nx; if (mech.termTheme) s = applyTermOverlay(prev, s, 'OUTING', theme.modifiers, r); after(prev, s); continue; }
            catch (e) { if (!(e instanceof AcademyActionError)) throw e; r.outFail++; }
        }
        if (s.energy < LOW_ENERGY) {
            try { const nx = resolveAcademyAction(s, { actionType: 'RECUPERATE' }, YINGCHUAN_GIMMICK); r.rec++; s = nx; if (mech.termTheme) s = applyTermOverlay(prev, s, 'REST', theme.modifiers, r); after(prev, s); continue; }
            catch (e) { if (!(e instanceof AcademyActionError)) throw e; r.recFail++; }
        }
        const { action, target } = chooseTrain(s, style, rand);
        if (action.actionType === 'REST' || target === null) {
            if (s.energy < ACADEMY_GROWTH_RULES.energy.trainCost.max) r.lowRest++;
            s = resolveAcademyAction(s, action, YINGCHUAN_GIMMICK);
            if (mech.termTheme) s = applyTermOverlay(prev, s, 'REST', theme.modifiers, r);
            after(prev, s); continue;
        }
        const wasInj = isInjured(readAcademyInjury(s.injury));
        s = resolveAcademyAction(s, action, YINGCHUAN_GIMMICK);
        r.trains++;
        const fx = s.lastTrainFx;
        if (fx?.failed) { r.failures++; if (wasInj) r.injFail++; }
        if (fx?.rainbow) { r.rainbow++; r.rainbowTurns.push(prev.currentTurn); }
        streak = lastTarget === target ? streak + 1 : 1; lastTarget = target;
        if (mech.termTheme) s = applyTermOverlay(prev, s, 'TRAIN', theme.modifiers, r);
        if (mech.inspirationFlash && !fx?.failed) s = playInspiration(prev, s, target, streak, `${seed}|${bond}|${style}|insp|${prev.currentTurn}`, r);
        after(prev, s);
    }
    r.burstHit = s.burstState ? s.burstState.history.reduce((a, h) => a + h.hits.reduce((x, y) => x + y.stat, 0), 0) : 0;
    r.graduated = s.graduated;
    if (keepSnapshot) r.snapshot = s;
    r.missed = s.midtermMissed === true;
    r.stats = { ...s.stats };
    r.statTotal = ACADEMY_STAT_KEYS.reduce((a, k) => a + s.stats[k], 0);
    const ded = midtermMissRatingDeduction(s.midtermMissed);
    r.score = academyRatingScore(s.stats, ded);
    r.grade = academyGradeOf(s.stats, ded);
    const res = readGoddessPrayerResults(s);
    r.prayers = res.length;
    for (const x of res) {
        const ab = x.achievements.reduce((a, y) => a + (y.reward.allStatBonus ?? 0), 0);
        let raw = 0; for (const k of ACADEMY_STAT_KEYS) raw += Math.min(500, x.statsAfter[k] + ab);
        const cr = prayerCreditedStats(x); const cs = ACADEMY_STAT_KEYS.reduce((a, k) => a + cr[k], 0);
        if (raw > cs) { r.clampHits++; r.clampCut += raw - cs; }
    }
    for (const x of res) { r.burst.push(x.totalBurst); r.applied.push(x.totalApplied); r.overflow.push(x.overflowTotal); }
    r.chronPrayer = s.chronicles.filter((c) => c.title === '女神祈禱').length;
    return r;
}

/** 跑一批：每種玩法 count 局（開局五維共用同一組固定種子）。 */
export function runBatch(count: number, mech: SimMechanics = ALL_MECHANICS_ON, styles: Style[] = SIM_STYLES): Run[] {
    const starts = simStarts(count);
    const runs: Run[] = [];
    for (const style of styles) starts.forEach((st, i) => runs.push(runOne(style, BOND_OF(i), i, st, mech)));
    return runs;
}

if (require.main === module) {
    const mech = mechanicsFromEnv();
    const t0 = Date.now();
    const runs = runBatch(Number(process.env.NSTART || 200), mech);
    fs.writeFileSync(process.env.SIM_OUT as string, JSON.stringify({ mech, T: ACADEMY_GRADE_SCORE_MIN, midGoal: ACADEMY_GROWTH_RULES.midtermGoal, ded: ACADEMY_GROWTH_RULES.rating.midtermMissDeduction, runs }));
    console.log('runs', runs.length, 'ms', Date.now() - t0, JSON.stringify(mech));
}
