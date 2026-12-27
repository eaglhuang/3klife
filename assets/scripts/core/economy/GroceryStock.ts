/**
 * GroceryStock — 雜貨鋪每季進貨與節慶特價（純函式，不 import cc、不讀檔、不寫存檔）
 *
 * 規則：
 *  - 季節限定：items 上有 seasons（0 春、1 夏、2 秋、3 冬）的品項，只在該季上架。
 *  - 輪替池：沒有 seasons 的品項。每季以「城市｜季」為種子，隨機取 rotation.min～max 樣上架。
 *  - 節慶特價：以「節慶｜年｜品項」為種子，從當季上架貨中取 festivalSale.min～max 樣，價格乘 festivalSale.rate。
 * 全部由種子決定，同一季／同一節慶每次結果相同，不需要存檔（存檔沿用 groceryMarket，舊檔相容）。
 */
import { seededUnit } from './PriceFormula';
import type { GroceryShopConfig } from './GroceryShopModel';
import { GROCERY_CITY_ID } from './GroceryShopModel';
import { FESTIVE_KEYS, FESTIVAL_CALENDAR, festiveKeyOf, type FestiveDate, type FestivalCalendar } from '../dialogue/FestiveLineService';

export interface FestivalHit { readonly key: string; readonly year: number }

const SEASON_KEY_SET: ReadonlySet<string> = new Set(['spring', 'summer', 'autumn', 'winter']);

function pickCount(unit: number, min: number, max: number): number {
    return min + Math.floor(unit * (max - min + 1));
}

/**
 * 雜貨鋪用的季序：從開局起算的總季數（0＝第 1 年春）。
 * 不可用 currentSeason（1～4）：四季會整個差一季，隔年同季也分不出來。
 */
export function grocerySeasonOf(time: { readonly totalSeasonsElapsed: number }): number {
    return time.totalSeasonsElapsed;
}

/** 季序取四季位置（0～3）。 */
export function seasonIndexOf(season: number): number {
    return ((Math.floor(season) % 4) + 4) % 4;
}

/** 當季上架的品項 id（依品項表順序）；沒有 rotation 設定時回傳全部品項（舊行為）。 */
export function stockForSeason(cfg: GroceryShopConfig, season: number, cityId: string = GROCERY_CITY_ID): string[] {
    if (!cfg.rotation) return cfg.items.map((i) => i.itemId);
    const idx = seasonIndexOf(season);
    const limited = cfg.items.filter((i) => i.seasons && i.seasons.includes(idx)).map((i) => i.itemId);
    const pool = cfg.items.filter((i) => !i.seasons || i.seasons.length === 0);
    const ranked = [...pool].sort((a, b) =>
        seededUnit(`${cityId}|${season}|${a.itemId}`) - seededUnit(`${cityId}|${season}|${b.itemId}`));
    const k = Math.min(ranked.length, pickCount(seededUnit(`${cityId}|${season}|count`), cfg.rotation.min, cfg.rotation.max));
    const picked = new Set(ranked.slice(0, k).map((i) => i.itemId));
    return cfg.items.filter((i) => limited.includes(i.itemId) || picked.has(i.itemId)).map((i) => i.itemId);
}

export interface FestivalSpecials { readonly itemIds: readonly string[]; readonly rate: number }

/** 節慶特價：從當季上架貨中抽 1～2 樣（種子＝節慶｜年）。沒有節慶或未設定時回空。 */
export function festivalSpecials(cfg: GroceryShopConfig, stock: readonly string[], hit: FestivalHit | null): FestivalSpecials {
    if (!cfg.festivalSale || !hit) return { itemIds: [], rate: 1 };
    const { min, max, rate } = cfg.festivalSale;
    const ranked = [...stock].sort((a, b) =>
        seededUnit(`${hit.key}|${hit.year}|${a}`) - seededUnit(`${hit.key}|${hit.year}|${b}`));
    const k = Math.min(ranked.length, pickCount(seededUnit(`${hit.key}|${hit.year}|count`), min, max));
    return { itemIds: ranked.slice(0, k), rate };
}

/** 今天若是節慶日回傳節慶資訊（季節換季日不算節慶）；否則 null。 */
export function festivalOn(date: FestiveDate, calendar: FestivalCalendar = FESTIVAL_CALENDAR): FestivalHit | null {
    const key = festiveKeyOf(date, calendar);
    if (!key || SEASON_KEY_SET.has(key) || !(FESTIVE_KEYS as readonly string[]).includes(key)) return null;
    return { key, year: date.year };
}

/** 由系統時間取今天的節慶（給場景接線用）。 */
export function festivalToday(now: Date): FestivalHit | null {
    return festivalOn({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
}
