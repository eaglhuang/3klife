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
}

export const ACADEMY_GROWTH_RULES: AcademyGrowthRules = rulesJson as AcademyGrowthRules;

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

/** 期中達標判定：五維總和 ≥ 門檻 */
export function midtermGoalMet(stats: AcademyStats): boolean {
    let total = 0;
    for (const key of ACADEMY_STAT_KEYS) total += stats[key];
    return total >= ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
}
