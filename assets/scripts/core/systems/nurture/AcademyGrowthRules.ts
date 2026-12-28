// @spec-source → 學府培育心情季事件與期中達標規格書.md §2～§4（PM 數值，非使用者原話）
/**
 * AcademyGrowthRules — 學府心情（幹勁）、每季隨機事件與第 12 回合期中達標（純邏輯，不依賴 cc）。
 *
 * 數值全部在 assets/resources/data/academy-growth-rules.json，這裡只做讀取與判定。
 * 季隨機事件的抽取與結算由 AcademyTrainingEngine 掛在打斷點上完成，這裡只給規則與查表。
 */
import rulesJson from '../../../../resources/data/academy-growth-rules.json';
import { ACADEMY_STAT_KEYS, AcademyStatKey, AcademyStats } from './AcademyTypes';

export interface MoodTier {
    id: string;
    label: string;
    minMood: number;
    gainPct: number;
}

export interface EnergyRange {
    min: number;
    max: number;
}

export interface SeasonEventOption {
    id: string;
    label: string;
    statDelta: Partial<Record<AcademyStatKey, number>>;
    moodDelta: number;
    /** 有值＝賭注選項：statDelta／moodDelta 是成功結果，失敗時改套 failure（機率為 1～99 的整數百分比） */
    gamble?: {
        successPercent: number;
        failure: { statDelta: Partial<Record<AcademyStatKey, number>>; moodDelta: number };
    };
}

export interface SeasonEventDef {
    id: string;
    title: string;
    weight: number;
    options: SeasonEventOption[];
}

export interface AcademyGrowthRules {
    mood: {
        initial: number;
        min: number;
        max: number;
        tiers: MoodTier[];
        trainSuccessDelta: number;
        trainFailDelta: number;
        restDelta: number;
        midtermGoalMetDelta: number;
        midtermGoalMissDelta: number;
    };
    seasonEvent: {
        turnsPerSeason: number;
        drawOffsetInSeason: number;
        pool: SeasonEventDef[];
    };
    /** 訓練扣、休息回的精力區間（含頭尾），由引擎擲骰 */
    energy: {
        trainCost: EnergyRange;
        restGain: EnergyRange;
    };
    midtermGoal: {
        turn: number;
        /** 弱冠加冠禮回合（兩學年制第二學年中點） */
        comingOfAgeTurn: number;
        fiveStatTotalAtLeast: number;
        metReward: { statDelta: number };
        missPenalty: { energyDelta: number };
    };
    /** 結業評級分數算法與門檻（12/09 提案 B：單維過 softCapStat 後每 overSlopeDivisor 點算 1 分） */
    rating: {
        perStatDivisor: number;
        softCapStat: number;
        overSlopeDivisor: number;
        thresholds: { S: number; A: number; B: number };
        /** 期中未達標時結業評級分固定扣的點數（12/09 使用者裁定，不補考；建議值 40，待 PM 校準） */
        midtermMissDeduction: number;
    };
    /** v66 新規則（?academyV66=1 才開，預設關）：期中門檻與評級門檻的另一組值 */
    v66: {
        midtermFiveStatTotalAtLeast: number;
        ratingThresholds: { S: number; A: number; B: number };
    };
}

export const ACADEMY_GROWTH_RULES: AcademyGrowthRules = rulesJson as AcademyGrowthRules;

/** 學府 v66 總開關網址參數：?academyV66=1 才開（其餘值、缺值一律關）。開關同時控制期中 680、評級新門檻、受傷依精力。 */
export const ACADEMY_V66_URL_PARAM = 'academyV66' as const;

export function isAcademyV66UrlOn(search: string | null | undefined): boolean {
    if (typeof search !== 'string' || search === '') return false;
    try {
        return new URLSearchParams(search).get(ACADEMY_V66_URL_PARAM) === '1';
    } catch {
        return false;
    }
}

function readV66Url(): boolean {
    try {
        return typeof location !== 'undefined' && isAcademyV66UrlOn(location.search);
    } catch {
        return false;
    }
}

/** v66 總開關（預設關；關閉時期中、評級、受傷機率全部與 v66 前一致）。可於測試中改寫，讀取時才判斷。 */
export const ACADEMY_V66: { enabled: boolean } = { enabled: readV66Url() };

/** 期中達標總分門檻：v66 開啟為 680，關閉為 600（midtermGoal.fiveStatTotalAtLeast）。 */
export function academyMidtermGoalTotal(): number {
    return ACADEMY_V66.enabled
        ? ACADEMY_GROWTH_RULES.v66.midtermFiveStatTotalAtLeast
        : ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
}

/** 結業評級門檻：v66 開啟為 S683／A647／B607，關閉為 S641／A609／B574。 */
export function academyRatingThresholds(): { readonly S: number; readonly A: number; readonly B: number } {
    return ACADEMY_V66.enabled
        ? ACADEMY_GROWTH_RULES.v66.ratingThresholds
        : ACADEMY_GROWTH_RULES.rating.thresholds;
}

/** 心情夾在上下限之間；非數字視為初始值 */
export function clampMood(value: number | undefined): number {
    const { min, max, initial } = ACADEMY_GROWTH_RULES.mood;
    if (typeof value !== 'number' || !Number.isFinite(value)) return initial;
    return Math.max(min, Math.min(max, Math.floor(value)));
}

/** 心情對訓練收益的百分比（120 = ×1.20）；分段由高到低比對 */
export function moodGainPct(mood: number | undefined): number {
    const m = clampMood(mood);
    const tiers = [...ACADEMY_GROWTH_RULES.mood.tiers].sort((a, b) => b.minMood - a.minMood);
    for (const tier of tiers) {
        if (m >= tier.minMood) return tier.gainPct;
    }
    return 100;
}

/** 目前心情所在的分段（中文名，給紀錄與 UI 用） */
export function moodTierOf(mood: number | undefined): MoodTier {
    const m = clampMood(mood);
    const tiers = [...ACADEMY_GROWTH_RULES.mood.tiers].sort((a, b) => b.minMood - a.minMood);
    return tiers.find((t) => m >= t.minMood) ?? tiers[tiers.length - 1];
}

/** 季序（0～3）：36 回合分四季，每季 9 回合 */
export function seasonIndexOf(turn: number): number {
    return Math.floor((turn - 1) / ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason);
}

/** 某季抽事件的回合（季首 + 偏移，例如 5、14、23、32） */
export function seasonEventDrawTurn(seasonIndex: number): number {
    const { turnsPerSeason, drawOffsetInSeason } = ACADEMY_GROWTH_RULES.seasonEvent;
    return seasonIndex * turnsPerSeason + 1 + drawOffsetInSeason;
}

/**
 * 在 turn 這回合開始前，是否有尚未抽過的季事件已到期（含順延：前面因共鳴等打斷沒抽到的也算到期）。
 * 回傳最早到期的季序；沒有則 null。
 */
export function dueSeasonEventIndex(turn: number, drawn: readonly number[] | undefined): number | null {
    const current = seasonIndexOf(turn);
    for (let s = 0; s <= current; s++) {
        if (drawn && drawn.indexOf(s) >= 0) continue;
        if (turn >= seasonEventDrawTurn(s)) return s;
    }
    return null;
}

/** 期中達標判定：五維總和 ≥ 門檻（門檻隨 v66 開關：600／680） */
export function midtermGoalMet(stats: AcademyStats): boolean {
    let total = 0;
    for (const key of ACADEMY_STAT_KEYS) total += stats[key];
    return total >= academyMidtermGoalTotal();
}
