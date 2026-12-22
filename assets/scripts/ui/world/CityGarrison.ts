/**
 * CityGarrison — 城池駐軍（troops）與兵糧（grain）暫定值的讀取與顯示文字（純 TS）。
 * 數值來源：assets/resources/data/city-garrison-grain.provisional.json（暫定，企劃待改）。
 * 名單每列的「兵糧簡述」由這裡產生；沒有資料回 undefined，畫面顯示「—」。
 */
export interface CityGarrisonRow {
    cityId: string;
    tier: string;
    capital: boolean;
    troops: number;
    grain: number;
}

interface GarrisonFile { cities?: readonly CityGarrisonRow[] }

/** 依 cityId 建索引；檔案壞掉或缺欄位的列略過，不丟例外。 */
export function garrisonIndex(raw: unknown): Map<string, CityGarrisonRow> {
    const out = new Map<string, CityGarrisonRow>();
    const rows = (raw as GarrisonFile | null)?.cities ?? [];
    for (const r of rows) {
        if (!r || typeof r.cityId !== 'string') continue;
        if (typeof r.troops !== 'number' || typeof r.grain !== 'number') continue;
        out.set(r.cityId, r);
    }
    return out;
}

/** 取文字：t(key, 繁中預設)；畫面端傳 tr，沒傳就用預設 */
export type GarrisonText = (key: string, zhTW: string) => string;
const zh: GarrisonText = (_key, zhTW) => zhTW;
const fill = (text: string, v: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);

/** 兵糧簡述文字：「兵糧 13.9萬｜兵 11,800」；沒有資料回 undefined（畫面顯示「—」）。 */
export function grainText(row: CityGarrisonRow | undefined, t: GarrisonText = zh): string | undefined {
    if (!row) return undefined;
    const wan = (row.grain / 10000).toFixed(1);
    return fill(t('world.citylist.stock', '兵糧 {wan}萬｜兵 {troops}'), {
        wan, grain: row.grain.toLocaleString('en-US'), troops: row.troops.toLocaleString('en-US'),
    });
}

/**
 * 說明卡的守軍與兵糧文字（暫定值，數值旁加「暫定」字樣）；沒有資料回 null（卡上顯示「—」）。
 * 人口城池資料沒有，呼叫端直接給 null。
 */
export function garrisonCardStats(row: CityGarrisonRow | undefined, tag: string, t: GarrisonText = zh): { garrison: string | null; grain: string | null } {
    if (!row) return { garrison: null, grain: null };
    return {
        garrison: fill(t('world.map.card.garrisonValue', '{troops}（{tag}）'), { troops: row.troops.toLocaleString('en-US'), tag }),
        grain: fill(t('world.map.card.grainValue', '{wan}萬（{tag}）'), {
            wan: (row.grain / 10000).toFixed(1), grain: row.grain.toLocaleString('en-US'), tag,
        }),
    };
}
