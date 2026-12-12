// @spec-source → 學府再入學繼承設計 方案二「家學層級」（ngplus，12/12）；PROG-2-11835
/**
 * AcademyHouseLearning — 學府再入學「家學層級」累積版（純邏輯雛型，不依賴 cc，不接畫面）。
 *
 * 功能開關：academy-house-learning.json 的 enabled，12/12 使用者選定方案二後已正式開啟（預設 true）；
 * 設為 false 時所有「套用」函式原樣回傳（不加成）。各項能力由家學層級解鎖（isHouseLearningUnlocked）。
 *
 * 內容：
 * - 歷屆結業紀錄 graduateHistory：只留最近 maxHistory 屆，可序列化，舊存檔缺欄位回傳空陣列。
 * - 再入學因子繼承：包裝既有 inheritAcademyFactors，進池機率乘倍率、再加一次掉星、格數上限更小，
 *   種子帶屆次，同一來源不同屆結果不同；綠因子仍不傳。
 * - 師恩跨屆累積：上一屆羈絆乘衰減係數後向下取整，再加本屆，封頂 100，最後交給 computeMentorGratitude。
 * - 稱號集滿：同校累積稱號數換成「可選課程偏向」；4 評級集滿給顯示用榮譽稱號（無數值）。
 * - 綠池擴充：高評級讓下屆綠因子候選池多 N 個相鄰戰法（只增加變化，不增加強度）。
 * - 家學點數與層級：結業累積點數（逐屆遞減、封頂），5 級層級解鎖玩法與變化；存檔欄位缺值讀成零級。
 * - 輸入不被改動；不寫存檔、不寫紀事。
 *
 * Unity 對照：像一份只讀設定的「轉生繼承計算器」，把歷屆成績單折成下一屆的起跑資源。
 */
import {
    DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG,
    inheritAcademyFactors,
    type AcademyChildFactorRef,
    type AcademyFactorInheritanceConfig,
    type AcademyFactorInheritanceResult,
} from './AcademyFactorInheritance';
import type { AcademyFactorRecord } from './AcademyGraduationFactors';
import {
    ACADEMY_MENTOR_GRATITUDE_CONFIG,
    BOND_HARD_MAX,
    computeMentorGratitude,
    type AcademyMentorGratitudeConfig,
    type AcademyMentorGratitudeState,
} from './AcademyMentorGratitude';
import type { AcademyGrade } from './AcademyGraduation';
import rawConfig from '../../../../resources/data/academy-house-learning.json';

export interface AcademyHouseLearningConfig {
    readonly schemaVersion: number;
    /** 功能開關；預設 false */
    readonly enabled: boolean;
    /** 只保留最近幾屆 */
    readonly maxHistory: number;
    readonly reenroll: {
        readonly passChanceMult: number;
        readonly extraStarDropChance: number;
        readonly factorSlotCap: number;
    };
    /** 師恩跨屆衰減（百分比整數，50＝上一屆羈絆減半） */
    readonly mentorDecayPct: number;
    /** 課程偏向：非專長出席的教官，有此百分比機率改上偏向的那一課（只增加變化，不增加強度） */
    readonly courseBiasPickPct: number;
    readonly titleCollection: {
        readonly courseBiasMinTitles: number;
        readonly fullSetGrades: readonly AcademyGrade[];
        readonly honorTitleIdByAcademy: Readonly<Record<string, string>>;
        readonly honorTitleIdDefault: string;
    };
    readonly greenPoolExtraByGrade: Readonly<Record<string, number>>;
    readonly house: {
        /** 結業基礎點數（依評級） */
        readonly pointsByGrade: Readonly<Record<string, number>>;
        /** 每多一屆已結業次數，點數乘此百分比（向下取整） */
        readonly repeatDecayPct: number;
        readonly minGain: number;
        readonly pointsCap: number;
        readonly levels: readonly { readonly level: number; readonly minPoints: number; readonly unlocks: readonly string[] }[];
    };
}

export const ACADEMY_HOUSE_LEARNING_CONFIG = rawConfig as unknown as AcademyHouseLearningConfig;

/** 一屆結業的摘要（可 JSON 序列化） */
export interface AcademyGraduateRecord {
    /** 第幾屆（再入學次數，1 起算；種子用） */
    cohort: number;
    academyId: string;
    grade: AcademyGrade;
    /** 結業稱號 id（可為 null） */
    titleId: string | null;
    /** 結業因子（藍紅綠） */
    factors: AcademyFactorRecord[];
    /** 各教官結業羈絆（mentorId → 羈絆） */
    mentorBonds: Record<string, number>;
}

export function isHouseLearningEnabled(
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): boolean {
    return config.enabled === true;
}

const GRADES: readonly string[] = ['S', 'A', 'B', 'C'];

function cleanBond(v: unknown): number {
    if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(BOND_HARD_MAX, Math.floor(v)));
}

/** 從存檔欄位還原歷屆紀錄；缺欄位、格式壞掉的項目略過，不拋錯。 */
export function readGraduateHistory(
    raw: unknown,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): AcademyGraduateRecord[] {
    if (!Array.isArray(raw)) return [];
    const out: AcademyGraduateRecord[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const r = item as Record<string, unknown>;
        if (typeof r.academyId !== 'string' || typeof r.grade !== 'string' || !GRADES.includes(r.grade)) continue;
        const cohort = typeof r.cohort === 'number' && Number.isFinite(r.cohort) ? Math.max(1, Math.floor(r.cohort)) : out.length + 1;
        const factors: AcademyFactorRecord[] = [];
        if (Array.isArray(r.factors)) {
            for (const f of r.factors) {
                if (!f || typeof f !== 'object') continue;
                const ff = f as Record<string, unknown>;
                if (typeof ff.color !== 'string' || typeof ff.key !== 'string' || typeof ff.stars !== 'number') continue;
                factors.push({ color: ff.color, key: ff.key, stars: ff.stars } as AcademyFactorRecord);
            }
        }
        const bonds: Record<string, number> = {};
        if (r.mentorBonds && typeof r.mentorBonds === 'object') {
            for (const [k, v] of Object.entries(r.mentorBonds as Record<string, unknown>)) bonds[k] = cleanBond(v);
        }
        out.push({
            cohort,
            academyId: r.academyId,
            grade: r.grade as AcademyGrade,
            titleId: typeof r.titleId === 'string' ? r.titleId : null,
            factors,
            mentorBonds: bonds,
        });
    }
    return out.slice(-Math.max(0, config.maxHistory));
}

/** 加一屆結業紀錄，只留最近 maxHistory 屆；回傳新陣列。功能關閉時原樣回傳（複製）。 */
export function appendGraduate(
    history: readonly AcademyGraduateRecord[],
    entry: AcademyGraduateRecord,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): AcademyGraduateRecord[] {
    if (!isHouseLearningEnabled(config)) return history.slice();
    return [...history, entry].slice(-Math.max(0, config.maxHistory));
}

/** 由一般繼承設定換算再入學版：進池機率乘倍率、掉星率加碼（上限 1）、格數上限更小。 */
export function reenrollFactorConfig(
    base: AcademyFactorInheritanceConfig = DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): AcademyFactorInheritanceConfig {
    const chances: Record<string, number> = {};
    for (const [k, v] of Object.entries(base.passChanceByStars)) {
        chances[k] = Math.max(0, Math.min(1, v * config.reenroll.passChanceMult));
    }
    return {
        ...base,
        passChanceByStars: chances,
        starDropChance: Math.max(0, Math.min(1, base.starDropChance + config.reenroll.extraStarDropChance)),
        factorSlotCap: Math.min(base.factorSlotCap, config.reenroll.factorSlotCap),
    };
}

export interface ReenrollFactorInput {
    rootSeedHex: string;
    /** 再入學的武將 id */
    generalId: string;
    /** 這次是第幾屆（種子含屆次，避免重播得到同樣結果） */
    cohort: number;
    history: readonly AcademyGraduateRecord[];
    /** 武將目前已持有的因子 */
    existing?: readonly AcademyChildFactorRef[];
}

const EMPTY_RESULT: AcademyFactorInheritanceResult = { granted: [], dropped: [] };

/**
 * 再入學因子繼承：把歷屆結業因子當來源，走既有 inheritAcademyFactors，換成再入學倍率。
 * 功能關閉或無歷屆紀錄時回傳空結果。
 */
export function inheritAcademyFactorsForReenroll(
    input: ReenrollFactorInput,
    base: AcademyFactorInheritanceConfig = DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): AcademyFactorInheritanceResult {
    if (!isHouseLearningEnabled(config) || input.history.length === 0) return { ...EMPTY_RESULT, granted: [], dropped: [] };
    const recent = input.history.slice(-Math.max(0, config.maxHistory));
    return inheritAcademyFactors(
        {
            rootSeedHex: `${input.rootSeedHex}|cohort${input.cohort}`,
            childId: input.generalId,
            sources: recent.map((h) => ({ sourceId: `${h.academyId}#${h.cohort}`, factors: h.factors })),
            existing: input.existing,
        },
        reenrollFactorConfig(base, config),
    );
}

/**
 * 師恩跨屆累積：每位教官的羈絆 = floor(上一屆累積 × 衰減) + 本屆，封頂 100。
 * 回傳累積後的羈絆表（不含師恩等級；等級由 accumulatedGratitude 算）。
 */
export function accumulateMentorBonds(
    prev: Readonly<Record<string, number>>,
    cur: Readonly<Record<string, number>>,
    decayPct: number = ACADEMY_HOUSE_LEARNING_CONFIG.mentorDecayPct,
): Record<string, number> {
    const pct = Math.max(0, Math.min(100, Number.isFinite(decayPct) ? decayPct : 0));
    const ids = Array.from(new Set([...Object.keys(prev), ...Object.keys(cur)])).sort();
    const out: Record<string, number> = {};
    for (const id of ids) {
        const carried = Math.floor((cleanBond(prev[id]) * pct) / 100);
        out[id] = Math.min(BOND_HARD_MAX, carried + cleanBond(cur[id]));
    }
    return out;
}

/** 依歷屆依序累積師恩並算等級；功能關閉時只看最後一屆（等於不跨屆）。 */
export function accumulatedGratitude(
    history: readonly AcademyGraduateRecord[],
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
    gratitudeConfig: AcademyMentorGratitudeConfig = ACADEMY_MENTOR_GRATITUDE_CONFIG,
): AcademyMentorGratitudeState {
    const list = isHouseLearningEnabled(config) ? history.slice(-Math.max(0, config.maxHistory)) : history.slice(-1);
    let bonds: Record<string, number> = {};
    for (const h of list) bonds = accumulateMentorBonds(bonds, h.mentorBonds, config.mentorDecayPct);
    return computeMentorGratitude(bonds, gratitudeConfig);
}

export interface TitleCollectionBonus {
    /** 該校已集到幾個不同評級 */
    collectedGrades: AcademyGrade[];
    /** 第二屆起可選課程偏向（變化，不增加強度） */
    courseBiasUnlocked: boolean;
    /** 4 評級集滿的榮譽稱號 id（純顯示）；未集滿為 null */
    honorTitleId: string | null;
}

/** 同校稱號集滿加成。功能關閉回傳全空。 */
export function computeTitleCollectionBonus(
    history: readonly AcademyGraduateRecord[],
    academyId: string,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): TitleCollectionBonus {
    if (!isHouseLearningEnabled(config)) return { collectedGrades: [], courseBiasUnlocked: false, honorTitleId: null };
    const set = new Set<AcademyGrade>();
    for (const h of history) if (h.academyId === academyId) set.add(h.grade);
    const collected = GRADES.filter((g) => set.has(g as AcademyGrade)) as AcademyGrade[];
    const tc = config.titleCollection;
    const full = tc.fullSetGrades.length > 0 && tc.fullSetGrades.every((g) => set.has(g));
    return {
        collectedGrades: collected,
        courseBiasUnlocked: collected.length >= tc.courseBiasMinTitles,
        honorTitleId: full ? (tc.honorTitleIdByAcademy[academyId] ?? tc.honorTitleIdDefault) : null,
    };
}

/** 綠因子候選池要多開幾個相鄰戰法：取歷屆中最高的加成（不疊加）。功能關閉為 0。 */
export function greenPoolExtraCount(
    history: readonly AcademyGraduateRecord[],
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): number {
    if (!isHouseLearningEnabled(config)) return 0;
    let best = 0;
    for (const h of history) best = Math.max(best, config.greenPoolExtraByGrade[h.grade] ?? 0);
    return Math.max(0, Math.floor(best));
}

/** 武將身上的家學存檔欄位（存放位置：武將資料 houseLearning；可 JSON 序列化） */
export interface HouseLearningState {
    /** 累積家學點數 */
    points: number;
    /** 已結業次數（遞減用） */
    graduations: number;
}

export function createHouseLearningState(): HouseLearningState {
    return { points: 0, graduations: 0 };
}

function cleanCount(v: unknown, max: number): number {
    if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(max, Math.floor(v)));
}

/** 讀存檔：舊檔沒有欄位、或格式壞掉，一律回零級預設，不拋錯。 */
export function readHouseLearningState(
    raw: unknown,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): HouseLearningState {
    if (!raw || typeof raw !== 'object') return createHouseLearningState();
    const r = raw as Record<string, unknown>;
    return { points: cleanCount(r.points, config.house.pointsCap), graduations: cleanCount(r.graduations, 9999) };
}

/** 這次結業會得幾點：基礎點數 × 0.9^已結業次數，向下取整、至少 minGain。未知評級為 0。 */
export function houseLearningGain(
    grade: AcademyGrade,
    graduations: number,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): number {
    const base = config.house.pointsByGrade[grade];
    if (typeof base !== 'number' || base <= 0) return 0;
    const decay = Math.max(0, Math.min(100, config.house.repeatDecayPct)) / 100;
    const n = Math.max(0, Math.floor(graduations));
    return Math.max(config.house.minGain, Math.floor(base * Math.pow(decay, n)));
}

/** 結業時累積家學點數；回傳新狀態（輸入不改）。功能關閉時原樣複製。 */
export function accumulateHouseLearning(
    state: Readonly<HouseLearningState>,
    grade: AcademyGrade,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): HouseLearningState {
    const cur = readHouseLearningState(state, config);
    if (!isHouseLearningEnabled(config)) return cur;
    const gain = houseLearningGain(grade, cur.graduations, config);
    return {
        points: Math.min(config.house.pointsCap, cur.points + gain),
        graduations: cur.graduations + 1,
    };
}

/** 目前家學層級（0～N，由點數門檻決定；只升不降因為點數只增不減）。 */
export function houseLearningLevel(
    state: Readonly<HouseLearningState>,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): number {
    if (!isHouseLearningEnabled(config)) return 0;
    const points = readHouseLearningState(state, config).points;
    let level = 0;
    for (const l of config.house.levels) if (points >= l.minPoints) level = Math.max(level, l.level);
    return level;
}

/** 到某層級為止解鎖的所有內容鍵（含更低層級）。 */
export function houseLearningUnlocks(
    level: number,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): string[] {
    const out: string[] = [];
    for (const l of config.house.levels) if (l.level <= level) out.push(...l.unlocks);
    return out;
}

/** 某項內容是否已由家學層級解鎖（呼叫端用它決定要不要套用各項加成）。 */
export function isHouseLearningUnlocked(
    state: Readonly<HouseLearningState>,
    feature: string,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): boolean {
    return houseLearningUnlocks(houseLearningLevel(state, config), config).includes(feature);
}

/** 入學時能不能選課程偏向：家學層級已解鎖「課程偏向」，而且同校已集到足夠的不同評級稱號。 */
export function isCourseBiasAvailable(
    houseRaw: unknown,
    historyRaw: unknown,
    academyId: string,
    config: AcademyHouseLearningConfig = ACADEMY_HOUSE_LEARNING_CONFIG,
): boolean {
    if (!isHouseLearningEnabled(config)) return false;
    if (!isHouseLearningUnlocked(readHouseLearningState(houseRaw, config), 'course.bias', config)) return false;
    return computeTitleCollectionBonus(readGraduateHistory(historyRaw, config), academyId, config).courseBiasUnlocked;
}
