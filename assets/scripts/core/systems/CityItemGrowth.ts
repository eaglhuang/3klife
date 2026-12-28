/**
 * CityItemGrowth — 各城 10 項產業的每季成長（純函式；不依賴 cc，不讀不寫存檔，未接入季結算）。
 * 【重開歸零，等欄位核准】：本檔與 previewSeasonItemChange 都不存任何數值；產業成長不進存檔，重開一律從起始值算。
 * 官職畫面的「這季會變多少」只用 previewSeasonItemChange 算預覽，不寫回城。
 *
 * 公式來源：assets/resources/data/city-officials.provisional.json 的 itemGrowth.formula（暫定，status「尚未實裝」）：
 *   每季每項產業成長 = 本城該項產業的任職者適合度 × 0.5 × （100 − 目前數值）÷ 100，四捨五入後加到該城數值上限 100。
 * 本檔的做法：
 * - 每個官職影響它的兩項產業（OfficialPostDef.items）；同一項產業上的多個官職的適合度相加（官職適合度見 officialFitOf）。
 * - 只算本城開放的官職（officialPostsOfCity）、有任職且可任職的武將（officerPostBlockReason）；其餘適合度 0。
 * - 數值夾在 0～100，且只升不降；成長上限是起始值 + 30（使用者規則），超過就停。
 *
 * 整數問題（重要）：公式寫的是「四捨五入」。單一官職的適合度最多 1，所以單項每季的原始成長最多 0.5；
 * 四捨五入後，只要 Σ適合度 × (100 − 數值) < 100 就得 0，等於數值一高就停住，典型適合度（0.6 左右）的單職產業幾乎不動。
 * 因此提供兩種取整：
 * - 'round'：照公式原文，每季四捨五入（預設，與企劃文字一致）。
 * - 'accumulate'：【暫定】把小數留到下一季（carry），每季只把整數部分加上去；長期會逼近公式的連續值。
 *   企劃尚未定案，只供測試與比較，不得當成正式規則。
 */
import { CITY_TRIBUTE_TUNING, type CityTributeCity, type CityTributeTuning } from './CityTribute';
import { officialFitOf, officialPostsOfCity, officerPostBlockReason, type OfficerPostGeneral, type OfficialItem } from './OfficerPostSuggest';

/** 十項產業（與 OfficialItem 相同順序：決定輸出與測試表的欄位順序） */
export const CITY_ITEM_KEYS: readonly OfficialItem[] = ['commerce', 'tool', 'catering', 'population', 'construction', 'soil', 'fishing', 'herding', 'education', 'security'];

/** 公式中的 0.5（成長率） */
export const CITY_ITEM_GROWTH_RATE = 0.5;
/** 數值上限 */
export const CITY_ITEM_MAX = 100;
/** 使用者規則：成長上限為起始值之上 30 */
export const CITY_ITEM_GROWTH_CAP = 30;

export type CityItemValues = Readonly<Record<OfficialItem, number>>;
/** 'round' 照公式原文；'accumulate' 為【暫定】的小數累積變體 */
export type CityItemRounding = 'round' | 'accumulate';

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
    /** 上季留下的小數（只 accumulate 用；缺省 0） */
    readonly carry?: Readonly<Partial<Record<OfficialItem, number>>>;
    /** 缺省 'round' */
    readonly rounding?: CityItemRounding;
    readonly tuning?: CityTributeTuning;
}

export interface CityItemGrowthResult {
    /** 本季結束後的十項數值 */
    readonly items: CityItemValues;
    /** 留給下一季的小數（round 時全為 0） */
    readonly carry: CityItemValues;
    /** 實際加上去的整數增量 */
    readonly delta: CityItemValues;
    /** 未取整的原始成長（Σ適合度 × 0.5 × (100 − 數值) ÷ 100） */
    readonly raw: CityItemValues;
}

function clampItem(v: number): number {
    if (!(v > 0)) return 0;
    return v > CITY_ITEM_MAX ? CITY_ITEM_MAX : v;
}

function clampCarry(v: number | undefined): number {
    if (v === undefined || !(v > 0)) return 0;
    return v >= 1 ? 0.999999 : v;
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
    const rounding: CityItemRounding = input.rounding ?? 'round';
    const items: Record<string, number> = {};
    const carry: Record<string, number> = {};
    const delta: Record<string, number> = {};
    const raw: Record<string, number> = {};
    for (const item of CITY_ITEM_KEYS) {
        const v = clampItem(input.items[item]);
        const start = clampItem(input.base[item]);
        // 只升不降：已經超過上限（資料有誤）時維持原值，不往下拉
        const ceiling = Math.max(v, Math.min(CITY_ITEM_MAX, start + CITY_ITEM_GROWTH_CAP));
        const r = cityItemFitSum(input, item) * CITY_ITEM_GROWTH_RATE * (CITY_ITEM_MAX - v) / CITY_ITEM_MAX;
        raw[item] = r;
        let next = v;
        let left = 0;
        if (v < ceiling) {
            if (rounding === 'round') {
                next = Math.min(ceiling, v + Math.round(r));
            } else {
                // 【暫定】accumulate：小數留到下一季；碰到上限就清零
                const total = v + clampCarry(input.carry?.[item]) + r;
                const whole = Math.floor(total + 1e-9);
                if (whole >= ceiling) {
                    next = ceiling;
                } else {
                    next = whole;
                    left = Math.max(0, total - whole);
                }
            }
        }
        items[item] = next;
        carry[item] = left;
        delta[item] = next - v;
    }
    return {
        items: items as unknown as CityItemValues,
        carry: carry as unknown as CityItemValues,
        delta: delta as unknown as CityItemValues,
        raw: raw as unknown as CityItemValues,
    };
}

/** previewSeasonItemChange 的任命輸入：城、起始值（上限基準）、任命表與武將（與 CityItemGrowthInput 同義，少了 items／carry） */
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
 * - rounding 缺省 'round'（公式原文）；傳 'accumulate' 只是【暫定】比較用，預覽不帶上季小數（carry 視為 0）。
 * - 沒有任命（或適合度為 0）時每項 delta 皆為 0；回傳順序同 CITY_ITEM_KEYS。
 */
export function previewSeasonItemChange(cityItems: CityItemValues, postsAppointed: SeasonItemPreviewPosts, rounding: CityItemRounding = 'round'): readonly SeasonItemPreview[] {
    const r = cityItemGrowthSeason({ ...postsAppointed, items: cityItems, rounding });
    return CITY_ITEM_KEYS.map((id) => ({
        id,
        now: clampItem(cityItems[id]),
        next: r.items[id],
        delta: r.delta[id],
    }));
}
