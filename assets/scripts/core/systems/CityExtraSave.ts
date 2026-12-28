/**
 * CityExtraSave — ?cityTribute=1 城記錄的純邏輯（不依賴 cc，不讀寫磁碟）。
 *
 * 存檔格式見 storage/SaveExtraFields.ts（cityExtra：城 id → { o, g, p, s }）。本檔只做「記憶體中的城記錄」怎麼變：
 * - o（官職任命）：只存真的任命；武將死亡、退隱、被俘、離開天下後由 liveAppointments 清掉；城易主時 clearLostCityAppointments 清掉。
 * - g（十項成長）：季結算用 CityItemGrowth 純函式算；存值為十分之一點、相對該城起始值；易主與改為都城都保留。
 * - p（上季金糧）：只給玩家自己的城；換季時覆寫，季報的「上季」欄讀 p（lastSeasonFromStock），不重算。
 * - s（同季打探次數）：換季清掉。
 *
 * 旗標關閉時 cityExtraSaveGate 把 cityExtra 整個拿掉，存檔不寫城鍵（位元組不變）。
 */
import { CITY_GROWTH_ITEMS, type CityExtra, type CityRecord, SAVE_EXTRA_LIMITS, type SaveExtraFields } from '../storage/SaveExtraFields';
import { CITY_TRIBUTE_TUNING, type CityTributeCity, type CityTributeOutlook, type CityTributeSeason } from './CityTribute';
import { cityItemsOf } from './CityDevelopment';
import { CITY_ITEM_KEYS, cityItemGrowthSeason, type CityItemValues } from './CityItemGrowth';
import type { OfficerAppointments, OfficerPostGeneral } from './OfficerPostSuggest';

export type CityGrowthItem = (typeof CITY_GROWTH_ITEMS)[number];
export type CityItemTable = Record<CityGrowthItem, number>;

/** 十項產業的數值表（順序同 CITY_GROWTH_ITEMS）；由城的欄位推出（人口換成「每點人口」單位） */
export function cityItemTableOf(city: CityTributeCity, peoplePerPoint: number = CITY_TRIBUTE_TUNING.peoplePerPoint): CityItemTable {
    const v = cityItemsOf(city, peoplePerPoint);
    const out = {} as CityItemTable;
    for (const k of CITY_GROWTH_ITEMS) out[k] = v[k] ?? 0;
    return out;
}

/** 存值（十分之一點）轉成整數增量：只取整數部分（round 模式下 存值恆為 10 的倍數） */
function wholeOf(tenths: number | undefined): number {
    return Math.floor(Math.max(0, tenths ?? 0) / 10);
}

/**
 * 讀取「成長後」的城：把存值加到起始城上。沒有成長（undefined 或全 0）原樣回傳。
 * 人口項以「每點人口」換算回城的人口欄（保留零頭）。易主、都城狀態不影響成長。
 */
export function grownCity(city: CityTributeCity, growth: readonly number[] | undefined, peoplePerPoint: number = CITY_TRIBUTE_TUNING.peoplePerPoint): CityTributeCity {
    if (!growth || growth.every((n) => !(n > 0))) return city;
    const base = cityItemTableOf(city, peoplePerPoint);
    const at = (k: CityGrowthItem): number => base[k] + wholeOf(growth[CITY_GROWTH_ITEMS.indexOf(k)]);
    const pop = at('population');
    return {
        ...city,
        security: at('security'),
        commerce: at('commerce'),
        construction: at('construction'),
        education: at('education'),
        population: peoplePerPoint > 0 ? city.population + (pop - base.population) * peoplePerPoint : city.population,
        fertility: at('soil'),
        tool: at('tool'),
        fishing: at('fishing'),
        catering: at('catering'),
        herding: at('herding'),
    };
}

/**
 * 季結算（只給玩家的城）：以目前的成長值（起始＋存值）跑 cityItemGrowthSeason，回傳新的存值（十分之一點、順序同 CITY_GROWTH_ITEMS）。
 * appointed：本城的任命（官職 id → 武將 id）；沒有任命則不成長（適合度 0）。
 */
export function settleCityGrowth(city: CityTributeCity, growth: readonly number[] | undefined, appointed: Readonly<Record<string, string>>, generals: ReadonlyMap<string, OfficerPostGeneral>, peoplePerPoint: number = CITY_TRIBUTE_TUNING.peoplePerPoint): number[] {
    const base = cityItemTableOf(city, peoplePerPoint);
    const now = cityItemTableOf(grownCity(city, growth, peoplePerPoint), peoplePerPoint);
    const r = cityItemGrowthSeason({
        city,
        items: now as unknown as CityItemValues,
        base: base as unknown as CityItemValues,
        appointed,
        generals,
    });
    return CITY_GROWTH_ITEMS.map((k) => {
        const item = k as (typeof CITY_ITEM_KEYS)[number];
        const next = r.items[item];
        const start = base[k];
        const t = Math.round((next - start) * 10);
        return Math.min(SAVE_EXTRA_LIMITS.growthMax, Math.max(0, t));
    });
}

/** 讀檔：cityExtra 裡的任命 → 記憶體任命表（空的城不列） */
export function appointmentsOfCityExtra(extra: CityExtra | undefined): OfficerAppointments {
    const out: Record<string, Record<string, string>> = {};
    for (const city of Object.keys(extra ?? {})) {
        const apps = extra?.[city]?.appointments;
        if (apps && Object.keys(apps).length > 0) out[city] = { ...apps };
    }
    return out;
}

/**
 * 存檔前：把記憶體任命表（已清理的）寫回各城的 appointments；其他欄位照舊。
 * 只有真的任命（武將）進 o；當地官吏沒有任命，不會出現在任命表裡。
 */
export function cityExtraForSave(extra: CityExtra, live: OfficerAppointments): CityExtra {
    const out: CityExtra = {};
    const cities = Array.from(new Set([...Object.keys(extra), ...Object.keys(live)])).sort();
    for (const city of cities) {
        const rec: CityRecord = { ...(extra[city] ?? {}) };
        delete rec.appointments;
        const apps = live[city];
        if (apps && Object.keys(apps).length > 0) rec.appointments = { ...apps };
        if (Object.keys(rec).length > 0) out[city] = rec;
    }
    return out;
}

/** 易主：上一季是玩家的、這一季不是了，任命清掉（成長與金糧照留）；回傳新任命表 */
export function clearLostCityAppointments(appointments: OfficerAppointments, owned: ReadonlySet<string>, prevOwned: ReadonlySet<string>): OfficerAppointments {
    const out: Record<string, Record<string, string>> = {};
    for (const city of Object.keys(appointments)) {
        if (prevOwned.has(city) && !owned.has(city)) continue;
        out[city] = { ...appointments[city] };
    }
    return out;
}

/** 季結算：玩家的城成長一季（存值更新）；不是玩家的城的成長保留不動 */
export function settleCityGrowthSeason(
    extra: CityExtra,
    cities: ReadonlyMap<string, CityTributeCity>,
    owned: readonly string[],
    appointments: OfficerAppointments,
    generals: ReadonlyMap<string, OfficerPostGeneral>,
    peoplePerPoint: number = CITY_TRIBUTE_TUNING.peoplePerPoint,
): CityExtra {
    const out: CityExtra = { ...extra };
    for (const cityId of owned) {
        const city = cities.get(cityId);
        if (!city) continue;
        const growth = settleCityGrowth(city, extra[cityId]?.growth, appointments[cityId] ?? {}, generals, peoplePerPoint);
        out[cityId] = { ...(out[cityId] ?? {}), growth };
    }
    return out;
}

/**
 * 季結算：玩家的城「上季金糧」p 覆寫為這一季實收（不是玩家的城的 p 清掉）。
 * 注意：要先用舊 p 算出季報的「上季」，再呼叫本函式覆寫。
 */
export function putSeasonStock(extra: CityExtra, actual: CityTributeSeason, owned: readonly string[]): CityExtra {
    const rows = new Map(actual.rows.map((r) => [r.cityId, r] as const));
    const out: CityExtra = {};
    for (const cityId of Object.keys(extra)) {
        const rec: CityRecord = { ...extra[cityId] };
        delete rec.stock;
        if (Object.keys(rec).length > 0) out[cityId] = rec;
    }
    for (const cityId of owned) {
        const row = rows.get(cityId);
        if (!row) continue;
        out[cityId] = { ...(out[cityId] ?? {}), stock: [row.gold, row.grain] };
    }
    return out;
}

/** 季報「上季」讀 p：上季有 p 的城用 p 的金糧，其餘照重算的列；合計由列加總 */
export function lastSeasonFromStock(outlook: CityTributeOutlook, extra: CityExtra): CityTributeOutlook {
    const hasAny = outlook.lastSeason.rows.some((r) => extra[r.cityId]?.stock !== undefined);
    if (!hasAny) return outlook;
    const rows = outlook.lastSeason.rows.map((r) => {
        const st = extra[r.cityId]?.stock;
        return st ? { ...r, gold: st[0], grain: st[1] } : r;
    });
    return {
        ...outlook,
        lastSeason: {
            ...outlook.lastSeason,
            rows,
            gold: rows.reduce((s, r) => s + r.gold, 0),
            grain: rows.reduce((s, r) => s + r.grain, 0),
        },
    };
}

/** 季結算：換季清掉所有城的打探次數 */
export function clearScouts(extra: CityExtra): CityExtra {
    const out: CityExtra = {};
    for (const cityId of Object.keys(extra)) {
        const rec: CityRecord = { ...extra[cityId] };
        delete rec.scouts;
        if (Object.keys(rec).length > 0) out[cityId] = rec;
    }
    return out;
}

/** 同季打探加一次（上限 SAVE_EXTRA_LIMITS.scoutMax）；回傳新的城記錄與該城目前次數 */
export function countScout(extra: CityExtra, cityId: string): { extra: CityExtra; count: number } {
    const cur = extra[cityId]?.scouts ?? 0;
    const next = Math.min(SAVE_EXTRA_LIMITS.scoutMax, cur + 1);
    return { extra: { ...extra, [cityId]: { ...(extra[cityId] ?? {}), scouts: next } }, count: next };
}

/** 旗標關閉：存檔不寫城鍵（回傳不含 cityExtra 的欄位） */
export function cityExtraSaveGate(fields: SaveExtraFields, flagged: boolean): SaveExtraFields {
    if (flagged) return fields;
    const { cityExtra: _drop, ...rest } = fields;
    return rest;
}

/** 季結算只入一次：記憶體中的已結算季與目前季相同就不再算（讀檔後同季不重算，見測試的 blocked 項） */
export function shouldSettleSeason(settledSeason: number | null | undefined, season: number): boolean {
    return settledSeason !== season;
}
