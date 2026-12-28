/**
 * KaimengObserverClock — 開蒙缺人延後的計時（純函式，不寫存檔）。
 *
 * 規則（總PM 裁決 12/15）：缺人延後滿一季仍補不到 → 學府先生代為觀禮補位（可開蒙，但該位不給加成）。
 * 計時欄位 kaimengDeferredSince 可缺省：舊存檔沒有此欄時，從讀檔當下開始計，不回溯立刻觸發；
 * 提早補到人（不再延後）就清除該孩子的計時。
 */

import { ACADEMY_GROWTH_RULES } from '../systems/nurture/AcademyGrowthRules';

/** 學府先生補位總開關：改成 false 就回到「缺人一直延後」，不提供補位也不起算計時 */
export const KAIMENG_OBSERVER_ENABLED: boolean = true;

/** 一季的回合數：讀學府設定 seasonEvent.turnsPerSeason，不寫死。 */
export function observerWaitRounds(): number {
    return ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason;
}

type DeferredMap = Readonly<Record<string, number>>;

/** 學府先生（觀禮補位）的 id 前綴；id 為前綴加性別，例如 academy-observer-female */
export const ACADEMY_OBSERVER_ID_PREFIX = 'academy-observer-';

export function isObserverId(id: string): boolean {
    return id.startsWith(ACADEMY_OBSERVER_ID_PREFIX);
}

/**
 * 依目前是否延後，更新計時表；回傳新的表（不改傳入物件）。
 * - 延後且尚無起點 → 以當前回合為起點（舊存檔也從這裡開始計）
 * - 延後且已有起點 → 保留原起點
 * - 不再延後 → 清除該孩子
 */
export function syncDeferredClock(map: DeferredMap | undefined, childId: string, deferred: boolean, round: number): Record<string, number> {
    const next: Record<string, number> = { ...(map ?? {}) };
    if (!deferred) {
        delete next[childId];
        return next;
    }
    if (next[childId] === undefined) next[childId] = round;
    return next;
}

/** 延後是否已滿一季：沒有起點（尚未開始計）一律不觸發。 */
export function observerSlotDue(map: DeferredMap | undefined, childId: string, round: number): boolean {
    const since = map?.[childId];
    if (since === undefined) return false;
    return round - since >= observerWaitRounds();
}
