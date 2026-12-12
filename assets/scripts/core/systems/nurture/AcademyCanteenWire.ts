// @spec-source → 學府四季食堂（PROG-2-11786 純函式）接線：每回合推薦菜與套用效果；PROG-2-11820
/**
 * AcademyCanteenWire — 食堂推薦菜接到修業快照（純邏輯，不依賴 cc）。
 *
 * - 季節由回合推（沿用季事件的季序：每季 turnsPerSeason 回合，春夏秋冬輪替）。
 * - 推薦菜的種子由「回合＋孩子 id」決定，同一回合同一孩子永遠是同一道。
 * - 一個回合只能吃一次，吃過的回合記在 snapshot.canteenEatenTurn（存檔）。
 */
import { recommendCanteenDish, CANTEEN_SEASONS, type CanteenDish, type CanteenSeason } from './AcademyCanteenMenu';
import { clampMood, seasonIndexOf } from './AcademyGrowthRules';
import type { AcademyStateSnapshot } from './AcademyTypes';

export function canteenSeasonOfTurn(turn: number): CanteenSeason {
    return CANTEEN_SEASONS[seasonIndexOf(Math.max(1, Math.floor(turn))) % CANTEEN_SEASONS.length];
}

function seedOf(turn: number, childId: string): number {
    let h = Math.floor(turn) * 131;
    for (let i = 0; i < childId.length; i++) h = (h * 31 + childId.charCodeAt(i)) | 0;
    return h;
}

/** 這個回合的推薦菜 */
export function canteenDishOfTurn(snapshot: Pick<AcademyStateSnapshot, 'currentTurn' | 'childId'>): CanteenDish {
    return recommendCanteenDish(canteenSeasonOfTurn(snapshot.currentTurn), seedOf(snapshot.currentTurn, snapshot.childId ?? ''));
}

/** 這回合已經吃過了嗎 */
export function canteenEaten(snapshot: Pick<AcademyStateSnapshot, 'currentTurn' | 'canteenEatenTurn'>): boolean {
    return snapshot.canteenEatenTurn === snapshot.currentTurn;
}

/**
 * 吃推薦菜：回新快照（不改原物件）。已吃過、畢業後回傳 null。
 * 精力補到上限為止，原本已超過上限時維持原值（不會吃了反而掉精力）；心情走統一上下限。
 */
export function eatCanteenDish(snapshot: Readonly<AcademyStateSnapshot>): { snapshot: AcademyStateSnapshot; dish: CanteenDish } | null {
    if (snapshot.graduated || canteenEaten(snapshot)) return null;
    const dish = canteenDishOfTurn(snapshot);
    const seasons = snapshot.canteenSeasonsEaten ?? [];
    const next: AcademyStateSnapshot = {
        ...snapshot,
        canteenEatenTurn: snapshot.currentTurn,
        canteenSeasonsEaten: seasons.indexOf(dish.season) >= 0 ? seasons : [...seasons, dish.season],
    };
    if (dish.effect.stat === 'energy') next.energy = Math.max(snapshot.energy, Math.min(snapshot.energyMax ?? snapshot.energy + dish.effect.amount, snapshot.energy + dish.effect.amount));
    else next.mood = clampMood(clampMood(snapshot.mood) + dish.effect.amount);
    return { snapshot: next, dish };
}
