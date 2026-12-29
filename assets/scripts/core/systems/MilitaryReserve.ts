// @spec-source → 戰場部署系統.md (doc_spec_0040) §F-0 兵源鏈（戰後城市兵源回扣、補兵）；經濟系統.md 覆寫裁定（糧草為部署燃料）；數值系統.md E-15
/**
 * MilitaryReserve — 玩家城市兵源與糧草儲備（純邏輯，不依賴 cc）
 *
 * 出征前讀取：出征軍勢上限之一是城市兵源，本場糧草來自糧草儲備。
 * 戰後寫回：城市兵源扣掉戰損、糧草扣掉本場消耗。
 * 每季推進：城市兵源依補兵速度回補（不超過上限），糧草固定補給（暫定，等治理產出）。
 *
 * Unity 對照：像 SaveData 裡的 [Serializable] class Barracks { int troops; int food; }，
 * 戰鬥結束與每回合結束時各呼叫一次純函式更新。
 */
import { DEFAULT_CITY_TROOPS, DEFAULT_RECRUIT_REGEN, DEFAULT_SORTIE_FOOD, type SortieSummary } from './SortieDeploy';
import { BASE_RESOURCE_CAPS, troopCapOfLevel } from './ResourceCap';
import { troopLossRules } from './CommandSortieLoss';

export interface MilitaryReserve {
    cityTroops: number;
    cityTroopsCap: number;
    recruitRegen: number;
    food: number;
    foodCap: number;
    /** 傷兵營人數（PROG-2-9717）：敗戰損兵的一部分暫存於此，每季按比例康復回城市兵源；舊存檔沒有時為 0 */
    woundedCamp: number;
}

/** 每季糧草補給與上限（暫定：治理產出尚未接入前的固定值） */
export const FOOD_PER_SEASON = 150;
/** 糧草與城市兵源上限統一由 ResourceCap 提供（經濟系統表，PROG-2-1010），不在這裡另存一份 */
export const DEFAULT_FOOD_CAP = BASE_RESOURCE_CAPS.food;
export const DEFAULT_CITY_TROOPS_CAP = BASE_RESOURCE_CAPS.troops;

export const STARTER_MILITARY: Readonly<MilitaryReserve> = {
    cityTroops: Math.min(DEFAULT_CITY_TROOPS, DEFAULT_CITY_TROOPS_CAP),
    cityTroopsCap: DEFAULT_CITY_TROOPS_CAP,
    recruitRegen: DEFAULT_RECRUIT_REGEN,
    food: DEFAULT_SORTIE_FOOD,
    foodCap: DEFAULT_FOOD_CAP,
    woundedCamp: 0,
};

function intOr(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER ? Math.floor(value) : fallback;
}

/** 舊存檔沒有這個欄位、或欄位壞掉時補起始值；目前值不超過上限 */
export function normalizeMilitaryReserve(raw: unknown, territoryLevel = 1): MilitaryReserve {
    // 上限是規則不是存檔狀態：依太守府等級現算，舊存檔的上限欄位一律不採用
    const cityTroopsCap = troopCapOfLevel(territoryLevel);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...STARTER_MILITARY, cityTroopsCap };
    const r = raw as Partial<MilitaryReserve>;
    const foodCap = DEFAULT_FOOD_CAP;
    return {
        cityTroopsCap,
        // 欄位缺漏補起始值而不是上限，高等級舊檔才不會憑空多兵
        cityTroops: Math.min(cityTroopsCap, intOr(r.cityTroops, STARTER_MILITARY.cityTroops)),
        recruitRegen: intOr(r.recruitRegen, STARTER_MILITARY.recruitRegen),
        foodCap,
        food: Math.min(foodCap, intOr(r.food, STARTER_MILITARY.food)),
        woundedCamp: intOr(r.woundedCamp, 0),
    };
}

/** 戰後寫回：城市兵源扣戰損、糧草扣本場消耗 */
export function applySortieResult(reserve: MilitaryReserve, summary: Pick<SortieSummary, 'lostTroops' | 'foodSpent'>): MilitaryReserve {
    return {
        ...reserve,
        cityTroops: Math.max(0, reserve.cityTroops - Math.max(0, Math.floor(summary.lostTroops))),
        food: Math.max(0, reserve.food - Math.max(0, Math.floor(summary.foodSpent))),
    };
}

/** 每季：城市兵源 + 補兵速度、糧草 + 固定補給（可乘季節倍率，TIME-08），皆不超過上限 */
export function regenMilitaryOneSeason(reserve: MilitaryReserve, seasons = 1, foodMultiplier = 1): MilitaryReserve {
    const n = Math.max(0, Math.floor(seasons));
    const food = Math.floor(FOOD_PER_SEASON * n * Math.max(0, foodMultiplier));
    // 傷兵營每季康復（PROG-2-9717）：先康復再補兵，每季取整；康復回來的兵一樣受城市兵源上限限制，超出的留在營內
    let woundedCamp = reserve.woundedCamp ?? 0;
    let cityTroops = reserve.cityTroops;
    for (let i = 0; i < n; i += 1) {
        const room = Math.max(0, reserve.cityTroopsCap - cityTroops);
        const healed = Math.min(room, Math.floor(woundedCamp * troopLossRules().recoveryRatio));
        woundedCamp -= healed;
        cityTroops += healed;
        cityTroops = Math.min(reserve.cityTroopsCap, cityTroops + reserve.recruitRegen);
    }
    return {
        ...reserve,
        cityTroops,
        woundedCamp,
        food: Math.min(reserve.foodCap, reserve.food + food),
    };
}

/** 恢復季數達此值（約一年）即提示【兵源空虛】（城市兵源鏈每季恢復與戰損回扣數值模型規格書 doc_spec_0375 §4，PROG-2-2053） */
export const TROOP_RESERVE_DEPLETED_TURNS = 4;

export function isTroopReserveDepleted(turnsToRecover: number): boolean {
    return turnsToRecover >= TROOP_RESERVE_DEPLETED_TURNS;
}
