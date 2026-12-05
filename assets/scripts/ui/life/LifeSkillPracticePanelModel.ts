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
import practiceData from '../../../resources/data/life-skill-practice-mini.json';

export const PRACTICE_DURATION_SEC = 30;
export const SMITH_STRIKES = 5;
export const SMITH_HEAT_PERIOD_SEC = 1.2;
export const SMITH_HOT_MIN = 0.35;
export const SMITH_HOT_MAX = 0.65;
// 釣魚數值全部來自 life-skill-practice-mini.json（games.fishing），調整手感只改資料檔
const FISH_DATA = (practiceData as unknown as { games: { fishing: Record<string, number> } }).games.fishing;
export const FISH_TARGET_PROGRESS = FISH_DATA.targetProgress;
export const FISH_PROGRESS_PER_SEC = FISH_DATA.progressPerSec;
export const FISH_TENSION_UP_PER_SEC = FISH_DATA.tensionUpPerSec;
export const FISH_TENSION_DOWN_PER_SEC = FISH_DATA.tensionDownPerSec;
export const FISH_SNAP_TENSION = FISH_DATA.snapTension;

export type PracticePhase = 'pick' | 'playing' | 'result';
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
}

export function newPracticeRound(): PracticeRoundState {
    return {
        phase: 'pick', game: null, elapsedSec: 0, strikes: 0, hotHits: 0,
        progress: 0, tension: 0, holding: false, endedBy: 'none',
    };
}

export function startPracticeRound(s: PracticeRoundState, game: PracticeGameId): PracticeRoundState {
    if (s.phase !== 'pick') return s;
    if (game !== 'smithing' && game !== 'fishing') return s;
    return { ...s, phase: 'playing', game };
}

/** 鍛造熱度條：0～1 的三角波，週期 SMITH_HEAT_PERIOD_SEC。 */
export function heatAt(elapsedSec: number): number {
    const p = (((elapsedSec % SMITH_HEAT_PERIOD_SEC) + SMITH_HEAT_PERIOD_SEC) % SMITH_HEAT_PERIOD_SEC) / SMITH_HEAT_PERIOD_SEC;
    return p < 0.5 ? p * 2 : (1 - p) * 2;
}

export function isHot(elapsedSec: number): boolean {
    const h = heatAt(elapsedSec);
    return h >= SMITH_HOT_MIN && h <= SMITH_HOT_MAX;
}

function endRound(s: PracticeRoundState, reason: PracticeEndReason): PracticeRoundState {
    return { ...s, phase: 'result', endedBy: reason, holding: false };
}

/** 鍛造點擊一次：消耗一次敲擊，落在紅熱區間則計入 hotHits；敲滿即結束。 */
export function tapPracticeRound(s: PracticeRoundState): PracticeRoundState {
    if (s.phase !== 'playing' || s.game !== 'smithing') return s;
    const hotHits = s.hotHits + (isHot(s.elapsedSec) ? 1 : 0);
    const next = { ...s, strikes: s.strikes + 1, hotHits };
    return next.strikes >= SMITH_STRIKES ? endRound(next, 'complete') : next;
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
        if (tension >= FISH_SNAP_TENSION) return endRound(next, 'snapped');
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
    if (s.game === 'smithing') {
        if (s.endedBy !== 'complete') return { game: 'smithing', hits: 0, bonusRatio: 0 };
        return { game: 'smithing', hits: s.hotHits, bonusRatio: s.hotHits / SMITH_STRIKES };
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
    /** 累積熟練度總量（與「本次獲得」同一口徑）。 */
    readonly totalExp: number;
    /** 下一級的累積門檻（與 totalExp 同一口徑）；已滿級為 0。 */
    readonly nextExp: number;
}

/** 依等級表（levelExp）算出結算進度；數值全由既有 life-skills-config 提供，不另造。 */
export function settlementProgress(cfg: LifeSkillsConfig, exp: number): SettlementProgress {
    const level = levelOfExp(cfg, exp);
    if (level >= cfg.maxLevel) {
        return { level, maxed: true, intoLevel: 0, bandSize: 0, fraction: 1, toNext: 0, totalExp: exp, nextExp: 0 };
    }
    const floorExp = expOfLevel(cfg, level);
    const nextExp = cfg.levelExp[level];
    const bandSize = nextExp - floorExp;
    const intoLevel = Math.min(bandSize, Math.max(0, exp - floorExp));
    return {
        level, maxed: false, intoLevel, bandSize, fraction: intoLevel / bandSize,
        toNext: Math.max(0, nextExp - exp), totalExp: exp, nextExp,
    };
}
