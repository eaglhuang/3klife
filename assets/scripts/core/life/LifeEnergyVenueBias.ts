// @spec-source → Q版生活系統規格書 QLIFE-01 第 6.10 節（精力與作息時段）；手感④
/**
 * LifeEnergyVenueBias.ts — 街上隨機挑場景時，精力低的武將偏向去休息場景（純邏輯，不依賴 cc）
 *
 * 職責：在「隨機 fallback 路徑」上依精力等級調整權重；精力夠（ok／fresh）維持均勻隨機。
 * 不負責：作息表（scheduledVenue 仍優先）、精力帳本（LifeEnergy.ts）。
 * 休息場景 = cfg.restScenes ＋ mkt_inn（客棧）。權重取 cfg.sceneWeight[低等級].rest。
 */
import type { EnergyLevel, LifeEnergyConfig } from './LifeEnergy';

/** 精力低時額外視為休息場景的客棧（sleepScenes 內的 mkt_inn，街上隨機路徑也可去） */
export const VENUE_BIAS_EXTRA_REST: readonly string[] = ['mkt_inn'];

/**
 * 從 keys 挑一個場景 key。每次呼叫只呼叫一次 rng()。
 * - 精力 ok／fresh：權重皆 1，等同 keys[floor(rng() * len)]（與原本均勻隨機相同）。
 * - 精力 tired／exhausted：休息場景權重 = sceneWeight[lv].rest，其他為 1，依權重抽。
 * - keys 內無休息場景時照常抽（不報錯）。keys 為空則丟錯。
 */
export function pickRestBias(keys: string[], energyLevel: EnergyLevel, rng: () => number, cfg: LifeEnergyConfig): string {
    if (keys.length === 0) throw new Error('pickRestBias: keys 不可為空');
    const r = rng();
    const restWeight = energyLevel === 'tired' || energyLevel === 'exhausted' ? cfg.sceneWeight[energyLevel].rest : 1;
    const isRest = (k: string): boolean => cfg.restScenes.indexOf(k) >= 0 || VENUE_BIAS_EXTRA_REST.indexOf(k) >= 0;
    const weights = keys.map((k) => (restWeight !== 1 && isRest(k) ? restWeight : 1));
    const total = weights.reduce((s, w) => s + w, 0);
    let acc = 0;
    const target = Math.min(0.999999999, Math.max(0, r)) * total;
    for (let i = 0; i < keys.length; i++) {
        acc += weights[i];
        if (target < acc) return keys[i];
    }
    return keys[keys.length - 1];
}
