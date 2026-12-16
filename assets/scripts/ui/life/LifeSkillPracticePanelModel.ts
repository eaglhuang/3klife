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
 *  - 斟茶：重用商店茶館 mkt_teahouse 的倒茶玩法；每次加一段水量，水位超過上限即溢出失敗，按收壺或加滿 maxPours 次即結束，
 *    水位落在 good／ok 區間分級（同商店判定）。
 *  - 採買：重用商店市井大街 mkt_grocery 的裝籃玩法；點品項放進籃子，超過容量即超重失敗，按裝好以總值判定（同商店判定）。
 * 下列數字（熱度週期、紅熱區、收線速率、張力速率）是本原型的暫定值，對應
 * life-skill-practice-mini.json 的 provisional 標記；細則未定義，之後以資料檔調整。
 * 煮食／書法／藥石的上限與藥材清單由 life-practice-games.json 經呼叫端傳入（PracticeSetup）。
 * 尚未實作：釣魚的「3 次拉扯」（目前以連續張力判定代替）。
 */
import type { PracticeGameId, PracticePerformance } from '../../core/life/LifeSkillPracticeEngine';
import { expOfLevel, levelOfExp } from '../../core/life/LifeSkills';
import type { LifeSkillsConfig } from '../../core/life/LifeSkills';
import practiceData from '../../../resources/data/life-skill-practice-mini.json';
import { bestValue, packSum, packTier, pourAdd, pourTier } from './LifeShopGameLogic';
import type { PackItem, PourCfg, Range } from './LifeShopGameLogic';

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
/** 開局緩衝秒數：這段時間不推進度、不累張力、不計超時，讓玩家先看懂畫面。 */
export const FISH_LEAD_IN_SEC = FISH_DATA.leadInSec;
/** 張力條的預警線：超過此值進入橙色區，提醒玩家放開。 */
export const FISH_TENSION_WARN_AT = FISH_DATA.tensionWarnAt;
/** 進度達此值（超時）即判平手，這條線也畫在進度條上當刻度。 */
export const FISH_DRAW_PROGRESS_MIN = FISH_DATA.drawProgressMin;

export type PracticePhase = 'pick' | 'playing' | 'result';
export type PracticeEndReason = 'none' | 'complete' | 'timeout' | 'snapped' | 'overflow';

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

export type HerbKind = 'good' | 'plain' | 'harmful';

/** 煮食／書法／藥石的上限（來自 life-practice-games.json limits）。 */
export interface PracticeLimits {
    readonly cookRounds: number;
    readonly cookMaxMistakes: number;
    readonly strokes: number;
    readonly inkBreakMisses: number;
    readonly pickCount: number;
}

/** 斟茶的水位設定（數值來自商店 mkt_teahouse，與 maxPours 由呼叫端傳入）。 */
export interface PourPracticeCfg extends PourCfg {
    readonly amount: Range;
    readonly maxPours: number;
}

/** 採買裝籃的設定（數值來自商店 mkt_grocery）：品項重量與價值、籃子容量、判定門檻（佔最佳總值的比例）。 */
export interface PackPracticeCfg {
    readonly items: readonly PackItem[];
    readonly cap: number;
    readonly ratio: { readonly good: number; readonly ok: number };
}

/** 開始一局時由呼叫端傳入的設定；煮食／書法需要 limits，藥石另需 herbs，斟茶需要 pour，採買需要 pack。 */
export interface PracticeSetup {
    readonly limits?: PracticeLimits;
    readonly herbs?: readonly HerbKind[];
    readonly pour?: PourPracticeCfg;
    readonly pack?: PackPracticeCfg;
    /** 敲擊式玩法（鍛造、通用按時機）的節奏參數；未傳入用鍛造預設 */
    readonly tune?: HeatTune;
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
    /** 釣魚：開局緩衝剩餘秒數（0 即已開始收線） */
    readonly readyLeftSec: number;
    /** 釣魚：開局緩衝後是否曾按住收線（用來區分「完全沒按」與「按了但收不足」） */
    readonly everHeld: boolean;
    /** 煮食／書法：未落在紅熱區間（失誤）的次數 */
    readonly misses: number;
    /** 藥石：本局的藥材種類（順序同資料檔） */
    readonly herbs: readonly HerbKind[];
    /** 藥石：已挑選的藥材索引 */
    readonly picked: readonly number[];
    /** 煮食／書法／藥石：本局上限；鍛造、釣魚與斟茶為 null */
    readonly limits: PracticeLimits | null;
    /** 斟茶：目前水位（商店倒茶的水量單位） */
    readonly pour: number;
    /** 斟茶：本局設定；其他玩法為 null */
    readonly pourCfg: PourPracticeCfg | null;
    /** 採買：已放進籃子的品項索引（順序同商店資料） */
    readonly basket: readonly number[];
    /** 採買：本局設定；其他玩法為 null */
    readonly packCfg: PackPracticeCfg | null;
    /** 敲擊式玩法的節奏參數（鍛造＝預設；通用按時機＝資料檔；煮食／書法沿用鍛造預設） */
    readonly tune: HeatTune;
}

/** 釣魚結束的原因，給結算頁說明失敗或平手的原因。 */
export type FishingNote = 'complete' | 'snapped' | 'neverHeld' | 'short' | 'draw';

export function newPracticeRound(): PracticeRoundState {
    return {
        phase: 'pick', game: null, elapsedSec: 0, strikes: 0, hotHits: 0,
        progress: 0, tension: 0, holding: false, endedBy: 'none',
        misses: 0, herbs: [], picked: [], limits: null, pour: 0, pourCfg: null,
        basket: [], packCfg: null, tune: SMITH_TUNE,
        readyLeftSec: 0, everHeld: false,
    };
}

function needsSetup(game: PracticeGameId): boolean {
    return game === 'cooking' || game === 'calligraphy' || game === 'medicine';
}

/** 使用熱度條（點擊落在紅熱區間）的玩法。 */
function isHeatGame(game: PracticeGameId | null): boolean {
    return isStrikeGame(game) || game === 'cooking' || game === 'calligraphy';
}

/** 第三參數相容兩種呼叫：完整的 PracticeSetup，或只給敲擊式玩法的節奏參數 HeatTune。 */
export function startPracticeRound(s: PracticeRoundState, game: PracticeGameId, setupOrTune?: PracticeSetup | HeatTune): PracticeRoundState {
    if (s.phase !== 'pick') return s;
    const setup: PracticeSetup | undefined = setupOrTune !== undefined && 'taps' in setupOrTune
        ? { tune: setupOrTune }
        : setupOrTune;
    if (needsSetup(game) && !setup) return s;
    if (game === 'medicine' && (!setup || setup.herbs === undefined || setup.herbs.length === 0)) return s;
    if (game === 'tea' && !setup?.pour) return s;
    if (game === 'pack' && !setup?.pack) return s;
    return {
        ...s,
        phase: 'playing',
        game,
        readyLeftSec: game === 'fishing' ? FISH_LEAD_IN_SEC : 0,
        limits: setup?.limits ?? null,
        herbs: setup?.herbs ?? [],
        pourCfg: setup?.pour ?? null,
        basket: [],
        packCfg: setup?.pack ?? null,
        tune: setup?.tune ?? SMITH_TUNE,
    };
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

/**
 * 點擊一次（鍛造、通用按時機、煮食、書法）：
 *  - 鍛造／通用按時機：敲擊一次，落在紅熱區間則計入 hotHits；敲滿即結束。
 *  - 煮食：落在紅熱區間完成一道火候（hotHits +1），否則記一次失誤（misses +1）；火候滿或失誤超過上限即結束。
 *  - 書法：每次點擊一筆，落在紅熱區間為穩筆（hotHits +1），否則為失筆（misses +1）；筆數滿即結束。
 */
export function tapPracticeRound(s: PracticeRoundState): PracticeRoundState {
    if (s.phase !== 'playing' || !isHeatGame(s.game)) return s;
    const t = s.tune;
    const hot = isHot(s.elapsedSec, t.hotMin, t.hotMax, t.periodSec);
    if (isStrikeGame(s.game)) {
        const hotHits = s.hotHits + (hot ? 1 : 0);
        const next = { ...s, strikes: s.strikes + 1, hotHits };
        return next.strikes >= t.taps ? endRound(next, 'complete') : next;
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

/**
 * 斟茶加一段水量（amount 由呼叫端依 pourCfg.amount 抽取）：水位超過上限即溢出失敗；加滿 maxPours 次即結束。
 */
export function pourPracticeRound(s: PracticeRoundState, amount: number): PracticeRoundState {
    if (s.phase !== 'playing' || s.game !== 'tea' || !s.pourCfg) return s;
    const level = pourAdd(s.pour, amount);
    const next: PracticeRoundState = { ...s, pour: level, strikes: s.strikes + 1 };
    if (level > s.pourCfg.cap) return endRound(next, 'overflow');
    return next.strikes >= s.pourCfg.maxPours ? endRound(next, 'complete') : next;
}

/** 斟茶收壺：以目前水位結算。 */
export function stopPourPracticeRound(s: PracticeRoundState): PracticeRoundState {
    if (s.phase !== 'playing' || s.game !== 'tea') return s;
    return endRound(s, 'complete');
}

/**
 * 採買：第 index 件品項放進籃子（再點一次則拿出）；放進後超過容量即溢出失敗。
 * 容量判定沿用商店 packSum（總重 > cap 即超重）。
 */
export function packToggleRound(s: PracticeRoundState, index: number): PracticeRoundState {
    if (s.phase !== 'playing' || s.game !== 'pack' || !s.packCfg) return s;
    const { items, cap } = s.packCfg;
    if (!Number.isInteger(index) || index < 0 || index >= items.length) return s;
    if (s.basket.includes(index)) return { ...s, basket: s.basket.filter((i) => i !== index) };
    const basket = [...s.basket, index];
    const next: PracticeRoundState = { ...s, basket };
    return packSum(basket, items, cap).over ? endRound(next, 'overflow') : next;
}

/** 採買：按「裝好了」，以目前籃子結算。 */
export function packCommitRound(s: PracticeRoundState): PracticeRoundState {
    if (s.phase !== 'playing' || s.game !== 'pack') return s;
    return endRound(s, 'complete');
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
    // 緩衝期間的按住不算數（畫面顯示準備中），開始收線後才記為「有按過」
    const counts = holding && s.readyLeftSec <= 0;
    return { ...s, holding, everHeld: s.everHeld || counts };
}

/**
 * 推進時間（秒）。開局緩衝（釣魚）不計入練習時間；超過 30 秒即超時結束。
 * 釣魚依收線狀態推進度與張力。
 */
export function tickPracticeRound(s: PracticeRoundState, dtSec: number): PracticeRoundState {
    if (s.phase !== 'playing' || !(dtSec > 0)) return s;
    let dt = dtSec;
    let readyLeftSec = s.readyLeftSec;
    if (readyLeftSec > 0) {
        const used = Math.min(readyLeftSec, dt);
        readyLeftSec -= used;
        dt -= used;
        if (dt <= 0) return { ...s, readyLeftSec };
    }
    const elapsedSec = s.elapsedSec + dt;
    let next: PracticeRoundState = { ...s, elapsedSec, readyLeftSec };
    if (s.game === 'fishing') {
        const progress = s.holding
            ? Math.min(FISH_TARGET_PROGRESS, s.progress + FISH_PROGRESS_PER_SEC * dt)
            : s.progress;
        const tension = s.holding
            ? Math.min(1, s.tension + FISH_TENSION_UP_PER_SEC * dt)
            : Math.max(0, s.tension - FISH_TENSION_DOWN_PER_SEC * dt);
        next = { ...next, progress, tension };
        if (tension >= FISH_SNAP_TENSION) return endRound(next, 'snapped');
        if (progress >= FISH_TARGET_PROGRESS) return endRound(next, 'complete');
    }
    return elapsedSec >= PRACTICE_DURATION_SEC ? endRound(next, 'timeout') : next;
}

/**
 * 釣魚結束後的原因（結算頁說明用）；尚未結束或非釣魚回傳 null。
 * 斷線 → snapped；集滿 → complete；超時且從沒按住 → neverHeld；超時且進度未過一半 → short；其餘超時 → draw。
 */
export function fishingNoteOf(s: PracticeRoundState): FishingNote | null {
    if (s.phase !== 'result' || s.game !== 'fishing') return null;
    if (s.endedBy === 'snapped') return 'snapped';
    if (s.endedBy === 'complete') return 'complete';
    if (!s.everHeld) return 'neverHeld';
    return s.progress < FISH_DRAW_PROGRESS_MIN ? 'short' : 'draw';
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
    if (s.game === 'tea') {
        if (!s.pourCfg) return null;
        const spilled = s.endedBy === 'overflow' || s.endedBy === 'timeout';
        return { game: 'tea', tier: pourTier(s.pour, s.pourCfg), spilled };
    }
    if (s.game === 'pack') {
        if (!s.packCfg) return null;
        const { items, cap, ratio } = s.packCfg;
        const overweight = s.endedBy === 'overflow';
        const value = packSum(s.basket, items, cap).value;
        const tier = s.endedBy === 'timeout' || overweight ? 'bad' : packTier(value, bestValue(items, cap), ratio);
        return { game: 'pack', tier, overweight };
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

/**
 * 依等級表算出結算進度。curve 為該技能自己的等級門檻（第二批技能自帶 levelExp）；
 * 未傳入時沿用全域 cfg.levelExp。maxLevel 也跟著該曲線走（曲線長度即滿級）。
 */
export function settlementProgress(cfg: LifeSkillsConfig, exp: number, curve?: number[]): SettlementProgress {
    const levels = curve ?? cfg.levelExp;
    const maxLevel = curve ? curve.length : cfg.maxLevel;
    const level = levelOfExp(cfg, exp, levels);
    if (level >= maxLevel) {
        return { level, maxed: true, intoLevel: 0, bandSize: 0, fraction: 1, toNext: 0, totalExp: exp, nextExp: 0 };
    }
    const floorExp = expOfLevel(cfg, level, levels);
    const nextExp = levels[level];
    const bandSize = nextExp - floorExp;
    const intoLevel = Math.min(bandSize, Math.max(0, exp - floorExp));
    return {
        level, maxed: false, intoLevel, bandSize, fraction: intoLevel / bandSize,
        toNext: Math.max(0, nextExp - exp), totalExp: exp, nextExp,
    };
}

/** 練習面板的技能鍵：smithing／fishing 即自身；timing（通用按時機）必須明確給 skillId，缺了回 null（不開練習）。 */
export function practiceSkillIdOf(game: PracticeGameId | null, skillId?: string | null): string | null {
    const id = typeof skillId === 'string' ? skillId.trim() : '';
    if (id.length > 0 && id !== 'undefined' && id !== 'null') return id;
    if (game === 'smithing' || game === 'fishing') return game;
    return null;
}
