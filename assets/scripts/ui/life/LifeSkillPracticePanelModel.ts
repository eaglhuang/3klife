// @spec-source → 生活技能最小練習小遊戲細則（包 5）；PROG-2-10555 練習面板原型
/**
 * LifeSkillPracticePanelModel.ts — 生活技能 30 秒練習面板的狀態機（純邏輯，不依賴 cc、不碰 UI）
 *
 * 本檔只做「玩到結束」的時間推進與輸入處理；成敗判定與經驗結算交給 core/life 的
 * LifeSkillPracticeEngine（judgePractice／resolvePractice），存檔寫回交給 LifeSkillPracticeSave。
 * 目前只做細則中最簡單的兩項：
 *  - 鍛造：熱度條來回擺動，點擊 5 次；落在紅熱區間才算一次有效敲擊（hits）。
 *  - 釣魚：按住收線推進度（progress），張力（tension）隨按住上升、放開下降，張力滿即斷線。
 * 下列數字（熱度週期、紅熱區、收線速率、張力速率）是本原型的暫定值，對應
 * life-skill-practice-mini.json 的 provisional 標記；細則未定義，之後以資料檔調整。
 * 尚未實作：釣魚的「3 次拉扯」（目前以連續張力判定代替）。
 */
import type { PracticeGameId, PracticePerformance } from '../../core/life/LifeSkillPracticeEngine';
import { expOfLevel, levelOfExp } from '../../core/life/LifeSkills';
import type { LifeSkillsConfig } from '../../core/life/LifeSkills';

export const PRACTICE_DURATION_SEC = 30;
export const SMITH_STRIKES = 5;
export const SMITH_HEAT_PERIOD_SEC = 1.2;
export const SMITH_HOT_MIN = 0.35;
export const SMITH_HOT_MAX = 0.65;
export const FISH_TARGET_PROGRESS = 100;
export const FISH_PROGRESS_PER_SEC = 10;
export const FISH_TENSION_UP_PER_SEC = 0.5;
export const FISH_TENSION_DOWN_PER_SEC = 0.6;

export type PracticePhase = 'pick' | 'playing' | 'result';

/** 按時機（敲擊式）練習的節奏參數：鍛造預設值來自上方常數；通用練習由資料檔 timing 區塊注入。 */
export interface HeatTune {
    readonly taps: number;
    readonly periodSec: number;
    readonly hotMin: number;
    readonly hotMax: number;
}

export const SMITH_TUNE: HeatTune = {
    taps: SMITH_STRIKES, periodSec: SMITH_HEAT_PERIOD_SEC, hotMin: SMITH_HOT_MIN, hotMax: SMITH_HOT_MAX,
};

/** 以敲擊判定的玩法（鍛造、通用按時機） */
export function isStrikeGame(game: PracticeGameId | null): boolean {
    return game === 'smithing' || game === 'timing';
}
export type PracticeEndReason = 'none' | 'complete' | 'timeout' | 'snapped';

export interface PracticeRoundState {
    readonly phase: PracticePhase;
    readonly game: PracticeGameId | null;
    readonly elapsedSec: number;
    /** 鍛造：已敲擊次數（不論落點） */
    readonly strikes: number;
    /** 鍛造：落在紅熱區間的次數 */
    readonly hotHits: number;
    /** 釣魚：收線進度 0～100 */
    readonly progress: number;
    /** 釣魚：張力 0～1，滿 1 即斷線 */
    readonly tension: number;
    readonly holding: boolean;
    readonly endedBy: PracticeEndReason;
    /** 敲擊式玩法的節奏參數（鍛造＝預設；通用按時機＝資料檔） */
    readonly tune: HeatTune;
}

export function newPracticeRound(): PracticeRoundState {
    return {
        phase: 'pick', game: null, elapsedSec: 0, strikes: 0, hotHits: 0,
        progress: 0, tension: 0, holding: false, endedBy: 'none', tune: SMITH_TUNE,
    };
}

/** 開始練習；敲擊式玩法可傳入資料檔的節奏參數，未傳入用鍛造預設。 */
export function startPracticeRound(s: PracticeRoundState, game: PracticeGameId, tune?: HeatTune): PracticeRoundState {
    if (s.phase !== 'pick') return s;
    if (game !== 'smithing' && game !== 'fishing' && game !== 'timing') return s;
    return { ...s, phase: 'playing', game, tune: tune ?? SMITH_TUNE };
}

/** 熱度條：0～1 的三角波，週期 periodSec（預設鍛造週期）。 */
export function heatAt(elapsedSec: number, periodSec: number = SMITH_HEAT_PERIOD_SEC): number {
    const p = (((elapsedSec % periodSec) + periodSec) % periodSec) / periodSec;
    return p < 0.5 ? p * 2 : (1 - p) * 2;
}

export function isHot(elapsedSec: number, hotMin: number = SMITH_HOT_MIN, hotMax: number = SMITH_HOT_MAX, periodSec: number = SMITH_HEAT_PERIOD_SEC): boolean {
    const h = heatAt(elapsedSec, periodSec);
    return h >= hotMin && h <= hotMax;
}

function endRound(s: PracticeRoundState, reason: PracticeEndReason): PracticeRoundState {
    return { ...s, phase: 'result', endedBy: reason, holding: false };
}

/** 敲擊一次：消耗一次敲擊，落在紅熱區間則計入 hotHits；敲滿即結束。 */
export function tapPracticeRound(s: PracticeRoundState): PracticeRoundState {
    if (s.phase !== 'playing' || !isStrikeGame(s.game)) return s;
    const t = s.tune;
    const hotHits = s.hotHits + (isHot(s.elapsedSec, t.hotMin, t.hotMax, t.periodSec) ? 1 : 0);
    const next = { ...s, strikes: s.strikes + 1, hotHits };
    return next.strikes >= t.taps ? endRound(next, 'complete') : next;
}

/** 釣魚按住／放開收線。 */
export function setPracticeHolding(s: PracticeRoundState, holding: boolean): PracticeRoundState {
    if (s.phase !== 'playing' || s.game !== 'fishing') return s;
    return { ...s, holding };
}

/** 推進時間（秒）。超過 30 秒即超時結束；釣魚依收線狀態推進度與張力。 */
export function tickPracticeRound(s: PracticeRoundState, dtSec: number): PracticeRoundState {
    if (s.phase !== 'playing' || !(dtSec > 0)) return s;
    const elapsedSec = s.elapsedSec + dtSec;
    let next: PracticeRoundState = { ...s, elapsedSec };
    if (s.game === 'fishing') {
        const progress = s.holding
            ? Math.min(FISH_TARGET_PROGRESS, s.progress + FISH_PROGRESS_PER_SEC * dtSec)
            : s.progress;
        const tension = s.holding
            ? Math.min(1, s.tension + FISH_TENSION_UP_PER_SEC * dtSec)
            : Math.max(0, s.tension - FISH_TENSION_DOWN_PER_SEC * dtSec);
        next = { ...next, progress, tension };
        if (tension >= 1) return endRound(next, 'snapped');
        if (progress >= FISH_TARGET_PROGRESS) return endRound(next, 'complete');
    }
    return elapsedSec >= PRACTICE_DURATION_SEC ? endRound(next, 'timeout') : next;
}

/** 剩餘秒數（不小於 0），給倒數顯示用。 */
export function remainingSec(s: PracticeRoundState): number {
    return Math.max(0, PRACTICE_DURATION_SEC - s.elapsedSec);
}

/**
 * 結束後轉成引擎要的表現摘要；尚未結束回傳 null。
 * 鍛造超時未敲滿 5 次依細則判失敗（hits 視為 0）；bonusRatio 以紅熱命中比例近似 comboBonus。
 * 釣魚不給 bonusRatio，交由呼叫端的 rng 抽取。
 */
export function practicePerformanceOf(s: PracticeRoundState): PracticePerformance | null {
    if (s.phase !== 'result' || s.game === null) return null;
    if (isStrikeGame(s.game)) {
        const game = s.game as 'smithing' | 'timing';
        if (s.endedBy !== 'complete') return { game, hits: 0, bonusRatio: 0 };
        return { game, hits: s.hotHits, bonusRatio: s.hotHits / s.tune.taps };
    }
    return {
        game: 'fishing',
        progress: s.endedBy === 'complete' ? FISH_TARGET_PROGRESS : s.progress,
        snapped: s.endedBy === 'snapped',
    };
}

/** 結算畫面的熟練度進度：目前等級、本級內已累積的熟練度與本級總量、距下一級還差多少。 */
export interface SettlementProgress {
    readonly level: number;
    readonly maxed: boolean;
    /** 本級已累積熟練度（Lv0 為 0 起算）。 */
    readonly intoLevel: number;
    /** 本級總量：從本級門檻到下一級門檻；已滿級為 0。 */
    readonly bandSize: number;
    /** 進度條比例 0～1；已滿級為 1。 */
    readonly fraction: number;
    /** 距下一級還差的熟練度；已滿級為 0。 */
    readonly toNext: number;
}

/**
 * 依等級表算出結算進度。curve 為該技能自己的等級門檻（第二批技能自帶 levelExp）；
 * 未傳入時沿用全域 cfg.levelExp。maxLevel 也跟著該曲線走（曲線長度即滿級）。
 */
export function settlementProgress(cfg: LifeSkillsConfig, exp: number, curve?: number[]): SettlementProgress {
    const levels = curve ?? cfg.levelExp;
    const maxLevel = curve ? curve.length : cfg.maxLevel;
    const level = levelOfExp(cfg, exp, levels);
    if (level >= maxLevel) {
        return { level, maxed: true, intoLevel: 0, bandSize: 0, fraction: 1, toNext: 0 };
    }
    const floorExp = expOfLevel(cfg, level, levels);
    const nextExp = levels[level];
    const bandSize = nextExp - floorExp;
    const intoLevel = Math.min(bandSize, Math.max(0, exp - floorExp));
    return { level, maxed: false, intoLevel, bandSize, fraction: intoLevel / bandSize, toNext: Math.max(0, nextExp - exp) };
}

/** 練習面板的技能鍵：smithing／fishing 即自身；timing（通用按時機）必須明確給 skillId，缺了回 null（不開練習）。 */
export function practiceSkillIdOf(game: PracticeGameId | null, skillId?: string | null): string | null {
    const id = typeof skillId === 'string' ? skillId.trim() : '';
    if (id.length > 0 && id !== 'undefined' && id !== 'null') return id;
    if (game === 'smithing' || game === 'fishing') return game;
    return null;
}
