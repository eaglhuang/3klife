/**
 * 學府養成整輪（36 回合）批次模擬：給平衡用。參數與輸出欄位見同目錄 sim-academy-run.README.md。
 *
 *   npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
 *     --project tsconfig.test.json tools_node/sim-academy-run.ts --runs=200 --seed=base --out=temp/sim.csv
 *
 * 只呼叫正式規則（applyAcademyStep、引擎、夏訓、風華祭、結業、期末加點），不複製公式、不改產品碼、不用 Math.random。
 */
import * as fs from 'fs';
import * as path from 'path';
import generalsRaw from '../assets/resources/data/generals.json';
import aptitudeJson from '../assets/resources/data/academy-aptitude.json';
import { childBaseStat } from '../assets/scripts/core/systems/BreedingSystem';
import { applyEpBonus, rollEpBonus } from '../assets/scripts/core/systems/EpLegacyBonus';
import { topTwoLegacyStats } from '../assets/scripts/core/systems/GenerationalLegacy';
import { buildAcademyLineageBurst, attachAcademyLineageBurst } from '../assets/scripts/core/systems/LineageAcademyBridge';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { AcademyActionError, createAcademySnapshot, startAcademySummerCamp } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { applyAcademyStep } from '../assets/scripts/core/systems/nurture/AcademyStepRule';
import { ACADEMY_GROWTH_RULES, clampMood, midtermGoalMet, moodTierOf } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { getAcademyCourseCards } from '../assets/scripts/core/systems/nurture/AcademyCoursePlacement';
import { academyMentorRarityOf, stationAcademyCourses } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { applyOriginTalent } from '../assets/scripts/core/systems/nurture/AcademyOriginTalent';
import { ACADEMY_MOOD_POINTS } from '../assets/scripts/core/systems/nurture/AcademyMood';
import { ACADEMY_INJURY_ENERGY, isInjured, readAcademyInjury } from '../assets/scripts/core/systems/nurture/AcademyInjury';
import { ACADEMY_SUMMER_CAMP_POLICIES, summerCampStartTurn, type AcademySummerCampPolicy } from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import { pickAcademySummerEvent } from '../assets/scripts/core/systems/nurture/AcademySummerEventPicker';
import { applyAcademySummerEvent } from '../assets/scripts/ui/core/AcademyFlowWiring';
import { autumnFestivalEndTurn } from '../assets/scripts/core/systems/nurture/AcademyAutumnFestival';
import { academyFestivalResultOf, claimAcademyFestivalReward } from '../assets/scripts/core/systems/nurture/AcademyFestivalClaim';
import { academyFestivalCast } from '../assets/scripts/ui/coreux/AcademyFestivalLayout';
import { eatCanteenDish } from '../assets/scripts/core/systems/nurture/AcademyCanteenWire';
import { prepareAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduationRule';
import { academyGradeOf, academyRatingScore, midtermMissRatingDeduction } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { adjustFinalAlloc, type AcademyFinalAllocState } from '../assets/scripts/core/systems/nurture/AcademyFinalAllocation';
import { applyFinalAllocToGeneral, finalAllocStateFor, generalStatsOf, withKnowledgeLedgerFromSnapshot } from '../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';
import { HIDDEN_EVENT_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyHiddenEvent';
import { SECRET_ROUTE_CONFIG } from '../assets/scripts/core/systems/nurture/AcademySecretRoutes';
import { ACADEMY_SUMMER_GRAD_CONFIG } from '../assets/scripts/core/systems/nurture/AcademySummerGradEvents';
import { ACADEMY_SUPPORT_BOND_CONFIG, type SupportBondMentor } from '../assets/scripts/core/systems/nurture/AcademySupportBondChain';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors, type YingchuanMentorDef } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import {
    ACADEMY_STAT_KEYS, AcademyControlMode, AcademyId,
    type AcademyActionPayload, type AcademyStateSnapshot, type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';

export const POLICIES = ['random', 'greedy', 'mood', 'rainbow', 'expert', 'player'] as const;
/** player（合理玩家）：精力低於此值才休息（不看心情） */
const PLAYER_REST_ENERGY = 40;
/** player：心情畫面標籤為「低落」（moodTierOf 的 LOW，與 AcademyFlowView 的 sess.mood 同源）才外出 */
const PLAYER_LOW_TIER = 'LOW';
export type Policy = typeof POLICIES[number];
const ENABLE_NAMES = ['aptitude', 'hidden', 'secret', 'summer-grad', 'support-bond'] as const;
type Stats = Record<AcademyStatKey, number>;

export interface SimOptions {
    runs: number;
    seed: string;
    student: string;
    policies: Policy[];
    mentors: string;
    rarity: string;
    bond: number;
    age: number;
    origin: string | null;
    restEnergy: number;
    restMood: number;
    event: 'random' | 'first' | 'last';
    outing: 'season' | 'off';
    recuperate: number;
    camp: 'auto' | 'off' | AcademySummerCampPolicy;
    festival: boolean;
    canteen: boolean;
    lineage: boolean;
    alloc: 'lowest' | 'highest' | 'even' | 'none';
    enable: string[];
    moodPoints: boolean;
    /** 只改 sim 記憶體內的期中門檻（五項總和）；null＝用 academy-growth-rules.json */
    midtermGoal: number | null;
    /** 只改 sim 記憶體內的 ACADEMY_INJURY_ENERGY.enabled（受傷依精力）；預設關 */
    injuryEnergy: boolean;
    /** 目錄路徑：每策略寫一個 hist-<策略>-<期中門檻>.json（期末 ratingScore 取整數分 → 次數）；null＝不寫 */
    scoreHistogram: string | null;
}

export const DEFAULT_OPTIONS: SimOptions = {
    runs: 200, seed: 'base', student: 'random', policies: ['random', 'greedy', 'mood'],
    mentors: 'xun-yu,guo-jia,chen-qun', rarity: 'R', bond: 0, age: 15, origin: null,
    restEnergy: ACADEMY_GROWTH_RULES.energy.trainCost.max + 5, restMood: 30, event: 'random',
    outing: 'season', recuperate: 0, camp: 'auto', festival: true, canteen: false, lineage: true,
    alloc: 'lowest', enable: [], moodPoints: false, midtermGoal: null, injuryEnergy: false, scoreHistogram: null,
};

export interface SimRow {
    run: number; policy: Policy; seed: string; studentId: string;
    start: Stats; grad: Stats; final: Stats;
    total: number; ratingScore: number; grade: string; gradeAfterAlloc: string;
    midtermMet: boolean; mood: number; moodAvg: number; injuries: number;
    events: number; seasonEvents: number; schoolEvents: number; gambleEvents: number; clubEvents: number; summerEvents: number; hiddenEvents: number; secretEvents: number;
    debates: number; trains: number; failures: number; rainbows: number; rests: number; outings: number; recuperates: number; moodJumps: number; injuries: number; injuredRests: number;
    camp: string; festivalRank: number; rivalWins: number; allocPoints: number; allocUsed: number;
}

/** FNV-1a ＋ mulberry32：只給「玩家怎麼選」用，與引擎亂數分開 */
function rngFor(text: string): () => number {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    let a = h >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

type RawGeneral = { id: string; name?: string; stats?: Partial<Stats> } & Partial<Stats>;
const GENERALS: RawGeneral[] = (() => {
    const raw = generalsRaw as unknown as RawGeneral[] | { generals?: RawGeneral[] };
    return Array.isArray(raw) ? raw : raw.generals ?? [];
})();
const statsOfGeneral = (g: RawGeneral): Partial<Stats> => {
    const out: Partial<Stats> = {};
    for (const k of ACADEMY_STAT_KEYS) out[k] = typeof g.stats?.[k] === 'number' ? g.stats![k] : g[k];
    return out;
};
const COMPLETE = GENERALS.filter((g) => ACADEMY_STAT_KEYS.every((k) => typeof statsOfGeneral(g)[k] === 'number'));

/** random＝雙親平均 × EP（BreedingSystem 公式）抽樣；也可給「str,lea,int,pol,cha」或 generals.json 的 id */
function studentStart(opt: SimOptions, index: number): { id: string; stats: Stats } {
    if (opt.student.indexOf(',') >= 0) {
        const v = opt.student.split(',').map(Number);
        if (v.length !== 5 || v.some((x) => !Number.isFinite(x))) throw new Error('--student 五維要寫成 str,lea,int,pol,cha');
        return { id: 'custom', stats: { str: v[0], lea: v[1], int: v[2], pol: v[3], cha: v[4] } };
    }
    if (opt.student !== 'random') {
        const g = COMPLETE.find((x) => x.id === opt.student);
        if (!g) throw new Error(`--student 找不到武將或缺五維：${opt.student}`);
        return { id: g.id, stats: statsOfGeneral(g) as Stats };
    }
    const rnd = rngFor(`${opt.seed}|student|${index}`);
    const father = COMPLETE[Math.floor(rnd() * COMPLETE.length)];
    const mother = COMPLETE[Math.floor(rnd() * COMPLETE.length)];
    const ep = 50 + rnd() * 50;
    const stats = {} as Stats;
    for (const k of ACADEMY_STAT_KEYS) {
        const base = childBaseStat(statsOfGeneral(father)[k]!, statsOfGeneral(mother)[k]!, ep);
        stats[k] = applyEpBonus(base, Math.round(rollEpBonus(ep, rnd)));
    }
    return { id: `${father.id}x${mother.id}`, stats };
}

/** --mentors：逗號分隔武將 id，可加 :稀有度:專長（例 guo-jia:SSR:int）；none＝不帶教官 */
function mentorDefs(opt: SimOptions): { defs: YingchuanMentorDef[]; teachers: { sourceId: string; stats: Partial<Stats> }[] } {
    const defs: YingchuanMentorDef[] = [];
    const teachers: { sourceId: string; stats: Partial<Stats> }[] = [];
    const specs = opt.mentors === 'none' ? [] : opt.mentors.split(',');
    specs.forEach((spec, i) => {
        const [id, rarity, specialty] = spec.split(':');
        const catalog = YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id);
        const general = GENERALS.find((g) => g.id === id);
        if (!catalog && !general) throw new Error(`--mentors 找不到：${id}`);
        const base = catalog ?? { ...YINGCHUAN_MENTOR_CATALOG[i % YINGCHUAN_MENTOR_CATALOG.length], generalId: id, name: general!.name ?? id };
        const stats = general ? statsOfGeneral(general) : {};
        defs.push({
            ...base,
            initialBond: opt.bond,
            rarity: academyMentorRarityOf(rarity || opt.rarity),
            // 專長：同遊戲入學，取武將最高屬性
            specialty: (specialty as AcademyStatKey) || (general ? topTwoLegacyStats(stats as never)[0] : undefined),
        } as YingchuanMentorDef);
        if (general) teachers.push({ sourceId: id, stats });
    });
    return { defs, teachers };
}

/** 只改記憶體內的旗標物件，不寫檔；每個程序只跑一組旗標 */
export function enableFlags(names: readonly string[]): void {
    for (const name of names) {
        if ((ENABLE_NAMES as readonly string[]).indexOf(name) < 0) throw new Error(`--enable 不認得：${name}（可用 ${ENABLE_NAMES.join(',')}）`);
        const target: unknown = name === 'aptitude' ? aptitudeJson : name === 'hidden' ? HIDDEN_EVENT_CONFIG
            : name === 'secret' ? SECRET_ROUTE_CONFIG : name === 'summer-grad' ? ACADEMY_SUMMER_GRAD_CONFIG : ACADEMY_SUPPORT_BOND_CONFIG;
        (target as { enabled: boolean }).enabled = true;
    }
}

const statsCopy = (s: Readonly<Stats>): Stats => ({ str: s.str, lea: s.lea, int: s.int, pol: s.pol, cha: s.cha });
const sumStats = (s: Readonly<Stats>): number => ACADEMY_STAT_KEYS.reduce((a, k) => a + s[k], 0);
const lowestStat = (s: Readonly<Stats>): AcademyStatKey => ACADEMY_STAT_KEYS.reduce((a, k) => (s[k] < s[a] ? k : a), ACADEMY_STAT_KEYS[0]);

/**
 * expert（高手）決策規則（只用既有合法行為：REST／TRAIN／OUTING）：
 * 1. 精力低於 restEnergy 就休息（與所有策略相同）。
 * 2. 最近 6 次訓練（休息後清空）中，失敗率 ≥ 50% 且至少 3 筆，才休息；心情低本身不觸發休息。
 * 3. 訓練目標：期中前（回合 ≤ midtermGoal.turn）且五項總和未達門檻時，選「期望增益」最大的屬性
 *    （彩圈數×1000＋加成％，同 rainbow 的評分）；其餘時候選最低屬性（補平衡，利於期末加點）。
 * 外出（心情 < restMood 且本季未外出）由 runOne 處理，不在這裡。
 */
function expertTarget(s: AcademyStateSnapshot): AcademyStatKey {
    const goal = ACADEMY_GROWTH_RULES.midtermGoal;
    if (s.currentTurn <= goal.turn && sumStats(s.stats) < goal.fiveStatTotalAtLeast) {
        const station = stationAcademyCourses(s);
        const score = (k: AcademyStatKey): number => station[k].rainbowCount * 1000 + station[k].bonusPct;
        return ACADEMY_STAT_KEYS.reduce((a, k) => (score(k) > score(a) ? k : a), ACADEMY_STAT_KEYS[0]);
    }
    return lowestStat(s.stats);
}

/**
 * player（合理玩家）：只用玩家畫面看得到的資訊（不用 Coalition 評分、彩圈評分、內部總和）。
 * 決策順序：
 * a. 精力低於 PLAYER_REST_ENERGY（40）→ 休息。
 * b. 受傷中 → 去保健室（REST，痊癒；同引擎 restClearsInjury）。
 * c. 心情畫面標籤為「低落」且本季未外出 → 外出（一季最多一次）。
 * d. 其餘：練習列中「預計成長」（畫面上的 +N，即 card.gainPreview）最高的一項；
 *    風險標示「高」的不選；若全部是高，就在全部裡選預計成長最高的。
 * 來源（只讀，不改遊戲程式）：
 * - 預計成長與風險標示：AcademyCoursePlacement.getAcademyCourseCards（畫面練習卡 gainPreview／injuryRisk，
 *   UI 來源 AcademyStageView.courseOf 與 AcademyMobileData.academyMobileDataOf）。
 * - 受傷風險：AcademyInjury.injuryRiskLevelOf(injuryTriggerChancePct)（練習鈕旁「受傷風險」同一函式）。
 * - 心情標籤：AcademyGrowthRules.moodTierOf（AcademyFlowView 的 sess.mood 同源）。
 */
function playerPickStat(s: AcademyStateSnapshot): AcademyStatKey {
    const cards = getAcademyCourseCards(s);
    const open = cards.filter((c) => c.injuryRisk !== 'high');
    const pool = open.length > 0 ? open : cards;
    return pool.reduce((a, c) => (c.gainPreview > a.gainPreview ? c : a), pool[0]).stat;
}

function playerChoice(s: AcademyStateSnapshot, outingOpen: boolean): AcademyActionPayload {
    if (s.energy < PLAYER_REST_ENERGY) return { actionType: 'REST' };
    if (isInjured(readAcademyInjury(s.injury))) return { actionType: 'REST' };
    if (outingOpen && moodTierOf(clampMood(s.mood)).id === PLAYER_LOW_TIER) return { actionType: 'OUTING' };
    return { actionType: 'TRAIN', targetStat: playerPickStat(s) };
}

function chooseAction(s: AcademyStateSnapshot, policy: Policy, opt: SimOptions, rand: () => number, recent: readonly boolean[]): AcademyActionPayload {
    const rest: AcademyActionPayload = { actionType: 'REST' };
    if (policy === 'player') return playerChoice(s, false);
    if (s.energy < opt.restEnergy) return rest;
    if (policy === 'expert') {
        const fails = recent.filter((f) => f).length;
        if (recent.length >= 3 && fails / recent.length >= 0.5) return rest;
        return { actionType: 'TRAIN', targetStat: expertTarget(s) };
    }
    if (policy === 'mood' && clampMood(s.mood) < opt.restMood) return rest;
    let target: AcademyStatKey;
    if (policy === 'random') target = ACADEMY_STAT_KEYS[Math.floor(rand() * ACADEMY_STAT_KEYS.length)];
    else if (policy === 'rainbow') {
        const station = stationAcademyCourses(s);
        const score = (k: AcademyStatKey): number => station[k].rainbowCount * 1000 + station[k].bonusPct;
        target = ACADEMY_STAT_KEYS.reduce((a, k) => (score(k) > score(a) ? k : a), ACADEMY_STAT_KEYS[0]);
    } else target = lowestStat(s.stats);
    return { actionType: 'TRAIN', targetStat: target };
}

function allocate(state: AcademyFinalAllocState, stats: Readonly<Stats>, mode: SimOptions['alloc']): AcademyFinalAllocState {
    if (mode === 'none') return state;
    let cur = state;
    const now: Stats = statsCopy(stats);
    const full: AcademyStatKey[] = [];
    for (let i = 0; full.length < ACADEMY_STAT_KEYS.length; i++) {
        const open = ACADEMY_STAT_KEYS.filter((k) => full.indexOf(k) < 0);
        const key = mode === 'even' ? open[i % open.length]
            : open.reduce((a, k) => ((mode === 'lowest' ? now[k] < now[a] : now[k] > now[a]) ? k : a), open[0]);
        const next = adjustFinalAlloc(cur, key, 1);
        if (next === cur) { full.push(key); continue; }
        cur = next;
        now[key] += 1;
    }
    return cur;
}

/** 只給統計用：每個決策點回報（回合, 五項總和）；不影響結果 */
export type PaceTrace = (turn: number, total: number) => void;

export function runOne(opt: SimOptions, index: number, policy: Policy, trace?: PaceTrace): SimRow {
    const seed = `${opt.seed}-${index}`;
    const rand = rngFor(`${seed}|${policy}|action`);
    const eventRand = rngFor(`${seed}|${policy}|event`);
    const student = studentStart(opt, index);
    const childId = `sim-child-${index}`;
    const origin = applyOriginTalent(student.stats, opt.origin);
    const { defs, teachers } = mentorDefs(opt);

    // 入學：旗標組合照 AcademyFlowController._buildSnapshot
    let s = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'sim-clan', childId, academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: origin.stats, controlMode: AcademyControlMode.MANUAL, childOrigin: opt.origin, childAge: opt.age,
        eventChains: true, termThemes: true, gamble: true, breakthrough: true, hiddenEvents: true,
        ...(opt.enable.indexOf('secret') >= 0 ? { secretEvents: true } : {}),
    }, YINGCHUAN_GIMMICK);
    if (opt.lineage) s = attachAcademyLineageBurst(s, buildAcademyLineageBurst({ teachers, grands: [], worldSeed: seed, childId, admissionTurn: 1 }));
    s = assignYingchuanMentors(s, defs);
    const bondMentors: SupportBondMentor[] = opt.enable.indexOf('support-bond') >= 0
        ? defs.map((d) => ({ cardId: d.generalId, bondKey: d.generalId })) : [];
    const start = statsCopy(s.stats);

    const n = { seasonEvents: 0, schoolEvents: 0, gambleEvents: 0, clubEvents: 0, summerEvents: 0, debates: 0, trains: 0, failures: 0, rainbows: 0, rests: 0, outings: 0, recuperates: 0, moodJumps: 0, injuries: 0, injuredRests: 0 };
    /** 只統計：單次狀態變化心情跳動超過 20 點就計 1 次；由未受傷變成受傷就計 1 次受傷（不影響結果） */
    const noteMood = (prev: AcademyStateSnapshot, next: AcademyStateSnapshot): void => {
        if (Math.abs(clampMood(next.mood) - clampMood(prev.mood)) > 20) n.moodJumps++;
        if (!isInjured(readAcademyInjury(prev.injury)) && isInjured(readAcademyInjury(next.injury))) n.injuries++;
    };
    let camp = '';
    let festivalRank = 0;
    let midtermMet = false;
    let moodSum = 0;
    let moodCount = 0;
    const outedSeasons = new Set<number>();
    /** expert 用：最近訓練是否失敗（休息後清空） */
    const recent: boolean[] = [];
    const perSeason = ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason;

    const step = (action: AcademyActionPayload): void => {
        const before = s;
        const out = applyAcademyStep({ committed: before, before, action: null, acknowledged: true }, { action, supportBondMentors: bondMentors });
        s = out.record.committed;
        noteMood(before, s);
    };

    const playFestival = (): void => {
        const result = academyFestivalResultOf(s, academyFestivalCast(s.prngSeedHex, childId));
        festivalRank = result.rank;
        const beforeFest = s;
        s = claimAcademyFestivalReward(s, result, defs.map((d) => d.generalId));
        noteMood(beforeFest, s);
    };

    for (let guard = 0; !s.graduated; guard++) {
        if (guard > 600) throw new Error(`run ${index}（${policy}）超過步數上限，停在第 ${s.currentTurn} 回合 ${s.pendingInterrupt ?? ''}`);
        if (s.pendingInterrupt) {
            const kind = s.pendingInterrupt;
            const options = s.interruptOptions;
            if (kind === 'MIDTERM') midtermMet = !s.midtermMissed && midtermGoalMet(s.stats);
            else if (kind === 'SEASON_EVENT') n.seasonEvents++;
            else if (kind === 'SCHOOL_EVENT') n.schoolEvents++;
            else if (kind === 'GAMBLE_EVENT') n.gambleEvents++;
            const at = opt.event === 'first' ? 0 : opt.event === 'last' ? options.length - 1 : Math.floor(eventRand() * options.length);
            step({ actionType: 'RESOLVE_INTERRUPT', selectedOptionId: options[at] });
            continue;
        }
        const blocking = YINGCHUAN_GIMMICK.blockingInteraction!(s);
        if (blocking) {
            const auto = YINGCHUAN_GIMMICK.autoInteraction!(s);
            if (blocking !== 'EVENT') { n.debates++; step({ actionType: 'GIMMICK_INTERACT', selectedOptionId: auto }); continue; }
            n.clubEvents++;
            const choice = opt.event === 'first' ? 'A' : opt.event === 'last' ? 'B' : eventRand() < 0.5 ? 'A' : 'B';
            try { step({ actionType: 'GIMMICK_INTERACT', selectedOptionId: `EVENT:${choice}` }); }
            catch { step({ actionType: 'GIMMICK_INTERACT', selectedOptionId: auto }); }
            continue;
        }
        if (opt.canteen) { const meal = eatCanteenDish(s); if (meal) { noteMood(s, meal.snapshot); s = meal.snapshot; } }
        if (opt.camp !== 'off' && !camp && s.currentTurn >= summerCampStartTurn()) {
            const campPolicy: AcademySummerCampPolicy = opt.camp === 'auto'
                ? ACADEMY_SUMMER_CAMP_POLICIES[Math.floor(eventRand() * ACADEMY_SUMMER_CAMP_POLICIES.length)] : opt.camp;
            try {
                const beforeCamp = s;
                const next = startAcademySummerCamp(s, campPolicy);
                const rootKey = next.inheritSeedHex ?? `${next.clanUuid}|${next.childId}|${next.academyId}`;
                s = applyAcademySummerEvent(next, pickAcademySummerEvent(rootKey, next.currentTurn, campPolicy, { mood: clampMood(next.mood), energy: next.energy }));
                noteMood(beforeCamp, s);
                camp = campPolicy;
                n.summerEvents++;
            } catch (e) {
                if (!(e instanceof AcademyActionError)) throw e;
            }
        }
        const turn = s.currentTurn;
        const season = Math.floor((turn - 1) / perSeason);
        trace?.(turn, sumStats(s.stats));
        // expert：心情低於 restMood 才外出（一季最多一次）；其他非 player 策略沿用季初外出；player 外出在下方 playerChoice
        const wantOuting = opt.outing === 'season' && policy !== 'player' && (policy === 'expert' ? clampMood(s.mood) < opt.restMood : true);
        if (wantOuting && !outedSeasons.has(season)) {
            outedSeasons.add(season);
            try { step({ actionType: 'OUTING' }); n.outings++; continue; }
            catch (e) { if (!(e instanceof AcademyActionError)) throw e; }
        }
        if (s.energy < opt.recuperate) {
            const hurtRecup = isInjured(readAcademyInjury(s.injury));
            try { step({ actionType: 'RECUPERATE' }); n.recuperates++; if (hurtRecup) n.injuredRests++; continue; }
            catch (e) { if (!(e instanceof AcademyActionError)) throw e; }
        }
        let action = policy === 'player'
            ? playerChoice(s, opt.outing === 'season' && !outedSeasons.has(season))
            : chooseAction(s, policy, opt, rand, recent);
        if (action.actionType === 'OUTING') {
            outedSeasons.add(season);
            try { step(action); n.outings++; continue; }
            catch (e) { if (!(e instanceof AcademyActionError)) throw e; action = { actionType: 'TRAIN', targetStat: playerPickStat(s) }; }
        }
        const hurtBefore = isInjured(readAcademyInjury(s.injury));
        step(action);
        if (action.actionType === 'REST') { n.rests++; recent.length = 0; if (hurtBefore) n.injuredRests++; }
        else {
            n.trains++;
            if (s.lastTrainFx?.failed) n.failures++;
            if (s.lastTrainFx?.rainbow) n.rainbows++;
            recent.push(!!s.lastTrainFx?.failed);
            if (recent.length > 6) recent.shift();
        }
        moodSum += clampMood(s.mood);
        moodCount++;
        if (opt.festival && turn === autumnFestivalEndTurn()) playFestival();
    }
    // 風華祭沒演到（該回合最後一步不是訓練／休息）：同遊戲，結業時補演
    if (opt.festival && !festivalRank) playFestival();

    // 結業結算 → 期末加點（同遊戲：評級在加點前決定）
    const child = { id: childId, name: childId, ...student.stats } as unknown as GeneralConfig;
    const plan = prepareAcademyGraduation(child, [], s);
    const endSnapshot: AcademyStateSnapshot = plan.settled?.snapshot ?? s;
    const graduate = withKnowledgeLedgerFromSnapshot(plan.applied.general, endSnapshot);
    const grade = plan.applied.grade;
    const grad = statsCopy(generalStatsOf(graduate));
    const allocState = finalAllocStateFor(graduate);
    const allocated = applyFinalAllocToGeneral(graduate, allocate(allocState, grad, opt.alloc), grade);
    const final = statsCopy(generalStatsOf(allocated.general));
    const deduction = midtermMissRatingDeduction(endSnapshot.midtermMissed);
    const hidden = endSnapshot.hiddenEventSeenIds?.length ?? 0;
    const secret = endSnapshot.secretEventSeenIds?.length ?? 0;
    return {
        run: index, policy, seed, studentId: student.id, start, grad, final,
        total: sumStats(final), ratingScore: academyRatingScore(grad, deduction), grade, gradeAfterAlloc: academyGradeOf(final, deduction),
        midtermMet, mood: clampMood(endSnapshot.mood), moodAvg: moodCount ? Math.round((moodSum / moodCount) * 10) / 10 : 0,
        events: n.seasonEvents + n.schoolEvents + n.gambleEvents + n.clubEvents + n.summerEvents + hidden + secret,
        ...n, hiddenEvents: hidden, secretEvents: secret, camp, festivalRank,
        // 勁敵勝場以快照紀錄為準（同回合多步不重複計）
        rivalWins: endSnapshot.rivalWinTurns?.length ?? 0,
        allocPoints: allocState.totalPoints, allocUsed: allocated.spent,
    };
}

function distribution(values: number[]): { mean: number; p10: number; p25: number; p50: number; p75: number; p90: number; min: number; max: number } {
    const v = [...values].sort((a, b) => a - b);
    const q = (p: number): number => v[Math.min(v.length - 1, Math.floor(p * v.length))];
    return { mean: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100, p10: q(0.1), p25: q(0.25), p50: q(0.5), p75: q(0.75), p90: q(0.9), min: v[0], max: v[v.length - 1] };
}

export function summarize(rows: readonly SimRow[]): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const policy of Array.from(new Set(rows.map((r) => r.policy)))) {
        const rs = rows.filter((r) => r.policy === policy);
        const grades: Record<string, number> = { S: 0, A: 0, B: 0, C: 0 };
        for (const r of rs) grades[r.grade]++;
        const metrics: Record<string, unknown> = {};
        for (const k of ACADEMY_STAT_KEYS) metrics[k] = distribution(rs.map((r) => r.final[k]));
        for (const k of ['total', 'ratingScore', 'mood', 'moodAvg', 'events', 'failures', 'trains', 'rainbows', 'allocPoints', 'rests', 'moodJumps', 'injuries', 'injuredRests', 'outings'] as const) metrics[k] = distribution(rs.map((r) => r[k]));
        const trainSum = rs.reduce((a, r) => a + r.trains, 0);
        const failSum = rs.reduce((a, r) => a + r.failures, 0);
        const gradeScore: Record<string, number> = { S: 4, A: 3, B: 2, C: 1 };
        out[policy] = {
            runs: rs.length, grades, midtermMetRate: rs.filter((r) => r.midtermMet).length / rs.length,
            /** 至少受傷一次的局比例 */
            injuredRunRate: rs.filter((r) => r.injuries > 0).length / rs.length,
            /** 訓練失敗次數 ÷ 訓練次數（全部局合計） */
            failRate: trainSum ? failSum / trainSum : 0,
            /** 期末評級平均（S4 A3 B2 C1）與 A 以上（S＋A）比例 */
            gradeAvg: Math.round((rs.reduce((a, r) => a + gradeScore[r.grade], 0) / rs.length) * 100) / 100,
            aPlusRate: (grades.S + grades.A) / rs.length,
            metrics,
        };
    }
    return out;
}

export function toCsv(rows: readonly SimRow[]): string {
    const flat = rows.map((r) => {
        const o: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(r)) {
            if (key === 'start' || key === 'grad' || key === 'final') {
                for (const k of ACADEMY_STAT_KEYS) o[key === 'final' ? k : `${key}_${k}`] = (value as Stats)[k];
            } else o[key] = value;
        }
        return o;
    });
    const head = Object.keys(flat[0]);
    return [head.join(','), ...flat.map((o) => head.map((k) => String(o[k])).join(','))].join('\n') + '\n';
}

export function parseArgs(argv: readonly string[]): { opt: SimOptions; out: string | null } {
    const raw: Record<string, string> = {};
    for (let i = 0; i < argv.length; i++) {
        const m = /^--([^=]+)(?:=(.*))?$/.exec(argv[i]);
        if (!m) throw new Error(`參數格式不對：${argv[i]}`);
        raw[m[1]] = m[2] ?? (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : 'on');
    }
    const opt: SimOptions = { ...DEFAULT_OPTIONS };
    let out: string | null = null;
    const num = (k: string, v: string): number => { const x = Number(v); if (!Number.isFinite(x)) throw new Error(`--${k} 要是數字`); return x; };
    const pick = <T extends string>(k: string, v: string, allowed: readonly T[]): T => {
        if ((allowed as readonly string[]).indexOf(v) < 0) throw new Error(`--${k} 只能是 ${allowed.join('|')}`);
        return v as T;
    };
    const onOff = (k: string, v: string): boolean => pick(k, v, ['on', 'off']) === 'on';
    for (const [k, v] of Object.entries(raw)) {
        if (k === 'runs') opt.runs = num(k, v);
        else if (k === 'seed') opt.seed = v;
        else if (k === 'student') opt.student = v;
        else if (k === 'policy') opt.policies = v.split(',').map((p) => pick(k, p, POLICIES));
        else if (k === 'mentor' || k === 'mentors') opt.mentors = v;
        else if (k === 'rarity') opt.rarity = v;
        else if (k === 'bond') opt.bond = num(k, v);
        else if (k === 'age') opt.age = num(k, v);
        else if (k === 'origin') opt.origin = v === 'none' ? null : pick(k, v, ['biological', 'orphan', 'reborn']);
        else if (k === 'rest-energy') opt.restEnergy = num(k, v);
        else if (k === 'rest-mood') opt.restMood = num(k, v);
        else if (k === 'recuperate') opt.recuperate = num(k, v);
        else if (k === 'event') opt.event = pick(k, v, ['random', 'first', 'last']);
        else if (k === 'outing') opt.outing = pick(k, v, ['season', 'off']);
        else if (k === 'camp') opt.camp = pick(k, v, ['auto', 'off', ...ACADEMY_SUMMER_CAMP_POLICIES]);
        else if (k === 'festival') opt.festival = onOff(k, v);
        else if (k === 'canteen') opt.canteen = onOff(k, v);
        else if (k === 'lineage') opt.lineage = onOff(k, v);
        else if (k === 'alloc') opt.alloc = pick(k, v, ['lowest', 'highest', 'even', 'none']);
        else if (k === 'enable') opt.enable = v.split(',');
        else if (k === 'mood-points') opt.moodPoints = onOff(k, v);
        else if (k === 'midterm-goal') opt.midtermGoal = num(k, v);
        else if (k === 'injury-energy') opt.injuryEnergy = onOff(k, v);
        else if (k === 'score-histogram') opt.scoreHistogram = v;
        else if (k === 'out') out = v;
        else throw new Error(`不認得的參數 --${k}`);
    }
    if (!Number.isInteger(opt.runs) || opt.runs < 1) throw new Error('--runs 要是正整數');
    if (out !== null && !/\.(csv|json)$/i.test(out)) throw new Error('--out 要以 .csv 或 .json 結尾');
    return { opt, out };
}

function main(): void {
    const { opt, out } = parseArgs(process.argv.slice(2));
    enableFlags(opt.enable);
    ACADEMY_MOOD_POINTS.enabled = opt.moodPoints;
    // 門檻敏感度：只改記憶體內的判定值，不寫 json
    if (opt.midtermGoal !== null) ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast = opt.midtermGoal;
    // 受傷依精力：只改記憶體內旗標，預設關
    ACADEMY_INJURY_ENERGY.enabled = opt.injuryEnergy;
    console.error(`期中門檻（五項總和）：${ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast}`);
    const t0 = Date.now();
    const rows: SimRow[] = [];
    // 各期中回合（1～期中回合）落後比例：五項總和 < 進度線；進度線＝起點總和＋（門檻－起點）×回合÷期中回合（線性）。
    // 起點＝每局第一次決策回報的五項總和（第 1 回合，訓練前）；每局每回合只計第一次。
    const midTurn = ACADEMY_GROWTH_RULES.midtermGoal.turn;
    const goalTotal = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
    const pace: Record<string, { turn: number; below: number; n: number; belowRate: number }[]> = {};
    for (const policy of opt.policies) {
        const acc = Array.from({ length: midTurn }, (_, i) => ({ turn: i + 1, below: 0, n: 0, belowRate: 0 }));
        for (let i = 0; i < opt.runs; i++) {
            const seen = new Set<number>();
            let startTotal = NaN;
            rows.push(runOne(opt, i, policy, (turn, total) => {
                if (Number.isNaN(startTotal)) startTotal = total;
                if (turn < 1 || turn > midTurn || seen.has(turn)) return;
                seen.add(turn);
                acc[turn - 1].n++;
                if (total < startTotal + (goalTotal - startTotal) * turn / midTurn) acc[turn - 1].below++;
            }));
        }
        pace[policy] = acc.map((a) => ({ ...a, belowRate: a.n ? Math.round((a.below / a.n) * 1000) / 1000 : 0 }));
    }
    const seconds = (Date.now() - t0) / 1000;
    const summary = summarize(rows);
    for (const policy of opt.policies) (summary[policy] as Record<string, unknown>).paceBehind = pace[policy];
    if (out) {
        fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
        if (/\.csv$/i.test(out)) {
            fs.writeFileSync(out, toCsv(rows), 'utf8');
            fs.writeFileSync(out.replace(/\.csv$/i, '.summary.json'), JSON.stringify({ options: opt, summary }, null, 2) + '\n', 'utf8');
        } else fs.writeFileSync(out, JSON.stringify({ options: opt, summary, rows }) + '\n', 'utf8');
    }
    if (opt.scoreHistogram) {
        // 每策略一個小 JSON：期末 ratingScore（取整數分）→ 次數。不寫逐局。
        const dir = path.resolve(opt.scoreHistogram);
        fs.mkdirSync(dir, { recursive: true });
        const goal = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
        for (const policy of opt.policies) {
            const counts: Record<string, number> = {};
            let n = 0;
            for (const r of rows) {
                if (r.policy !== policy) continue;
                const key = String(Math.round(r.ratingScore));
                counts[key] = (counts[key] ?? 0) + 1;
                n++;
            }
            const body = { policy, runs: n, midtermGoal: goal, moodPoints: opt.moodPoints, injuryEnergy: opt.injuryEnergy, seed: opt.seed, counts };
            fs.writeFileSync(path.join(dir, `hist-${policy}-${goal}.json`), JSON.stringify(body) + '\n', 'utf8');
        }
    }
    console.log(JSON.stringify(summary));
    console.error(`局數 ${rows.length}，${seconds.toFixed(1)} 秒（每千局 ${((seconds / rows.length) * 1000).toFixed(1)} 秒）`);
}

if (require.main === module) main();
