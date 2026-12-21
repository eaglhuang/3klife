// @spec-source → 生活經濟閉環規格書_包18 §八-2；命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §3；PROG-2-12551
/**
 * FoodGrainRecord — 季末食物換糧草的命令紀錄 food.toGrain（純函式，不 import cc；客戶端與 Worker 共用）。
 *
 * 使用者 12/20 選 B「只查範圍與上限」：伺服器不重算庫存，只檢查
 * - 每件換幾糧照季節兌換表（grain-exchange）重算，客戶端不能自報匯率；
 * - 每種食物一季最多 MAX_FOOD_TO_GRAIN_PER_GOOD 件（暫定）；不認得的成品、非食物、重複列都拒絕。
 * 「同一季只能一筆」由伺服器重演器累計（RivalTradeReplay 同一份次數表）。
 *
 * Unity 對照：像季末結算完寫一行日誌，伺服器拿同一份兌換表對帳，只核對單價和件數，不去翻倉庫。
 */
import grainExchangeData from '../../../resources/data/grain-exchange.provisional.json';
import marketGoodsData from '../../../resources/data/market-goods-provisional.json';
import { grainExchangeRateOf, grainExchangeSeasonOf, parseGrainExchangeTable } from './GrainExchangeTable';

/** 每種食物一季最多換幾件（暫定，待企劃） */
export const MAX_FOOD_TO_GRAIN_PER_GOOD = 999;

const TABLE = parseGrainExchangeTable(grainExchangeData);
const GRAIN_VALUE: ReadonlyMap<string, number> = new Map(
    ((marketGoodsData as { goods?: Array<{ id?: unknown; grainValue?: unknown }> }).goods ?? [])
        .filter((g) => typeof g.id === 'string' && typeof g.grainValue === 'number' && Number.isInteger(g.grainValue) && g.grainValue > 0)
        .map((g) => [g.id as string, g.grainValue as number]),
);

/** 某食物在剛結束的那一季每件換幾糧；不是食物或不認得回 undefined（與 GameSession 季末換糧同一套規則） */
export function foodGrainRateFor(goodId: string, endedSeason: number): number | undefined {
    const grainValue = GRAIN_VALUE.get(goodId);
    if (grainValue === undefined) return undefined;
    const season = grainExchangeSeasonOf(endedSeason);
    const tableRate = season ? grainExchangeRateOf(TABLE, goodId, season) : undefined;
    return tableRate ?? grainValue;
}

export interface FoodToGrainLine { goodId: string; count: number }

const ARG_KEYS = ['season', 'endedSeason', 'lines'];
const LINE_KEYS = ['goodId', 'count'];

/** food.toGrain 的可重演產出（本機算摘要、伺服器重演都用這個）；不合法丟錯 */
export function foodToGrainOutput(args: Record<string, unknown>): {
    season: number; endedSeason: number; lines: Array<{ goodId: string; count: number; rate: number; grain: number }>; grain: number;
} {
    const extra = Object.keys(args).filter((k) => ARG_KEYS.indexOf(k) < 0);
    if (extra.length > 0) throw new Error(`food.toGrain 多了欄位 ${extra.join('、')}`);
    const { season, endedSeason, lines } = args;
    if (typeof season !== 'number' || !Number.isInteger(season) || season < 0) throw new Error('season 必須是非負整數');
    if (typeof endedSeason !== 'number' || !Number.isInteger(endedSeason)) throw new Error('endedSeason 必須是整數');
    if (!Array.isArray(lines) || lines.length > GRAIN_VALUE.size) throw new Error('lines 必須是陣列且不超過食物種類數');
    const seen = new Set<string>();
    const out: Array<{ goodId: string; count: number; rate: number; grain: number }> = [];
    let grain = 0;
    for (const raw of lines) {
        const line = (raw ?? {}) as Record<string, unknown>;
        const bad = Object.keys(line).filter((k) => LINE_KEYS.indexOf(k) < 0);
        if (bad.length > 0) throw new Error(`food.toGrain 的列多了欄位 ${bad.join('、')}`);
        const { goodId, count } = line;
        if (typeof goodId !== 'string' || seen.has(goodId)) throw new Error('goodId 不合法或重複');
        seen.add(goodId);
        if (typeof count !== 'number' || !Number.isInteger(count) || count <= 0 || count > MAX_FOOD_TO_GRAIN_PER_GOOD) {
            throw new Error(`count 必須是 1～${MAX_FOOD_TO_GRAIN_PER_GOOD} 的整數`);
        }
        const rate = foodGrainRateFor(goodId, endedSeason);
        if (rate === undefined) throw new Error(`${goodId} 不能換糧草`);
        out.push({ goodId, count, rate, grain: count * rate });
        grain += count * rate;
    }
    return { season, endedSeason, lines: out, grain };
}
