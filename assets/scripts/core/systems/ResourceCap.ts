// @spec-source → 經濟系統.md「基礎資源」初始上限表、UI_RES_LOW 文案；WBS ECO-11；PROG-2-1010
/**
 * ResourceCap — 基礎資源的存儲上限夾制與不足提示（純邏輯，不依賴 cc）。
 *
 * - 上限依經濟系統初始上限表；超出上限時夾回上限，負數夾回 0。
 * - 不足提示：存量低於需求時回傳警示字串，足夠時回傳 null。
 * - 上限與文案為初始值（暫定），之後由設定表覆寫。
 *
 * Unity 對照：像 Clamp 一個 ScriptableObject 的 Min/Max 欄位，再由 UI 決定要不要跳警示。
 */

import { clampTerritoryLevel } from './TerritoryUpgrade';

export type BaseResourceKey = 'food' | 'gold' | 'troops' | 'fame';

export const BASE_RESOURCE_CAPS: Readonly<Record<BaseResourceKey, number>> = Object.freeze({
    food: 10000,
    gold: 5000,
    troops: 3000,
    fame: 2000,
});

const RESOURCE_NAMES: Readonly<Record<BaseResourceKey, string>> = Object.freeze({
    food: '糧草',
    gold: '黃金',
    troops: '城市兵源',
    fame: '名聲',
});

/**
 * 黃金上限隨太守府等級提高（PROG-2-9149，暫定）：與人口上限同型——基礎 5000，每升一級 +2500。
 * 初始上限仍是 BASE_RESOURCE_CAPS.gold；等級小於 1 或非有限數視為 1 級。
 */
export const GOLD_CAP_PER_GOVERNOR_LEVEL = 2500;

export function goldCapOfLevel(territoryLevel: number): number {
    const level = Number.isFinite(territoryLevel) && territoryLevel >= 1 ? Math.floor(territoryLevel) : 1;
    return BASE_RESOURCE_CAPS.gold + GOLD_CAP_PER_GOVERNOR_LEVEL * (level - 1);
}

/**
 * 城市兵源上限隨太守府等級提高：基礎 3000，每升一級 +600（Lv5＝5400）。
 * 等級小於 1 或非有限數視為 1 級，超過最高級照最高級算。
 */
export const TROOP_CAP_PER_GOVERNOR_LEVEL = 600;

export function troopCapOfLevel(territoryLevel: number): number {
    return BASE_RESOURCE_CAPS.troops + TROOP_CAP_PER_GOVERNOR_LEVEL * (clampTerritoryLevel(territoryLevel) - 1);
}

/** 夾制到 [0, 上限]；非有限數視為 0。 */
export function clampResource(key: BaseResourceKey, amount: number): number {
    if (!Number.isFinite(amount) || amount < 0) return 0;
    return Math.min(amount, BASE_RESOURCE_CAPS[key]);
}

/** 季末糧草見底時的提示（經濟系統 §G 資源不足，PROG-2-1774） */
export const FOOD_LOW_LINE = '主公，糧草告急！將士們快要餓肚子了。';

/** 存量不足 `need` 時回傳警示字串（UI_RES_LOW），足夠時回傳 null。 */
export function resourceShortageWarning(key: BaseResourceKey, have: number, need: number): string | null {
    if (have >= need) return null;
    return `⚠ ${RESOURCE_NAMES[key]} 存量不足！`;
}
