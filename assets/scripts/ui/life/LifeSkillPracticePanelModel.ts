// @spec-source → 生活技能最小練習小遊戲細則（包 5）；PROG-2-10555 練習面板原型
/**
 * LifeSkillPracticePanelModel.ts — 生活技能 30 秒練習面板的狀態機（純邏輯，不依賴 cc、不碰 UI）
 *
 * 本檔只做「玩到結束」的時間推進與輸入處理；成敗判定與經驗結算交給 core/life 的
 * LifeSkillPracticeEngine（judgePractice／resolvePractice），存檔寫回交給 LifeSkillPracticeSave。
 * 項目：
 *  - 鍛造：熱度條來回擺動，點擊 5 次；落在紅熱區間才算一次有效敲擊（hits）。
 *  - 釣魚：按住收線推進度（progress），張力（tension）隨按住上升、放開下降，張力滿即斷線。
 *  - 煮食：熱度條節奏，每次點擊落在紅熱區間即完成一道火候（roundsCleared）；失誤超過上限即結束。
 *  - 書法：熱度條節奏，每次點擊為一筆；落在紅熱區間為穩筆，其餘為失筆（墨斷判定交引擎）。
 *  - 藥石：從固定數量的藥材中挑 pickCount 味；藥材種類（good／plain／harmful）由資料檔給定。
 * 下列數字（熱度週期、紅熱區、收線速率、張力速率）是本原型的暫定值，對應
 * life-skill-practice-mini.json 的 provisional 標記；細則未定義，之後以資料檔調整。
 * 煮食／書法／藥石的上限與藥材清單由 life-practice-games.json 經呼叫端傳入（PracticeSetup）。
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
export type PracticeEndReason = 'none' | 'complete' | 'timeout' | 'snapped';
export type HerbKind = 'good' | 'plain' | 'harmful';

/** 煮食／書法／藥石的上限（來自 life-practice-games.json limits）。 */
export interface PracticeLimits {
    readonly cookRounds: number;
    readonly cookMaxMistakes: number;
    readonly strokes: number;
    readonly inkBreakMisses: number;
    readonly pickCount: number;
}

/** 開始一局時由呼叫端傳入的設定；煮食／書法需要 limits，藥石另需 herbs。 */
export interface PracticeSetup {
    readonly limits: PracticeLimits;
    readonly herbs?: readonly HerbKind[];
}

export interface PracticeRoundState {
    readonly phase: PracticePhase;
    readonly game: PracticeGameId | null;
    readonly elapsedSec: number;
    /** 鍛造：已敲擊次數（不論落點）；煮食／書法：已下的次數（不論落點） */
    readonly strikes: number;
    /** 鍛造：落在紅熱區間的次數；煮食：完成的火候數；書法：穩筆數 */
    readonly hotHits: number;
    /** 釣魚：收線進度 0～100 */
    readonly progress: number;
    /** 釣魚：張力 0～1，滿 1 即斷線 */
    readonly tension: number;
    readonly holding: boolean;
    readonly endedBy: PracticeEndReason;
    /** 煮食／書法：未落在紅熱區間（失誤）的次數 */
    readonly misses: number;
    /** 藥石：本局的藥材種類（順序同資料檔） */
    readonly herbs: readonly HerbKind[];
    /** 藥石：已挑選的藥材索引 */
    readonly picked: readonly number[];
    /** 煮食／書法／藥石：本局上限；鍛造與釣魚為 null */
    readonly limits: PracticeLimits | null;
}

export function newPracticeRound(): PracticeRoundState {
    return {
        phase: 'pick', game: null, elapsedSec: 0, strikes: 0, hotHits: 0,
        progress: 0, tension: 0, holding: false, endedBy: 'none',
        misses: 0, herbs: [], picked: [], limits: null,
    };
}

function needsSetup(game: PracticeGameId): boolean {
    return game === 'cooking' || game === 'calligraphy' || game === 'medicine';
}

/** 使用熱度條（點擊落在紅熱區間）的玩法。 */
function isHeatGame(game: PracticeGameId | null): boolean {
    return game === 'smithing' || game === 'cooking' || game === 'calligraphy';
}

export function startPracticeRound(s: PracticeRoundState, game: PracticeGameId, setup?: PracticeSetup): PracticeRoundState {
    if (s.phase !== 'pick') return s;
    if (needsSetup(game) && !setup) return s;
    if (game === 'medicine' && (!setup || setup.herbs === undefined || setup.herbs.length === 0)) return s;
    return {
        ...s,
        phase: 'playing',
        game,
        limits: setup ? setup.limits : null,
        herbs: setup?.herbs ?? [],
    };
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

/**
 * 點擊一次（鍛造、煮食、書法）：
 *  - 鍛造：敲擊一次，落在紅熱區間則計入 hotHits；敲滿即結束。
 *  - 煮食：落在紅熱區間完成一道火候（hotHits +1），否則記一次失誤（misses +1）；火候滿或失誤超過上限即結束。
 *  - 書法：每次點擊一筆，落在紅熱區間為穩筆（hotHits +1），否則為失筆（misses +1）；筆數滿即結束。
 */
export function tapPracticeRound(s: PracticeRoundState): PracticeRoundState {
    if (s.phase !== 'playing' || !isHeatGame(s.game)) return s;
    const hot = isHot(s.elapsedSec);
    if (s.game === 'smithing') {
        const hotHits = s.hotHits + (hot ? 1 : 0);
        const next = { ...s, strikes: s.strikes + 1, hotHits };
        return next.strikes >= SMITH_STRIKES ? endRound(next, 'complete') : next;
    }
    const limits = s.limits;
    if (!limits) return s;
    const next: PracticeRoundState = {
        ...s,
        strikes: s.strikes + 1,
        hotHits: s.hotHits + (hot ? 1 : 0),
        misses: s.misses + (hot ? 0 : 1),
    };
    if (s.game === 'cooking') {
        if (next.hotHits >= limits.cookRounds || next.misses > limits.cookMaxMistakes) return endRound(next, 'complete');
        return next;
    }
    // 書法
    return next.strikes >= limits.strokes ? endRound(next, 'complete') : next;
}

/** 藥石：挑選第 index 味藥材；同一味不可重複挑；挑滿 pickCount 味即結束。 */
export function pickHerbPracticeRound(s: PracticeRoundState, index: number): PracticeRoundState {
    if (s.phase !== 'playing' || s.game !== 'medicine' || !s.limits) return s;
    if (!Number.isInteger(index) || index < 0 || index >= s.herbs.length) return s;
    if (s.picked.includes(index)) return s;
    const next: PracticeRoundState = { ...s, picked: [...s.picked, index] };
    return next.picked.length >= s.limits.pickCount ? endRound(next, 'complete') : next;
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
    if (s.game === 'smithing') {
        if (s.endedBy !== 'complete') return { game: 'smithing', hits: 0, bonusRatio: 0 };
        return { game: 'smithing', hits: s.hotHits, bonusRatio: s.hotHits / SMITH_STRIKES };
    }
    if (s.game === 'cooking') {
        return { game: 'cooking', roundsCleared: s.hotHits, mistakes: s.misses };
    }
    if (s.game === 'calligraphy') {
        const breakAt = s.limits ? s.limits.inkBreakMisses : Number.POSITIVE_INFINITY;
        return { game: 'calligraphy', strokesDone: s.strikes, strokesClean: s.hotHits, inkBroken: s.misses >= breakAt };
    }
    if (s.game === 'medicine') {
        let correct = 0;
        let harmful = 0;
        for (const i of s.picked) {
            const kind = s.herbs[i];
            if (kind === 'good') correct += 1;
            else if (kind === 'harmful') harmful += 1;
        }
        return { game: 'medicine', picked: s.picked.length, correct, harmful };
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

/** 依等級表（levelExp）算出結算進度；數值全由既有 life-skills-config 提供，不另造。 */
export function settlementProgress(cfg: LifeSkillsConfig, exp: number): SettlementProgress {
    const level = levelOfExp(cfg, exp);
    if (level >= cfg.maxLevel) {
        return { level, maxed: true, intoLevel: 0, bandSize: 0, fraction: 1, toNext: 0 };
    }
    const floorExp = expOfLevel(cfg, level);
    const nextExp = cfg.levelExp[level];
    const bandSize = nextExp - floorExp;
    const intoLevel = Math.min(bandSize, Math.max(0, exp - floorExp));
    return { level, maxed: false, intoLevel, bandSize, fraction: intoLevel / bandSize, toNext: Math.max(0, nextExp - exp) };
}
