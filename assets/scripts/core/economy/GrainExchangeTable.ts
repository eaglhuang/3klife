/**
 * GrainExchangeTable — 成品換糧草兌換表讀取（PROG-2-12131，純邏輯，無畫面）
 *
 * 讀 grain-exchange.provisional.json（schema grain-exchange.v1）：依成品 goodId 與季名取可換糧草數 grainBySeason。
 * 表缺、schema 不符或整體結構壞掉時回傳 null，呼叫端沿用舊換糧公式。
 * 單筆缺欄位或數值非法者略過，不影響其他成品。
 */

export type GrainExchangeSeason = 'spring' | 'summer' | 'autumn' | 'winter';

export const GRAIN_EXCHANGE_SCHEMA = 'grain-exchange.v1';

const SEASONS: readonly GrainExchangeSeason[] = ['spring', 'summer', 'autumn', 'winter'];

export interface GrainExchangeTable {
    readonly byGoodId: ReadonlyMap<string, Readonly<Record<GrainExchangeSeason, number>>>;
}

/** 解析兌換表；raw 為 undefined（資料不存在）或 schema 不符時回傳 null。 */
export function parseGrainExchangeTable(raw: unknown): GrainExchangeTable | null {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw as { schema?: unknown; items?: unknown };
    if (src.schema !== GRAIN_EXCHANGE_SCHEMA || !Array.isArray(src.items)) return null;
    const byGoodId = new Map<string, Record<GrainExchangeSeason, number>>();
    for (const item of src.items) {
        if (!item || typeof item !== 'object') continue;
        const { goodId, grainBySeason } = item as { goodId?: unknown; grainBySeason?: unknown };
        if (typeof goodId !== 'string' || !grainBySeason || typeof grainBySeason !== 'object') continue;
        const bySeason = grainBySeason as Record<string, unknown>;
        const row = {} as Record<GrainExchangeSeason, number>;
        let valid = true;
        for (const s of SEASONS) {
            const v = bySeason[s];
            if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
                valid = false;
                break;
            }
            row[s] = v;
        }
        if (valid) byGoodId.set(goodId, row);
    }
    return { byGoodId };
}

/**
 * 某成品在某季每件可換的糧草數（已含季節倍率、全表倍率與下限）。
 * 表為空、成品不在表內或該季值不為正時回傳 undefined，呼叫端沿用舊公式。
 */
export function grainExchangeRateOf(
    table: GrainExchangeTable | null | undefined,
    goodId: string,
    season: GrainExchangeSeason,
): number | undefined {
    const row = table?.byGoodId.get(goodId);
    if (!row) return undefined;
    const value = row[season];
    return value > 0 ? value : undefined;
}

/** 季序 1～4（剛結束的那一季）對應季名；不在範圍回傳 undefined。 */
export function grainExchangeSeasonOf(endedSeason: number): GrainExchangeSeason | undefined {
    return SEASONS[endedSeason - 1];
}
