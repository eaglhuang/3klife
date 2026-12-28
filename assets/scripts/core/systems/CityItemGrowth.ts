/**
 * CityItemGrowth — 各城 10 項產業的每季成長（純函式；不依賴 cc，不讀不寫存檔，未接入季結算）。
 * 【重開歸零，等欄位核准】：本檔與 previewSeasonItemChange 都不存任何數值；產業成長不進存檔，重開一律從起始值算。
 * 官職畫面的「這季會變多少」只用 previewSeasonItemChange 算預覽，不寫回城。
 *
 * 公式來源：assets/resources/data/city-officials.provisional.json 的 itemGrowth（暫定，status「尚未實裝」）：
 *   每季每項產業成長 = 本城該項產業的任職者適合度 × rate × （100 − 目前數值）÷ 100，取到十分之一點後加到該城數值上限。
 *   rate（公式中的 0.5）讀 itemGrowth.rate，暫定；量測腳本可用資料覆寫。
 * 本檔的做法：
 * - 每個官職影響它的兩項產業（OfficialPostDef.items）；同一項產業上的多個官職的適合度相加（官職適合度見 officialFitOf）。
 * - 只算本城開放的官職（officialPostsOfCity）、有任職且可任職的武將（officerPostBlockReason）；其餘適合度 0。
 * - 取整：單季增量四捨五入到十分之一點，與存檔 g 欄（存值為十分之一點）同精度。
 *   整數取整會把單季增量（最多約 0.5）丟成 0，故不再用整數。
 * - 數值夾在 0～100，且只升不降；成長上限是起始值 + 30（使用者規則），超過就停。
 */
import { CITY_TRIBUTE_TUNING, type CityTributeCity, type CityTributeTuning } from './CityTribute';
import { officialFitOf, officialPostsOfCity, officerPostBlockReason, type OfficerPostGeneral, type OfficialItem } from './OfficerPostSuggest';
import officials from '../../../resources/data/city-officials.provisional.json';

/** 十項產業（與 OfficialItem 相同順序：決定輸出與測試表的欄位順序） */
export const CITY_ITEM_KEYS: readonly OfficialItem[] = ['commerce', 'tool', 'catering', 'population', 'construction', 'soil', 'fishing', 'herding', 'education', 'security'];

/** 取整單位：十分之一點（與存檔 g 欄精度一致）；1 點 = 10 單位 */
const TENTHS = 10;
/** 數值上限 */
export const CITY_ITEM_MAX = 100;
/** 使用者規則：成長上限為起始值之上 30 */
export const CITY_ITEM_GROWTH_CAP = 30;

/** 公式中的成長係數（0.5）：【暫定】讀 city-officials.provisional.json 的 itemGrowth.rate；每次呼叫時讀取，量測時可覆寫 */
export function cityItemGrowthRate(): number {
    return (officials as unknown as { itemGrowth: { rate: number } }).itemGrowth.rate;
}

export type CityItemValues = Readonly<Record<OfficialItem, number>>;

export interface CityItemGrowthInput {
    /** 城（只用來判定開放的官職，即都市等階） */
    readonly city: CityTributeCity;
    /** 本季開始時的十項數值（0～100） */
    readonly items: CityItemValues;
    /** 起始值（成長上限 = 起始值 + CITY_ITEM_GROWTH_CAP） */
    readonly base: CityItemValues;
    /** 官職 id → 武將 id；未列入者為當地官吏（適合度 0） */
    readonly appointed: Readonly<Record<string, string>>;
    readonly generals: ReadonlyMap<string, OfficerPostGeneral>;
    readonly tuning?: CityTributeTuning;
}

export interface CityItemGrowthResult {
    /** 本季結束後的十項數值 */
    readonly items: CityItemValues;
    /** 實際加上去的增量（十分之一點） */
    readonly delta: CityItemValues;
    /** 未取整的原始成長（Σ適合度 × rate × (100 − 數值) ÷ 100） */
    readonly raw: CityItemValues;
}

function clampItem(v: number): number {
    if (!(v > 0)) return 0;
    return v > CITY_ITEM_MAX ? CITY_ITEM_MAX : v;
}

/** 一項產業的適合度總和：本城開放、已任職且可任職、且職位影響此項的適合度相加 */
export function cityItemFitSum(input: CityItemGrowthInput, item: OfficialItem): number {
    const tuning = input.tuning ?? CITY_TRIBUTE_TUNING;
    let sum = 0;
    for (const post of officialPostsOfCity(input.city, tuning)) {
        if (post.items.indexOf(item) < 0) continue;
        const gid = input.appointed[post.id];
        if (gid === undefined) continue;
        const general = input.generals.get(gid);
        if (!general || officerPostBlockReason(general) !== null) continue;
        sum += officialFitOf(post, general.stats);
    }
    return sum;
}

/** 一季的產業成長（純函式；同樣的輸入永遠同樣的輸出） */
export function cityItemGrowthSeason(input: CityItemGrowthInput): CityItemGrowthResult {
    const items: Record<string, number> = {};
    const delta: Record<string, number> = {};
    const raw: Record<string, number> = {};
    const rate = cityItemGrowthRate();
    for (const item of CITY_ITEM_KEYS) {
        const v = clampItem(input.items[item]);
        const start = clampItem(input.base[item]);
        // 只升不降：已經超過上限（資料有誤）時維持原值，不往下拉
        const ceiling = Math.max(v, Math.min(CITY_ITEM_MAX, start + CITY_ITEM_GROWTH_CAP));
        const r = cityItemFitSum(input, item) * rate * (CITY_ITEM_MAX - v) / CITY_ITEM_MAX;
        raw[item] = r;
        let next = v;
        if (v < ceiling) {
            // 以十分之一點整數運算（避免浮點誤差），再換回點數
            const stepTenths = Math.round(r * TENTHS);
            const capTenths = Math.round(ceiling * TENTHS);
            next = Math.min(capTenths, Math.round(v * TENTHS) + stepTenths) / TENTHS;
        }
        items[item] = next;
        delta[item] = (Math.round(next * TENTHS) - Math.round(v * TENTHS)) / TENTHS;
    }
    return {
        items: items as unknown as CityItemValues,
        delta: delta as unknown as CityItemValues,
        raw: raw as unknown as CityItemValues,
    };
}

/** previewSeasonItemChange 的任命輸入：城、起始值（上限基準）、任命表與武將（與 CityItemGrowthInput 同義，少了 items） */
export type SeasonItemPreviewPosts = Pick<CityItemGrowthInput, 'city' | 'base' | 'appointed' | 'generals' | 'tuning'>;

/** 單一產業的下一季預覽 */
export interface SeasonItemPreview {
    readonly id: OfficialItem;
    /** 目前數值（夾在 0～100） */
    readonly now: number;
    /** 下一季會變成的數值（夾在 0～100，且不超過起始值 + CITY_ITEM_GROWTH_CAP） */
    readonly next: number;
    /** next − now（只升不降，所以不會是負數） */
    readonly delta: number;
}

/**
 * 【這季會變多少】預覽（純函式）：以目前任命算「下一季」每項產業的數值與增量，給官職畫面顯示。
 * 重開歸零，等欄位核准。Nothing is stored：不寫回城、不進存檔、不接 GameSession。
 * - cityItems：目前十項數值；postsAppointed：城、起始值（上限 = 起始 + 30）、任命表與武將。
 * - 取整與季結算相同（十分之一點）。
 * - 沒有任命（或適合度為 0）時每項 delta 皆為 0；回傳順序同 CITY_ITEM_KEYS。
 */
export function previewSeasonItemChange(cityItems: CityItemValues, postsAppointed: SeasonItemPreviewPosts): readonly SeasonItemPreview[] {
    const r = cityItemGrowthSeason({ ...postsAppointed, items: cityItems });
    return CITY_ITEM_KEYS.map((id) => ({
        id,
        now: clampItem(cityItems[id]),
        next: r.items[id],
        delta: r.delta[id],
    }));
}
