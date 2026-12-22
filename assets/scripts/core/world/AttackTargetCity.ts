/**
 * AttackTargetCity — AI 來犯時選守方的城（PROG-2-12560，純邏輯，不依賴 cc）。
 *
 * 規則（PM 裁示）：攻方挑「與自己城相鄰的守方城」；多座相鄰時取守軍最少的一座；
 * 沒有相鄰的守方城，才落到守方首府。同守軍時依城 id 排序，結果可重現。
 */

export interface DefenderCity {
    readonly cityId: string;
    /** 守軍數（越少越先被挑） */
    readonly garrison: number;
}

export interface AttackTargetInput {
    /** 攻方所有城 id */
    readonly attackerCityIds: readonly string[];
    /** 守方所有城 id 與守軍數 */
    readonly defenderCities: readonly DefenderCity[];
    /** 兩城是否相鄰 */
    readonly adjacent: (a: string, b: string) => boolean;
    /** 守方首府（沒有相鄰城時退回） */
    readonly defenderCapitalId: string | null;
}

/** 回傳守方被攻的城 id；守方沒有城且沒有首府時回傳 null */
export function pickAttackTargetCity(input: AttackTargetInput): string | null {
    const adjacentTargets = input.defenderCities
        .filter((d) => input.attackerCityIds.some((a) => input.adjacent(a, d.cityId)))
        .slice()
        .sort((x, y) => (x.garrison - y.garrison) || (x.cityId < y.cityId ? -1 : x.cityId > y.cityId ? 1 : 0));
    if (adjacentTargets.length > 0) return adjacentTargets[0].cityId;
    return input.defenderCapitalId;
}
