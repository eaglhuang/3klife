// @spec-source → 新手開場規格書 §19（泡茶）；PROG-2-11908
/**
 * LifeTeaPanelModel — 泡茶面板的步驟狀態機（純邏輯，不依賴 cc）
 *
 * 流程：選茶葉 → 水溫停在適溫 → 浸泡到時機出茶 → 結果。判定全走 core/systems/life/TeaBrewing。
 * 時間由呼叫端傳入（毫秒），測試可固定。
 */
import { dealCustomerWant, settleTeaBrew, waterTempAt } from '../../core/systems/life/TeaBrewing';
import type { Rnd, TeaBrewConfig, TeaBrewOutcome } from '../../core/systems/life/TeaBrewing';

export type TeaStep = 'leaf' | 'water' | 'steep' | 'result';

export interface TeaPanelState {
    step: TeaStep;
    wantTaste: string;
    leafId: string;
    waterStartMs: number;
    waterTemp: number;
    steepStartMs: number;
    isFirstBrew: boolean;
    outcome: TeaBrewOutcome | null;
}

export function startTea(cfg: TeaBrewConfig, rnd: Rnd, isFirstBrew: boolean): TeaPanelState {
    return {
        step: 'leaf', wantTaste: dealCustomerWant(cfg.tastes, rnd), leafId: '',
        waterStartMs: 0, waterTemp: 0, steepStartMs: 0, isFirstBrew, outcome: null,
    };
}

/** 選茶葉：進入水溫步驟；茶葉不存在或不在選茶步驟就忽略 */
export function pickTeaLeaf(cfg: TeaBrewConfig, s: TeaPanelState, leafId: string, nowMs: number): TeaPanelState {
    if (s.step !== 'leaf' || !cfg.leaves.some((l) => l.id === leafId)) return s;
    return { ...s, step: 'water', leafId, waterStartMs: nowMs };
}

/** 目前跳動的水溫（水溫步驟用來畫） */
export function currentWaterTemp(cfg: TeaBrewConfig, s: TeaPanelState, nowMs: number): number {
    return waterTempAt(nowMs - s.waterStartMs, cfg.water);
}

/** 停水溫：記下當下水溫，開始計浸泡時間 */
export function stopTeaWater(cfg: TeaBrewConfig, s: TeaPanelState, nowMs: number): TeaPanelState {
    if (s.step !== 'water') return s;
    return { ...s, step: 'steep', waterTemp: currentWaterTemp(cfg, s, nowMs), steepStartMs: nowMs };
}

/** 出茶：結算並進入結果 */
export function serveTea(cfg: TeaBrewConfig, s: TeaPanelState, nowMs: number): TeaPanelState {
    if (s.step !== 'steep') return s;
    const outcome = settleTeaBrew(cfg, {
        leafId: s.leafId, wantTaste: s.wantTaste, waterTemp: s.waterTemp,
        steepMs: nowMs - s.steepStartMs, isFirstBrew: s.isFirstBrew,
    });
    return { ...s, step: 'result', outcome };
}
