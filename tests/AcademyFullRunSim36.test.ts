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
import { ACADEMY_GROWTH_RULES, clampMood, midtermGoalMet } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { academyGradeOf, academyRatingScore, midtermMissRatingDeduction } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { ACADEMY_TUNING, createAcademySnapshot, isAcademyMidtermMissed, previewAcademyTrain, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import aptitudeJson from '../assets/resources/data/academy-aptitude.json';
import { applyOriginTalent } from '../assets/scripts/core/systems/nurture/AcademyOriginTalent';
import { CHALLENGE_AFFIX_CONFIG, challengeTotals } from '../assets/scripts/core/systems/nurture/AcademyChallengeAffix';
import { resolveRivalExam } from '../assets/scripts/core/systems/nurture/AcademyRival';
import { BOND_HARD_MAX } from '../assets/scripts/core/systems/nurture/AcademyMentorGratitude';
import {
    ACADEMY_HOUSE_LEARNING_CONFIG, accumulateHouseLearning, accumulateMentorBonds, createHouseLearningState, houseLearningLevel, isHouseLearningUnlocked,
} from '../assets/scripts/core/systems/nurture/AcademyHouseLearning';
import { listGambleEvents, resolveGamble, resolveSafeOption } from '../assets/scripts/core/systems/nurture/AcademyGambleOption';
import { applyTermPct, pickTermTheme } from '../assets/scripts/core/systems/nurture/AcademyTermTheme';
import { canteenEaten, eatCanteenDish } from '../assets/scripts/core/systems/nurture/AcademyCanteenWire';
import { stationAcademyCourses, type AcademyCourseStation } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors, yingchuanStateOf } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import {
    ACADEMY_STAT_CAP,
    ACADEMY_STAT_KEYS,
    ACADEMY_TOTAL_TURNS,
    AcademyControlMode,
    AcademyId,
    type AcademyActionPayload,
    type AcademyStateSnapshot,
    type AcademyStatKey,
    type IAcademyGimmickHandler,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';

export const SIM36_SEEDS: readonly string[] = ['sim36-01', 'sim36-02', 'sim36-03', 'sim36-04', 'sim36-05', 'sim36-06', 'sim36-07', 'sim36-08'];
export const SIM36_BOND_ARMS: readonly number[] = [0, 40];
/**
 * casual＝一般玩家（tune1，12/12）：隨機選課、不看彩圈與教官羈絆；精力不夠才休息，偶爾想休息就休息；賭一把靠運氣各半。
 * 刻意不放進 SIM36_STRATEGIES（既有四策略的測試、報告與基準數字不受影響），只供 runAblationGroup 的 only 參數與單獨測試使用。
 */
export type Sim36Strategy = 'rainbow' | 'specialty' | 'rest-often' | 'random' | 'casual';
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
export function sim36CalibrationStarts(): Record<AcademyStatKey, number>[] {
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
    /** 整局機制模式（full）下吃了幾次食堂推薦菜 */
    canteenMeals: number;
    /** 期中是否未達標（引擎旗標 midtermMissed）；結業評級依此扣分 */
    midtermMissed: boolean;
    /** 校訓 id（full 且未關 motto 時才有）與校訓額外加的五維點數、休息額外回復精力 */
    mottoId: string | null;
    mottoStatGain: number;
    mottoRestEnergy: number;
    /** 賭一把：事件次數、賭中大成功次數、賭輸次數、走安全選項次數 */
    gambles: number;
    gambleBig: number;
    gambleFail: number;
    gambleSafe: number;
    /** 勁敵：期中、期末各比一次的勝負平次數（勁敵沒有任何數值效果，只記錄；見 AcademyRival.ts） */
    rivalWins: number;
    rivalLosses: number;
    rivalDraws: number;
    /** 家學：本局是第幾屆再入學、家學層級、額外加到教官開局好感的點數 */
    cohort: number;
    houseLevel: number;
    houseBondCarry: number;
}

/** 勁敵所在學府 id（與 AcademyRival 資料、勁敵接線測試一致） */
const SIM36_RIVAL_SCHOOL = 'ACAD_YINGCHUAN';
/** 再入學前幾屆都以 A 評級結業、各教官結業羈絆 60（sim 假設） */
const SIM36_PRIOR_GRADE = 'A';
const SIM36_PRIOR_MENTOR_BOND = 60;

/** 校訓的「文類／武類」訓練分類（sim 假設：智政魅為文，武力統率為武） */
const SIM36_WEN_STATS: readonly AcademyStatKey[] = ['int', 'pol', 'cha'];
/** 賭一把事件間隔：第 3、9、15、21、27、33 回合各一則（sim 假設，引擎本體尚未排程） */
const SIM36_GAMBLE_EVERY = 6;
const SIM36_GAMBLE_PHASE = 3;

function addStatPoints(s: AcademyStateSnapshot, key: AcademyStatKey, delta: number): AcademyStateSnapshot {
    if (delta === 0) return s;
    const stats = { ...s.stats };
    stats[key] = Math.max(0, Math.min(ACADEMY_STAT_CAP, stats[key] + delta));
    return { ...s, stats };
}

function seedHexOf(text: string): string {
    let h = 2166136261;
    let out = '';
    for (let i = 0; out.length < 64; i++) {
        h ^= text.charCodeAt(i % text.length) + i;
        h = Math.imul(h, 16777619) >>> 0;
        out += (h & 0xffff).toString(16).padStart(4, '0');
    }
    return out.slice(0, 64);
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

function enrollSim36(seed: string, bond: number, startStats: Record<AcademyStatKey, number>, extraBond = 0, opt: { origin?: string | null } = {}): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan-sim36', childId: 'child-sim36', academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { ...startStats }, controlMode: AcademyControlMode.MANUAL,
        ...(opt.origin !== undefined ? { childOrigin: opt.origin } : {}),
    }, YINGCHUAN_GIMMICK);
    const defs = SIM36_MENTOR_IDS.map((id) => ({ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id)!, initialBond: Math.min(BOND_HARD_MAX, bond + extraBond) }));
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
    if (strategy === 'casual') {
        if (s.energy < ACADEMY_GROWTH_RULES.energy.trainCost.max || rand() < 0.12) return rest;
        const target = ACADEMY_STAT_KEYS[Math.floor(rand() * ACADEMY_STAT_KEYS.length)];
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

/**
 * 消融開關（PM 12/12 裁決 (a)）：產品程式一律不動，開關只在模擬器這一側實作。
 *
 * sim 路徑覆蓋狀況（已查 origin/master 原始碼）：
 * - epiphany（頓悟，七日清談頓悟）：已覆蓋。經 YingchuanAcademy.ts 的 onInteract → resolveDebate → triggerEpiphanies 進入，
 *   sim 的 GIMMICK_INTERACT 自動互動會走到這條路徑。關閉方式：包一層 gimmick，onInteract 後回滾該回合新增的頓悟（好感滿、epiphanyDone、靈感庫、YC_EPIPHANY 紀錄）。
 * - gamble（賭一把）、motto（校訓）、canteen（食堂）、rival（勁敵）、houseLearning（家學層級）：sim 路徑未覆蓋。
 *   食堂在 AcademyCanteenWire.ts，不經 AcademyTrainingEngine；其餘定義在各自模組、未由 YINGCHUAN_GIMMICK 或引擎主流程呼叫到，
 *   要接進 sim 需改產品程式的注入點，本 PR 不做。傳入這些名稱會拋錯，避免空跑出「沒有差異」的假結果。
 */
export const SIM36_MECHANICS: readonly string[] = ['epiphany', 'gamble', 'motto', 'canteen', 'rival', 'houseLearning', 'midtermPenalty'];
const SIM36_SIM_COVERED: readonly string[] = ['epiphany', 'canteen', 'midtermPenalty', 'motto', 'gamble', 'rival', 'houseLearning'];
/** 消融組預設局數：與整套 sim36 相同（8 種子 × 4 策略 × 2 好感 = 64），腳本可指定其他局數 */
export const SIM36_DEFAULT_GAMES = 64;

export interface Sim36Options {
    /** 要關閉的機制名稱，預設空陣列（全開，與未加開關前行為完全相同） */
    readonly disable?: readonly string[];
    /**
     * 整局機制模式（simwire，12/12）：預設 false，行為與加開關前完全相同（既有測試、報告都走這條）。
     * 設 true 時，食堂等「引擎本體沒呼叫、sim 另行接上」的機制才會生效，並可用 disable 逐項關閉。
     */
    readonly full?: boolean;
    /** 第幾屆再入學（0＝新生，預設 0）；家學層級由前 cohort 屆結業累積，解鎖 mentor.carry 後把上屆教官羈絆乘衰減值加進開局好感 */
    readonly cohort?: number;
    /** 出身（biological／orphan／reborn）：套用 AcademyOriginTalent 的開局五維加減並寫進快照 childOrigin；預設不設＝與舊行為相同。出身的 perks（因子過關率、傳承爆發）本 sim 不含。 */
    readonly origin?: string | null;
    /**
     * 挑戰詞綴：給 id 陣列＝把 flag 在 sim 內開啟（不改產品 json）並套用這些詞綴；空陣列或不給＝關。
     * sim 側只近似套用：課程成長%（strategy＝智政魅、martial＝武統）、疲勞%（訓練精力多扣）、休息回復%、輔助停用（教官好感歸零）；
     * 受傷率與賭一把成功率未接（引擎沒有對應注入點）。
     */
    readonly challenge?: readonly string[];
    /**
     * 適性 flag（academy-aptitude.json 的 enabled）：true／false＝這一局暫時強制開／關（跑完還原，不改檔案）；
     * 不給＝照產品目前的旗標（master 預設關）。
     */
    readonly aptitude?: boolean;
}

function mechOn(opts: Sim36Options, name: string): boolean {
    return opts.full === true && (opts.disable ?? []).indexOf(name) < 0;
}

export function gimmickWithDisable(disable: readonly string[] = []): IAcademyGimmickHandler {
    for (const m of disable) {
        if (SIM36_MECHANICS.indexOf(m) < 0) throw new Error(`未知機制：${m}`);
        if (SIM36_SIM_COVERED.indexOf(m) < 0) throw new Error(`sim 路徑未覆蓋，無法關閉：${m}`);
    }
    if (disable.indexOf('epiphany') < 0) return YINGCHUAN_GIMMICK;
    const base = YINGCHUAN_GIMMICK;
    return {
        ...base,
        onInteract(state, optionId, rng) {
            const g = yingchuanStateOf(state);
            const before = g.mentors.map((m) => m.epiphanyDone);
            const hadInspiration = new Set(g.inspirations);
            const chronicleLen = state.chronicles.length;
            base.onInteract?.(state, optionId, rng);
            // 回滾：本次互動新觸發的頓悟
            g.mentors.forEach((m, i) => {
                if (before[i] || !m.epiphanyDone) return;
                m.epiphanyDone = false;
                if (!hadInspiration.has(m.signatureTactic)) {
                    const at = g.inspirations.indexOf(m.signatureTactic);
                    if (at >= 0) g.inspirations.splice(at, 1);
                }
            });
            const added = state.chronicles.splice(chronicleLen);
            for (const c of added) if (c.kind !== 'YC_EPIPHANY') state.chronicles.push(c);
        },
    };
}

/** 跑完一局；任何引擎例外直接拋出（視為崩潰） */
export function runSim36(seed: string, bond: number, strategy: Sim36Strategy, startStats: Record<AcademyStatKey, number> = sim36StartFor(seed), opts: Sim36Options = {}): Sim36RunResult {
    if (opts.aptitude === undefined) return runSim36Body(seed, bond, strategy, startStats, opts);
    const flags = aptitudeJson as unknown as { enabled?: boolean };
    const prev = flags.enabled;
    flags.enabled = opts.aptitude;
    try { return runSim36Body(seed, bond, strategy, startStats, opts); } finally { flags.enabled = prev; }
}

function runSim36Body(seed: string, bond: number, strategy: Sim36Strategy, startStats: Record<AcademyStatKey, number>, opts: Sim36Options): Sim36RunResult {
    const gimmick = gimmickWithDisable(opts.disable ?? []);
    const rand = mulberryFor(`${seed}|${bond}|${strategy}`);
    // 家學：前 cohort 屆結業累積點數與師恩；解鎖 mentor.carry 才有跨屆羈絆
    const cohort = Math.max(0, Math.floor(opts.cohort ?? 0));
    let houseLevel = 0;
    let carry = 0;
    if (mechOn(opts, 'houseLearning') && cohort > 0) {
        let hs = createHouseLearningState();
        let bonds: Record<string, number> = {};
        for (let c = 0; c < cohort; c++) {
            hs = accumulateHouseLearning(hs, SIM36_PRIOR_GRADE);
            bonds = accumulateMentorBonds(bonds, { m: SIM36_PRIOR_MENTOR_BOND });
        }
        houseLevel = houseLearningLevel(hs);
        if (isHouseLearningUnlocked(hs, 'mentor.carry')) carry = Math.floor((bonds.m * ACADEMY_HOUSE_LEARNING_CONFIG.mentorDecayPct) / 100);
    }
    const affixCfg = { ...CHALLENGE_AFFIX_CONFIG, enabled: true };
    const cx = (opts.challenge ?? []).length > 0 ? challengeTotals(opts.challenge as readonly string[], affixCfg) : null;
    const originStats = opts.origin ? applyOriginTalent(startStats, opts.origin).stats : startStats;
    let s = enrollSim36(seed, bond, originStats, cx && cx.supportDisabled ? 0 : carry, { origin: opts.origin });
    const initialStats = statsCopy(s.stats);
    const r: Sim36RunResult = {
        seed, bond, strategy, graduated: false, steps: 0, initialStats, finalStats: initialStats,
        trains: 0, rests: 0, rainbowTrains: 0, firstRainbowTurn: null, failures: 0, resonances: 0, setbacks: 0,
        midtermMet: null, midtermTotal: null, previewChecked: 0, previewMismatch: 0, rainbowMismatch: 0,
        rainbowAvailableTurns: 0, finalSnapshotJson: '', firstMismatch: null, extraStatDeltas: 0, firstExtraDelta: null,
        trainByStat: { str: 0, lea: 0, int: 0, pol: 0, cha: 0 }, ringByStat: { str: 0, lea: 0, int: 0, pol: 0, cha: 0 }, endMood: undefined, endMentors: [], canteenMeals: 0, midtermMissed: false,
        rivalWins: 0, rivalLosses: 0, rivalDraws: 0, cohort, houseLevel, houseBondCarry: carry,
        mottoId: null, mottoStatGain: 0, mottoRestEnergy: 0, gambles: 0, gambleBig: 0, gambleFail: 0, gambleSafe: 0,
    };
    const tallyRival = (round: number, exam: 'midterm' | 'final', total: number): void => {
        const res = resolveRivalExam(SIM36_RIVAL_SCHOOL, round, exam, total, () => 0.5);
        if (!res) return;
        if (res.outcome === 'win') r.rivalWins++; else if (res.outcome === 'lose') r.rivalLosses++; else r.rivalDraws++;
    };
    const motto = mechOn(opts, 'motto') ? pickTermTheme(seed, 'ACAD_YINGCHUAN', 0) : null;
    r.mottoId = motto ? motto.id : null;
    // 校訓與賭一把：訓練／休息結算後由 sim 另行疊加（引擎本體沒呼叫這兩個模組）
    const afterAction = (pre: AcademyStateSnapshot, post: AcademyStateSnapshot, target: AcademyStatKey | null, gain: number): AcademyStateSnapshot => {
        let n = post;
        const eMax = n.energyMax ?? 100;
        if (cx) {
            if (target !== null && gain > 0) {
                const cat = target === 'int' || target === 'pol' ? cx.courseGainPct.strategy : target === 'cha' ? cx.courseGainPct.life : cx.courseGainPct.martial;
                const extra = Math.trunc((gain * cat) / 100);
                n = addStatPoints(n, target, extra);
            }
            if (target !== null && cx.fatigueGainPct !== 0) {
                const spent = Math.max(0, pre.energy - post.energy);
                n = { ...n, energy: Math.max(0, Math.min(eMax, n.energy - Math.round((spent * cx.fatigueGainPct) / 100))) };
            }
            if (target === null && cx.restRecoveryPct !== 0) {
                const rec = Math.max(0, post.energy - pre.energy);
                n = { ...n, energy: Math.max(0, Math.min(eMax, n.energy + Math.round((rec * cx.restRecoveryPct) / 100))) };
            }
        }
        if (motto) {
            if (target !== null && gain > 0) {
                const pct = SIM36_WEN_STATS.indexOf(target) >= 0 ? motto.modifiers.wenTrainPct : motto.modifiers.wuTrainPct;
                const extra = applyTermPct(gain, pct) - gain;
                n = addStatPoints(n, target, extra);
                r.mottoStatGain += n.stats[target] - post.stats[target];
            } else if (target === null) {
                const extra = Math.round(Math.max(0, n.energy - pre.energy) * motto.modifiers.restRecoverPct / 100);
                const e = Math.max(0, Math.min(eMax, n.energy + extra));
                r.mottoRestEnergy += e - n.energy;
                n = { ...n, energy: e };
            }
        }
        if (mechOn(opts, 'gamble') && pre.currentTurn % SIM36_GAMBLE_EVERY === SIM36_GAMBLE_PHASE) {
            const events = listGambleEvents();
            const ev = events[(pre.currentTurn + seed.length * 7 + bond) % events.length];
            // 策略：大成功機率不低於 40% 才賭，否則走安全選項（不吃亂數，可重現）
            // 一般玩家（casual）：憑運氣各半，用獨立亂數，不影響選課亂數流
            const takeGamble = strategy === 'casual'
                ? mulberryFor(`${seed}|${bond}|${strategy}|gamble|${pre.currentTurn}`)() < 0.5
                : ev.gamble.bigSuccessPercent >= 40;
            let fxs;
            if (takeGamble) {
                const res = resolveGamble(ev, seedHexOf(`${seed}|${bond}|${strategy}|${pre.currentTurn}|${ev.id}`));
                fxs = res.effects;
                if (res.outcome === 'bigSuccess') r.gambleBig++; else r.gambleFail++;
            } else {
                fxs = resolveSafeOption(ev).effects;
                r.gambleSafe++;
            }
            r.gambles++;
            const lowest = target ?? ACADEMY_STAT_KEYS.reduce((a, k) => (n.stats[k] < n.stats[a] ? k : a), ACADEMY_STAT_KEYS[0]);
            n = addStatPoints(n, lowest, fxs.growth);
            // 受傷在 sim 以「額外扣 10 精力」近似
            const energy = Math.max(0, Math.min(eMax, n.energy + fxs.energy - (fxs.injured ? 10 : 0)));
            n = { ...n, energy, mood: clampMood(clampMood(n.mood) + fxs.mood) };
        }
        return n;
    };
    let midtermSeen = false;
    for (; r.steps < SIM36_MAX_STEPS && !s.graduated; r.steps++) {
        if (s.pendingInterrupt) {
            if (s.pendingInterrupt === 'MIDTERM' && !midtermSeen) {
                midtermSeen = true;
                r.midtermMet = midtermGoalMet(s.stats);
                r.midtermTotal = ACADEMY_STAT_KEYS.reduce((sum, k) => sum + s.stats[k], 0);
                if (mechOn(opts, 'rival')) tallyRival(s.currentTurn, 'midterm', r.midtermTotal);
            }
            const option = s.interruptOptions[0];
            s = resolveAcademyAction(s, option === undefined
                ? { actionType: 'RESOLVE_INTERRUPT' }
                : { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option }, gimmick);
            continue;
        }
        if (gimmick.blockingInteraction?.(s) && gimmick.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: gimmick.autoInteraction(s) }, gimmick);
            continue;
        }
        // 食堂：每回合第一次輪到玩家行動時吃推薦菜（精力或心情加成），同回合只吃一次
        if (mechOn(opts, 'canteen') && !canteenEaten(s)) {
            const meal = eatCanteenDish(s);
            if (meal) { s = meal.snapshot; r.canteenMeals++; }
        }
        const { action, target } = chooseAction(s, strategy, rand);
        if (action.actionType === 'REST' || target === null) {
            r.rests++;
            const preRest = s;
            s = afterAction(preRest, resolveAcademyAction(s, action, gimmick), null, 0);
            continue;
        }
        const pre = s;
        const station = stationAcademyCourses(pre)[target];
        const preview = previewAcademyTrain(pre, target, station.bonusPct);
        if (station.rainbowCount > 0) r.rainbowAvailableTurns++;
        s = resolveAcademyAction(pre, action, gimmick);
        r.trains++;
        r.trainByStat[target]++;
        const fx = s.lastTrainFx;
        if (!fx) { r.rainbowMismatch++; s = afterAction(pre, s, target, 0); continue; }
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
        s = afterAction(pre, s, target, fx.failed ? 0 : fx.gain);
    }
    r.graduated = s.graduated;
    if (mechOn(opts, 'rival')) tallyRival(ACADEMY_TOTAL_TURNS, 'final', ACADEMY_STAT_KEYS.reduce((sum, k) => sum + s.stats[k], 0));
    r.steps = Math.min(r.steps, SIM36_MAX_STEPS);
    r.finalStats = statsCopy(s.stats);
    r.endMood = s.mood;
    r.midtermMissed = isAcademyMidtermMissed(s);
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

/** 消融組統計：每組 N 局，全機制模式（full），評級以 academyGradeOf(終局五維, 期中未達扣分) 計 */
export interface AblationGroupResult {
    readonly label: string;
    readonly disable: readonly string[];
    readonly games: number;
    readonly S: number;
    readonly A: number;
    readonly B: number;
    readonly C: number;
    readonly graduated: number;
    readonly avgScore: number;
    /** 每局評級分數（由高到低排序），供換算各級門檻用 */
    readonly scores: readonly number[];
}

/**
 * 跑一組消融：局數 games，好感與策略輪流排列（2 好感 × 4 策略 = 8 格），開局五維取 256 組校準子嗣依序取用。
 * 全部同一 seed 規則，基準組與關閉組只差 disable，可直接比較。
 */
export function runAblationGroup(label: string, games = SIM36_DEFAULT_GAMES, disable: readonly string[] = [], only?: Sim36Strategy, extra: Pick<Sim36Options, 'origin' | 'challenge' | 'aptitude'> = {}): AblationGroupResult {
    const starts = sim36CalibrationStarts();
    let S = 0, A = 0, B = 0, C = 0, graduated = 0, scoreSum = 0;
    const scores: number[] = [];
    for (let i = 0; i < games; i++) {
        const bond = SIM36_BOND_ARMS[i % SIM36_BOND_ARMS.length];
        const strategy = only ?? SIM36_STRATEGIES[Math.floor(i / SIM36_BOND_ARMS.length) % SIM36_STRATEGIES.length];
        const r = runSim36(`sim36-ab-${i}`, bond, strategy, starts[i % starts.length], { disable, full: true, cohort: i % 6, ...extra });
        if (r.graduated) graduated++;
        // 期中未達扣分：關閉 midtermPenalty 時視為不扣
        const deduction = disable.indexOf('midtermPenalty') >= 0 ? 0 : midtermMissRatingDeduction(r.midtermMissed);
        const grade = academyGradeOf(r.finalStats, deduction);
        if (grade === 'S') S++;
        else if (grade === 'A') A++;
        else if (grade === 'B') B++;
        else C++;
        scoreSum += academyRatingScore(r.finalStats, deduction);
        scores.push(academyRatingScore(r.finalStats, deduction));
    }
    return { label, disable: [...disable], games, S, A, B, C, graduated, avgScore: games === 0 ? 0 : scoreSum / games, scores: scores.sort((a, b) => b - a) };
}

/** 消融統計表（Markdown）：S／A／B／C 比例與平均分數 */
export function buildAblationReport(groups: readonly AblationGroupResult[]): string {
    const lines: string[] = [];
    lines.push('# 學府消融實驗（sim36 潁川整局）');
    lines.push('');
    lines.push('| 組別 | 關閉機制 | 局數 | 結業 | S 比例 | A 比例 | B 比例 | C 比例 | 平均分數 |');
    lines.push('|---|---|---|---|---|---|---|---|---|');
    for (const g of groups) {
        const pct = (n: number): string => (g.games === 0 ? '0.0%' : `${((n / g.games) * 100).toFixed(1)}%`);
        lines.push(`| ${g.label} | ${g.disable.length ? g.disable.join(',') : '無（全開）'} | ${g.games} | ${g.graduated} | ${pct(g.S)} | ${pct(g.A)} | ${pct(g.B)} | ${pct(g.C)} | ${g.avgScore.toFixed(1)} |`);
    }
    return lines.join('\n') + '\n';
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

    suite.test('消融開關：基準組（全開）確實有頓悟，證明 sim 路徑有覆蓋', () => {
        const hit = allRuns().some((r) => r.finalSnapshotJson.indexOf('"kind":"YC_EPIPHANY"') >= 0);
        assert.isTrue(hit, '整套 sim36 基準組一次頓悟都沒有，開關無法驗證');
    });

    suite.test('消融開關：關閉頓悟後整局沒有頓悟紀錄、教官未標記、靈感庫無頓悟戰法', () => {
        const starts = sim36CalibrationStarts();
        for (let i = 0; i < 24; i++) {
            const bond = SIM36_BOND_ARMS[i % 2];
            const strategy = SIM36_STRATEGIES[Math.floor(i / 2) % 4];
            const r = runSim36(`sim36-ab-off-${i}`, bond, strategy, starts[i], { disable: ['epiphany'] });
            assert.isTrue(r.graduated, `關閉頓悟後未結業 ${i}`);
            assert.isTrue(r.finalSnapshotJson.indexOf('YC_EPIPHANY') < 0, `關閉頓悟後仍有頓悟紀錄 ${i}`);
            const g = yingchuanStateOf(JSON.parse(r.finalSnapshotJson) as AcademyStateSnapshot);
            assert.isTrue(g.mentors.every((m) => !m.epiphanyDone), `關閉頓悟後教官仍被標記 ${i}`);
        }
    });

    suite.test('消融開關：未知的機制名稱直接拋錯（不得空跑）', () => {
        assert.throws(() => runSim36('sim36-01', 0, 'random', undefined, { disable: ['nope'] }), '未知機制');
    });

    suite.test('整局機制模式：預設（不開 full）與加開關前完全相同，沒有食堂', () => {
        const a = runSim36(SIM36_SEEDS[0], 0, 'specialty');
        const b = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: false });
        assert.equals(a.finalSnapshotJson, b.finalSnapshotJson, 'full=false 應等同預設');
        assert.equals(0, a.canteenMeals, '預設不吃食堂');
    });

    suite.test('食堂：full 時每回合最多吃一次且確實吃了；關閉 canteen 後一次都沒吃', () => {
        const on = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true });
        const off = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true, disable: ['canteen'] });
        assert.isTrue(on.graduated && off.graduated, '兩組都要結業');
        assert.isTrue(on.canteenMeals > 0 && on.canteenMeals <= ACADEMY_TOTAL_TURNS, `食堂次數 ${on.canteenMeals}`);
        assert.equals(0, off.canteenMeals, '關閉後不吃');
    });

    suite.test('期中未達扣分：關閉 midtermPenalty 時評級分不低於全開；全開時未達標的局確實被扣', () => {
        const starts = sim36CalibrationStarts();
        let missed = 0;
        for (let i = 0; i < 24; i++) {
            const r = runSim36(`sim36-ab-pen-${i}`, SIM36_BOND_ARMS[i % 2], SIM36_STRATEGIES[Math.floor(i / 2) % 4], starts[i], { full: true });
            if (r.midtermMissed) {
                missed++;
                assert.isTrue(academyRatingScore(r.finalStats, midtermMissRatingDeduction(true)) <= academyRatingScore(r.finalStats), '扣分後分數不應更高');
            }
        }
        const on = runAblationGroup('on', 24, []);
        const off = runAblationGroup('off', 24, ['midtermPenalty']);
        assert.isTrue(off.avgScore >= on.avgScore, '關閉扣分後平均分數不應更低');
        assert.isTrue(missed === 0 || off.avgScore > on.avgScore, `有 ${missed} 局未達標但關閉後分數沒變`);
    });

    suite.test('一般玩家 casual：亂數可重現、能結業；選課分散且不是只練同一維；單策略組局數相符', () => {
        const a = runSim36(SIM36_SEEDS[2], 0, 'casual', undefined, { full: true });
        const b = runSim36(SIM36_SEEDS[2], 0, 'casual', undefined, { full: true });
        assert.equals(a.finalSnapshotJson, b.finalSnapshotJson, 'casual 不可重現');
        assert.isTrue(a.graduated, 'casual 未結業');
        const spread = ACADEMY_STAT_KEYS.filter((k) => a.trainByStat[k] > 0).length;
        assert.isTrue(spread >= 4, `casual 選課只涵蓋 ${spread} 維`);
        const g = runAblationGroup('casual', 16, [], 'casual');
        assert.equals(16, g.games, '局數');
        assert.equals(16, g.S + g.A + g.B + g.C, '評級總數');
    });

    suite.test('校訓：full 時每局抽到校訓；關閉 motto 後沒有校訓、沒有額外加點', () => {
        const on = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true });
        const off = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true, disable: ['motto'] });
        assert.isTrue(on.mottoId !== null, '全開要有校訓');
        assert.isTrue(off.mottoId === null && off.mottoStatGain === 0 && off.mottoRestEnergy === 0, '關閉後不得有校訓痕跡');
    });

    suite.test('賭一把：full 時整局 6 次事件；關閉 gamble 後一次都沒有；各項計數相加相符', () => {
        const on = runSim36(SIM36_SEEDS[1], 40, 'random', undefined, { full: true });
        const off = runSim36(SIM36_SEEDS[1], 40, 'random', undefined, { full: true, disable: ['gamble'] });
        assert.equals(6, on.gambles, '事件次數');
        assert.equals(on.gambles, on.gambleBig + on.gambleFail + on.gambleSafe, '計數相符');
        assert.equals(0, off.gambles, '關閉後不賭');
        for (const k of ACADEMY_STAT_KEYS) assert.isTrue(on.finalStats[k] <= ACADEMY_STAT_CAP, `${k} 超上限`);
    });

    suite.test('勁敵：full 時每局比兩場（期中、期末）；關閉 rival 後沒有紀錄；勁敵不影響五維', () => {
        const on = runSim36(SIM36_SEEDS[2], 0, 'rainbow', undefined, { full: true });
        const off = runSim36(SIM36_SEEDS[2], 0, 'rainbow', undefined, { full: true, disable: ['rival'] });
        assert.equals(2, on.rivalWins + on.rivalLosses + on.rivalDraws, '兩場比分');
        assert.equals(0, off.rivalWins + off.rivalLosses + off.rivalDraws, '關閉後不比');
        assert.equals(on.finalSnapshotJson, off.finalSnapshotJson, '勁敵沒有數值效果，兩組最終快照應相同');
    });

    suite.test('家學：新生沒有跨屆羈絆；第 3 屆起解鎖師恩傳承、開局好感增加；關閉 houseLearning 後不加', () => {
        const fresh = runSim36(SIM36_SEEDS[3], 0, 'specialty', undefined, { full: true, cohort: 0 });
        const third = runSim36(SIM36_SEEDS[3], 0, 'specialty', undefined, { full: true, cohort: 3 });
        const off = runSim36(SIM36_SEEDS[3], 0, 'specialty', undefined, { full: true, cohort: 3, disable: ['houseLearning'] });
        assert.equals(0, fresh.houseBondCarry, '新生不加');
        assert.isTrue(third.houseBondCarry > 0 && third.houseLevel >= 2, `第 3 屆應解鎖師恩傳承（層級 ${third.houseLevel}，加 ${third.houseBondCarry}）`);
        assert.equals(0, off.houseBondCarry + off.houseLevel, '關閉後不加');
        assert.isTrue(third.graduated, '第 3 屆要能結業');
    });

    suite.test('出身／挑戰詞綴／適性參數：預設不變；出身改開局五維；詞綴 flag 在 sim 內可開；適性可關', () => {
        const base = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true });
        const same = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true, challenge: [] });
        assert.equals(base.finalSnapshotJson, same.finalSnapshotJson, '空詞綴＝預設');
        const orphan = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true, origin: 'orphan' });
        assert.equals(orphan.initialStats.pol, base.initialStats.pol + 2, 'orphan 政治 +2');
        assert.equals(orphan.initialStats.int, base.initialStats.int - 1, 'orphan 智力 -1');
        const slow = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true, challenge: ['cx_slow_starter'] });
        assert.isTrue(slow.graduated, '詞綴局可結業');
        const sum = (r: Sim36RunResult): number => ACADEMY_STAT_KEYS.reduce((t, k) => t + r.finalStats[k], 0);
        assert.isTrue(sum(slow) <= sum(base), '成長 -25% 不會比預設高');
        const flagOff = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true, aptitude: false });
        const flagOn = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true, aptitude: true });
        assert.isTrue(flagOff.graduated && flagOn.graduated, '開關適性都可結業');
        assert.isTrue(flagOff.finalSnapshotJson !== flagOn.finalSnapshotJson, '適性開關要真的改變結果');
        const after = runSim36(SIM36_SEEDS[0], 0, 'specialty', undefined, { full: true });
        assert.equals(after.finalSnapshotJson, base.finalSnapshotJson, '跑完旗標要還原');
        const grp = runAblationGroup('wire', 6, [], 'casual', { origin: 'reborn', challenge: ['cx_lone_wolf'], aptitude: true });
        assert.equals(grp.graduated, 6, '三項參數同開 6 局全結業');
    });
    return suite;
}
