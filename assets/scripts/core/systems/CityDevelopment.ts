/**
 * CityDevelopment — 城市規模與城市經驗（純函式；不依賴 cc，不讀不寫存檔，未接入任何活動或季結算）。
 *
 * 只有 ?cityTribute=1 才有意義（呼叫端負責判斷旗標；本檔不看 URL）。數值全在 assets/resources/data/city-exp.provisional.json（暫定）。
 * - 規模：ruined（殘破小鎮）→ small → middle → large（需選類型）→ capital。只升不降；升級只在玩家按下時發生（applyUpgrade）。
 * - 經驗：每城一個數字，是「距離下一階的進度」；升級時扣掉該階所需經驗，剩下的留著。
 * - 活動計分：同一人＋同一活動、同一季內遞減（repeatMul）；每季每城每項活動有上限（cap）。計數器只在記憶體，不進存檔。
 * - 歷史預設：由 cityTributeTierOf 推（1 小、2 中、3～4 大、5 都）；玩家的首城開局為殘破小鎮。
 * - 舊存檔沒有 cityDev：治所規模依當下人口一次推定（legacyPopulation）。
 * - 存檔字串 cityDev 只放「有寫入過」的城；空字串＝有存檔但沒有城資料（不再推舊檔）。
 */
import data from '../../../resources/data/city-exp.provisional.json';
import { cityTributeTierOf, type CityTributeCity } from './CityTribute';
import type { CityActorKind, CityExpSource, CityExpView, CityItemId, CityLargeType, CityScale, CityUpgradeGain, CityUpgradeItem, CityUpgradeFailCode } from './CityContract';

export interface CityDevEntry {
    readonly scale: CityScale;
    /** 距離下一階的進度（升級時扣掉該階所需經驗） */
    readonly exp: number;
    /** 只有大城、都城有值 */
    readonly largeType: CityLargeType | null;
}

/** 城 id → 有寫入過的城資料；沒有的城用 fallback（歷史預設或首城殘破） */
export type CityDevState = Readonly<Record<string, CityDevEntry>>;

/** 同季計數器：換季時整個丟掉（不跨季保留）。純資料，只在記憶體 */
export interface CityDevCounters {
    readonly season: number;
    /** `${cityId}|${actor}|${personId}|${activityId}` → 次數；`${cityId}|${activityId}` → 本季已計經驗 */
    readonly used: Readonly<Record<string, number>>;
}

export interface CityDevActivityInput {
    readonly cityId: string;
    readonly actor: CityActorKind;
    readonly activityId: string;
    /** 誰做的（武將 id、'player'、'locals'…）；同一人同一活動才遞減 */
    readonly personId: string;
    readonly byPlayer: boolean;
    /** 絕對季序（totalSeasonsElapsed） */
    readonly season: number;
}

export interface CityDevRecord {
    readonly state: CityDevState;
    readonly counters: CityDevCounters;
    readonly gained: number;
}

export type CityItemValuesIn = Readonly<Partial<Record<CityItemId, number>>>;

interface StepDef {
    readonly from: CityScale;
    readonly to: CityScale;
    readonly exp: number;
    readonly largeType: boolean;
    readonly primaryMin: number;
    readonly secondaryMin: number;
}

interface ActivityDef {
    readonly id: string;
    /** 存檔用的固定編號（寫在資料裡，永不由陣列順序推）；增刪活動不得改動既有編號 */
    readonly code: number;
    readonly actor: CityActorKind;
    readonly label: string;
    readonly source: string;
    /** 完成紀錄點（inventory 的檔案:行）；null＝目前沒有紀錄點、不接線 */
    readonly recordPoint: string | null;
    readonly exp: number;
    readonly playerExp: number;
    readonly cap: number;
    readonly repeatMul: readonly number[];
}

interface LargeTypeDef {
    readonly id: CityLargeType;
    readonly label: string;
    readonly primary: CityItemId;
    readonly secondary: CityItemId;
    readonly middleMin: number;
    readonly products: readonly { readonly id: string; readonly name: string }[];
    readonly effects: readonly { readonly id: string; readonly text: string }[];
    readonly source: string;
}

interface CityDevFile {
    readonly provisional: boolean;
    readonly scaleNames: Readonly<Record<CityScale, string>>;
    readonly tierToScale: Readonly<Record<string, CityScale>>;
    readonly legacyPopulation: { readonly ruinedBelow: number; readonly middleAt: number; readonly largeAt: number; readonly capitalAt: number };
    readonly postCountByScale: Readonly<Record<CityScale, number>>;
    /** 單一活動每季經驗上限 ≤ 全城每季上限總和 × 此比例（見 seasonCapOfActivity） */
    readonly itemSeasonCapShare: number;
    readonly steps: readonly StepDef[];
    readonly activities: readonly ActivityDef[];
    readonly largeTypes: readonly LargeTypeDef[];
    /** 玩家城過季固定經驗；缺省或 0＝不給 */
    readonly playerSeasonExp?: number;
    /** NPC 城當地累積縮放的總開關（預設 false；關閉時 localsSeasonGrowth 與未接線前完全相同） */
    readonly npcLocalsScaleEnabled?: boolean;
    readonly npcLocalsScale?: NpcLocalsScale;
}

/** NPC 城當地累積縮放：每季 locals 經驗 = base × byTier × byIndustry（cap 同乘） */
export interface NpcLocalsScale {
    readonly base: number;
    readonly byTier: Readonly<Record<string, number>>;
    readonly byIndustry: Readonly<Record<string, number>>;
}

export const CITY_DEV_TUNING = data as unknown as CityDevFile;

/** 打探（暫定，city-exp.provisional.json 的 scout 區塊）：每城每季次數上限；每次價格取情報購買檔位（intel-purchase.json） */
export interface CityScoutTuning {
    readonly perCitySeason: number;
}
export const CITY_SCOUT_TUNING: CityScoutTuning = (data as unknown as { scout: CityScoutTuning }).scout;

const SCALE_ORDER: readonly CityScale[] = ['ruined', 'small', 'middle', 'large', 'capital'];
const LARGE_TYPE_ORDER: readonly CityLargeType[] = ['commerce', 'industry', 'farm', 'fishery', 'culture', 'garrison'];
const MAX_EXP = 999999;
/** 存檔字串上限（超過就當成壞資料，整串丟掉）。不可調高；超過時只丟本季計數器，城資料一律保留 */
export const CITY_DEV_MAX_CHARS = 8192;

const ITEM_LABEL: Readonly<Record<CityItemId, string>> = {
    security: '治安', commerce: '商業', construction: '建設', education: '教化', population: '人口',
    soil: '土地', tool: '工具', fishing: '漁業', catering: '餐飲', herding: '畜牧',
};

export const CITY_DEV_REASON = {
    capital: '已是都城',
    exp: '城市經驗不足',
    largeType: '請先選擇大城類型',
    item: '所選類型的產業值不足',
} as const;

export function nextScaleOf(scale: CityScale): CityScale | null {
    const i = SCALE_ORDER.indexOf(scale);
    return i < 0 || i >= SCALE_ORDER.length - 1 ? null : SCALE_ORDER[i + 1];
}

/** 升到下一階所需經驗（都城為 0） */
export function stepOf(scale: CityScale): StepDef | null {
    return CITY_DEV_TUNING.steps.find((s) => s.from === scale) ?? null;
}

export function largeTypeDefOf(id: string): LargeTypeDef | null {
    return CITY_DEV_TUNING.largeTypes.find((t) => t.id === id) ?? null;
}

export function scaleOfTier(tier: number): CityScale {
    const t = Math.max(1, Math.min(5, Math.floor(tier)));
    return CITY_DEV_TUNING.tierToScale[String(t)] ?? 'small';
}

function itemOf(items: CityItemValuesIn, id: CityItemId): number {
    const v = items[id];
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** 主產業值最高的大城類型（同值依列表順序）；城無玩家選擇時用 */
export function dominantLargeType(items: CityItemValuesIn): CityLargeType {
    let best: CityLargeType = LARGE_TYPE_ORDER[0];
    let bestValue = -1;
    for (const id of LARGE_TYPE_ORDER) {
        const def = largeTypeDefOf(id);
        const v = def ? itemOf(items, def.primary) : 0;
        if (v > bestValue) { best = id; bestValue = v; }
    }
    return best;
}

/** 城的十項數值（CityTributeCity 欄位名對到 CityItemId：fertility→soil；population 用人口點數） */
export function cityItemsOf(city: CityTributeCity, peoplePerPoint: number): CityItemValuesIn {
    return {
        security: city.security, commerce: city.commerce, construction: city.construction, education: city.education,
        population: peoplePerPoint > 0 ? Math.round(city.population / peoplePerPoint) : 0,
        soil: city.fertility, tool: city.tool, fishing: city.fishing, catering: city.catering, herding: city.herding,
    };
}

/** 歷史預設：首城殘破；其他城由 cityTributeTierOf 推規模 */
export function defaultCityDevEntry(city: CityTributeCity, items: CityItemValuesIn, firstCity: boolean): CityDevEntry {
    if (firstCity) return { scale: 'ruined', exp: 0, largeType: null };
    const scale = scaleOfTier(cityTributeTierOf(city));
    return { scale, exp: 0, largeType: scale === 'large' || scale === 'capital' ? dominantLargeType(items) : null };
}

/** 舊存檔（沒有 cityDev）的治所規模：依當下人口一次推定 */
export function legacyScaleOfPopulation(population: number): CityScale {
    const p = CITY_DEV_TUNING.legacyPopulation;
    if (!Number.isFinite(population) || population < p.ruinedBelow) return 'ruined';
    if (population < p.middleAt) return 'small';
    if (population < p.largeAt) return 'middle';
    if (population < p.capitalAt) return 'large';
    return 'capital';
}

export function legacyCityDevEntry(population: number, items: CityItemValuesIn): CityDevEntry {
    const scale = legacyScaleOfPopulation(population);
    return { scale, exp: 0, largeType: scale === 'large' || scale === 'capital' ? dominantLargeType(items) : null };
}

/** 取一城的目前資料：有寫入過用寫入的，沒有用 fallback */
export function cityDevEntryOf(state: CityDevState, cityId: string, fallback: CityDevEntry): CityDevEntry {
    return Object.prototype.hasOwnProperty.call(state, cityId) ? state[cityId] : fallback;
}

export function emptyCityDevCounters(season: number = -1): CityDevCounters {
    return { season, used: {} };
}

/**
 * 單一活動在一季內的經驗上限：不超過「全部活動的 cap 總和 × share」（向下取整），也不超過它自己的 cap。
 * 所有活動一律同規則（不特別處理買賣）。share 缺值或非有限數時視為 1（不額外收緊）。
 */
export function seasonCapOfActivity(act: ActivityDef, acts: readonly ActivityDef[] = CITY_DEV_TUNING.activities, share: number = CITY_DEV_TUNING.itemSeasonCapShare): number {
    const total = acts.reduce((sum, a) => sum + a.cap, 0);
    const s = Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : 1;
    return Math.min(act.cap, Math.floor(total * s + 1e-9));
}

function withEntry(state: CityDevState, cityId: string, entry: CityDevEntry): CityDevState {
    const out: Record<string, CityDevEntry> = {};
    for (const k of Object.keys(state)) out[k] = state[k];
    out[cityId] = entry;
    return out;
}

/**
 * 記一次活動：回傳新城資料、新計數器與本次獲得經驗。不改輸入。
 * 活動 id 不存在或 actor 對不上時不加經驗。換季時計數器先清空。
 */
export function recordActivity(state: CityDevState, counters: CityDevCounters, input: CityDevActivityInput, fallback: CityDevEntry, scale: number = 1): CityDevRecord {
    const act = CITY_DEV_TUNING.activities.find((a) => a.id === input.activityId);
    const base = cityDevEntryOf(state, input.cityId, fallback);
    const fresh = counters.season === input.season ? counters : emptyCityDevCounters(input.season);
    if (!act || act.actor !== input.actor) return { state, counters: fresh, gained: 0 };
    const personKey = `${input.cityId}|${act.actor}|${input.personId}|${act.id}`;
    const capKey = `${input.cityId}|${act.id}`;
    const times = fresh.used[personKey] ?? 0;
    const mul = times < act.repeatMul.length ? act.repeatMul[times] : 0;
    const raw = Math.floor((input.byPlayer ? act.playerExp : act.exp) * mul * scale + 1e-9);
    const capLeft = Math.max(0, Math.floor(seasonCapOfActivity(act) * scale + 1e-9) - (fresh.used[capKey] ?? 0));
    const gained = Math.max(0, Math.min(raw, capLeft));
    const used: Record<string, number> = {};
    for (const k of Object.keys(fresh.used)) used[k] = fresh.used[k];
    used[personKey] = times + 1;
    used[capKey] = (fresh.used[capKey] ?? 0) + gained;
    const counted: CityDevCounters = { season: input.season, used };
    if (gained === 0) return { state, counters: counted, gained: 0 };
    const exp = Math.min(MAX_EXP, base.exp + gained);
    return { state: withEntry(state, input.cityId, { ...base, exp }), counters: counted, gained };
}

/**
 * NPC 城縮放倍率（只給沒有玩家的城）。開關關閉恆為 1。
 * 等階：城的 garrison tier 對 byTier（small／mid／famous／pass／port）；無對應者用 mid。
 * 產業：soil／commerce／tool／fishing／education／security 中數值最高者（同值取列出順序最前）對 byIndustry；無對應者乘 1。
 */
export function npcLocalsMultiplierOf(tier: string, items: CityItemValuesIn, on: boolean = CITY_DEV_TUNING.npcLocalsScaleEnabled === true, tuning: CityDevFile = CITY_DEV_TUNING): number {
    const sc = tuning.npcLocalsScale;
    if (!on || !sc) return 1;
    const tierMul = sc.byTier[tier] ?? sc.byTier.mid ?? 1;
    let topItem: CityItemId | null = null;
    let topValue = -Infinity;
    for (const id of NPC_LOCALS_INDUSTRY_ORDER) {
        const v = itemOf(items, id);
        if (v > topValue) { topItem = id; topValue = v; }
    }
    const industryMul = topItem !== null ? (sc.byIndustry[topItem] ?? 1) : 1;
    return tierMul * industryMul;
}

const NPC_LOCALS_INDUSTRY_ORDER: readonly CityItemId[] = ['soil', 'commerce', 'tool', 'fishing', 'education', 'security'];

/** 沒有玩家的城：當季由當地累積（locals 三項活動，各自計上限）。mul 由 npcLocalsMultiplierOf 給；預設 1＝原本行為 */
export function localsSeasonGrowth(state: CityDevState, counters: CityDevCounters, cityId: string, season: number, fallback: CityDevEntry, mul: number = 1): CityDevRecord {
    let cur: CityDevRecord = { state, counters, gained: 0 };
    for (const a of CITY_DEV_TUNING.activities) {
        if (a.actor !== 'locals') continue;
        const r = recordActivity(cur.state, cur.counters, { cityId, actor: 'locals', activityId: a.id, personId: 'locals', byPlayer: false, season }, fallback, mul);
        cur = { state: r.state, counters: r.counters, gained: cur.gained + r.gained };
    }
    return cur;
}

export type CityUpgradeCheck = { readonly ok: true; readonly scale: CityScale; readonly largeType: CityLargeType | null; readonly spent: number } | { readonly ok: false; readonly reason: string };

/** 玩家城過季固定經驗：amount 取整後 ≤0 原樣回傳（不寫入城資料） */
export function grantPlayerSeasonExp(state: CityDevState, cityIds: readonly string[], fallbackOf: (cityId: string) => CityDevEntry, amount: number = CITY_DEV_TUNING.playerSeasonExp ?? 0): CityDevState {
    const gain = Math.floor(amount);
    if (!(gain > 0)) return state;
    const out: Record<string, CityDevEntry> = { ...state };
    for (const cityId of cityIds) {
        const entry = cityDevEntryOf(state, cityId, fallbackOf(cityId));
        out[cityId] = { ...entry, exp: Math.min(MAX_EXP, entry.exp + gain) };
    }
    return out;
}

/** 能不能升：經驗、大城類型、產業值。只看、不改 */
export function checkCityUpgrade(entry: CityDevEntry, items: CityItemValuesIn, largeType?: CityLargeType): CityUpgradeCheck {
    const next = nextScaleOf(entry.scale);
    const step = stepOf(entry.scale);
    if (!next || !step) return { ok: false, reason: CITY_DEV_REASON.capital };
    if (entry.exp < step.exp) return { ok: false, reason: CITY_DEV_REASON.exp };
    if (step.largeType) {
        if (!largeType) return { ok: false, reason: CITY_DEV_REASON.largeType };
        // 非可選類型（條件未達）一律擋下，附原因
        const def = largeTypeDefOf(largeType);
        if (!def) return { ok: false, reason: CITY_DEV_REASON.largeType };
        if (itemOf(items, def.primary) < def.middleMin) return { ok: false, reason: CITY_DEV_REASON.item };
        return { ok: true, scale: next, largeType, spent: step.exp };
    }
    if (step.primaryMin > 0 || step.secondaryMin > 0) {
        const def = entry.largeType ? largeTypeDefOf(entry.largeType) : null;
        if (!def) return { ok: false, reason: CITY_DEV_REASON.largeType };
        if (itemOf(items, def.primary) < step.primaryMin || itemOf(items, def.secondary) < step.secondaryMin) return { ok: false, reason: CITY_DEV_REASON.item };
    }
    return { ok: true, scale: next, largeType: entry.largeType, spent: step.exp };
}

/** 純規則層的升級結果（舊形狀，不含前後數字；GameSession 再包成 CityUpgradeResult） */
export type CityUpgradeCore = { readonly ok: true; readonly scale: CityScale; readonly largeType: CityLargeType | null } | { readonly ok: false; readonly reason: string };

export interface CityUpgradeOutcome {
    readonly result: CityUpgradeCore;
    readonly state: CityDevState;
}

/** 單一條件（只讀）：code 為 exp／產業 id／large_type（大城還沒選類型，current 0、required 1） */
export interface CityUpgradeCondition {
    readonly code: string;
    readonly current: number;
    readonly required: number;
    readonly met: boolean;
}

/** 升級條件逐項列出（只看、不改）：經驗；大城步驟的所選類型主產業；階段產業門檻。沒有下一階回空陣列 */
export function cityUpgradeConditionsOf(entry: CityDevEntry, items: CityItemValuesIn, largeType?: CityLargeType): readonly CityUpgradeCondition[] {
    const step = stepOf(entry.scale);
    if (!nextScaleOf(entry.scale) || !step) return [];
    const out: CityUpgradeCondition[] = [{ code: 'exp', current: entry.exp, required: step.exp, met: entry.exp >= step.exp }];
    const itemRow = (id: CityItemId, required: number): void => {
        const v = itemOf(items, id);
        out.push({ code: id, current: v, required, met: v >= required });
    };
    if (step.largeType) {
        const def = largeType ? largeTypeDefOf(largeType) : null;
        if (!def) out.push({ code: 'large_type', current: 0, required: 1, met: false });
        else itemRow(def.primary, def.middleMin);
    } else if (step.primaryMin > 0 || step.secondaryMin > 0) {
        const def = entry.largeType ? largeTypeDefOf(entry.largeType) : null;
        if (!def) out.push({ code: 'large_type', current: 0, required: 1, met: false });
        else {
            if (step.primaryMin > 0) itemRow(def.primary, step.primaryMin);
            if (step.secondaryMin > 0) itemRow(def.secondary, step.secondaryMin);
        }
    }
    return out;
}

/** 規則的失敗原因（CITY_DEV_REASON 中文）→ 畫面代碼 */
export function cityUpgradeCodeOf(reason: string): CityUpgradeFailCode {
    if (reason === CITY_DEV_REASON.capital) return 'max_tier';
    if (reason === CITY_DEV_REASON.exp) return 'exp';
    if (reason === CITY_DEV_REASON.item) return 'item';
    return 'large_type_not_chosen';
}

/** 玩家按下才升一階；失敗時回傳原狀態。不降級 */
export function applyCityUpgrade(state: CityDevState, cityId: string, fallback: CityDevEntry, items: CityItemValuesIn, largeType?: CityLargeType): CityUpgradeOutcome {
    const entry = cityDevEntryOf(state, cityId, fallback);
    const check = checkCityUpgrade(entry, items, largeType);
    if (!check.ok) return { result: { ok: false, reason: check.reason }, state };
    const next: CityDevEntry = { scale: check.scale, exp: entry.exp - check.spent, largeType: check.largeType };
    return { result: { ok: true, scale: check.scale, largeType: check.largeType }, state: withEntry(state, cityId, next) };
}

/** 敵方（沒有玩家）的城：經驗夠且產業值夠就自動升一階；大城類型取主產業值最高且達標者 */
export function enemyAutoUpgrade(state: CityDevState, cityId: string, fallback: CityDevEntry, items: CityItemValuesIn): CityUpgradeOutcome {
    const entry = cityDevEntryOf(state, cityId, fallback);
    const step = stepOf(entry.scale);
    if (!step) return { result: { ok: false, reason: CITY_DEV_REASON.capital }, state };
    let pick: CityLargeType | undefined;
    if (step.largeType) {
        let bestValue = -1;
        for (const id of LARGE_TYPE_ORDER) {
            const def = largeTypeDefOf(id);
            if (!def || itemOf(items, def.primary) < def.middleMin) continue;
            if (itemOf(items, def.primary) > bestValue) { pick = id; bestValue = itemOf(items, def.primary); }
        }
        if (!pick) return { result: { ok: false, reason: CITY_DEV_REASON.item }, state };
    }
    return applyCityUpgrade(state, cityId, fallback, items, pick);
}

/** 生活技能練習 → 城市活動（只看 skill id 與明確指定的活動；不認得的 skill 落到 life_skill） */
const SKILL_ACTIVITY: Readonly<Record<string, string>> = {
    fishing: 'fishing', smithing: 'smithing', hunting: 'hunting', music_tea: 'music_tea', ferrying: 'ferrying', herbal: 'herbal',
    tea_roast: 'tea_roast', weaving: 'weaving', pottery: 'pottery', carpentry: 'carpentry', wrestling: 'wrestling',
};

/**
 * 技能練習要記到哪個城市活動：explicit（呼叫端明講，例如烹飪、說書、擺攤）優先，否則用 skill id 對照，最後落到 life_skill。
 * 回傳活動 id 與它的 actor；活動不存在時 actor 為 general（recordActivity 會拒收）。
 */
export function lifeCityActivityOf(skillId: string, explicit?: string): { readonly activityId: string; readonly actor: CityActorKind } {
    const activityId = explicit ?? SKILL_ACTIVITY[skillId] ?? 'life_skill';
    const def = CITY_DEV_TUNING.activities.find((a) => a.id === activityId);
    return { activityId, actor: def?.actor ?? 'general' };
}

/** 城況或經驗頁用的規模名（繁中） */
export function scaleNameOf(scale: CityScale): string {
    return CITY_DEV_TUNING.scaleNames[scale];
}

/** 各規模開放的官職數（殘破小鎮 1＝太守 已定案；其餘規模暫定）；不改 officialPostsOfCity */
export function postCountOfScale(scale: CityScale): number {
    return CITY_DEV_TUNING.postCountByScale[scale];
}

/** 組畫面用的 CityExpView（純資料；字串已是繁中） */
export function buildCityExpView(
    cityId: string,
    cityName: string,
    entry: CityDevEntry,
    items: CityItemValuesIn,
    lastSeason: readonly CityExpSource[],
    pickedType?: CityLargeType,
): CityExpView {
    const next = nextScaleOf(entry.scale);
    const step = stepOf(entry.scale);
    const have = entry.exp;
    const needExp = step ? step.exp : 0;
    const expItem: CityUpgradeItem = { id: 'exp', label: '城市經驗', need: needExp, have, met: have >= needExp };
    const itemRows: CityUpgradeItem[] = [expItem];
    const largeOptions: { id: CityLargeType; label: string; selectable: boolean; conditions: { item: 'exp' | CityItemId; label: string; have: number; need: number; met: boolean }[] }[] = [];
    const gains: CityUpgradeGain[] = [];
    if (step && next) {
        const from = String(postCountOfScale(entry.scale));
        const to = String(postCountOfScale(next));
        gains.push({ id: 'officers', label: '官職格', from, to });
        // 只列現行真的會變的：官職格與稱號。人口、金糧、兵力上限、特產、類型效果都不因升級改變，不列
        gains.push({ id: 'title', label: '稱號', from: scaleNameOf(entry.scale), to: scaleNameOf(next) });
    }
    if (step && step.largeType) {
        // 大城類型由玩家選；列出全部六類，每項條件附現值與目標，達標才可選（selectable）
        for (const id of LARGE_TYPE_ORDER) {
            const def = largeTypeDefOf(id);
            if (!def) continue;
            const v = itemOf(items, def.primary);
            const conditions: { item: 'exp' | CityItemId; label: string; have: number; need: number; met: boolean }[] = [
                { item: 'exp', label: '城市經驗', have, need: needExp, met: have >= needExp },
                { item: def.primary, label: ITEM_LABEL[def.primary], have: v, need: def.middleMin, met: v >= def.middleMin },
            ];
            largeOptions.push({ id, label: def.label, selectable: conditions.every((c) => c.met), conditions });
        }
        const def = pickedType ? largeTypeDefOf(pickedType) : null;
        if (def) {
            itemRows.push({ id: def.primary, label: ITEM_LABEL[def.primary], need: def.middleMin, have: itemOf(items, def.primary), met: itemOf(items, def.primary) >= def.middleMin });
        }
    } else if (step && (step.primaryMin > 0 || step.secondaryMin > 0)) {
        const def = entry.largeType ? largeTypeDefOf(entry.largeType) : null;
        if (def) {
            itemRows.push({ id: def.primary, label: ITEM_LABEL[def.primary], need: step.primaryMin, have: itemOf(items, def.primary), met: itemOf(items, def.primary) >= step.primaryMin });
            itemRows.push({ id: def.secondary, label: ITEM_LABEL[def.secondary], need: step.secondaryMin, have: itemOf(items, def.secondary), met: itemOf(items, def.secondary) >= step.secondaryMin });
        }
    }
    const check = checkCityUpgrade(entry, items, pickedType);
    return {
        cityId,
        cityName,
        currentTier: { id: entry.scale, name: scaleNameOf(entry.scale) },
        nextTier: next ? { id: next, name: scaleNameOf(next) } : null,
        exp: { have, need: needExp },
        lastSeason,
        items: itemRows,
        gains,
        largeTypeOptions: largeOptions,
        canUpgrade: check.ok,
    };
}

const SCALE_CODE: Readonly<Record<CityScale, string>> = { ruined: 'r', small: 's', middle: 'm', large: 'l', capital: 'c' };
const LARGE_CODE: Readonly<Record<CityLargeType, string>> = { commerce: 'c', industry: 'i', farm: 'f', fishery: 'h', culture: 'u', garrison: 'g' };
const CODE_SCALE: Readonly<Record<string, CityScale>> = { r: 'ruined', s: 'small', m: 'middle', l: 'large', c: 'capital' };
const CODE_LARGE: Readonly<Record<string, CityLargeType>> = { c: 'commerce', i: 'industry', f: 'farm', h: 'fishery', u: 'culture', g: 'garrison' };
const CITY_ID_RE = /^[a-z][a-z0-9_]{0,31}$/;

/**
 * 存檔字串：`cityId,scale,exp,large` 以 `;` 串接，依 cityId 排序。large 是 1 字母或 `-`。
 * 空城表編成空字串（代表「有存檔、沒有城資料」）。
 */
export function encodeCityDev(state: CityDevState): string {
    const ids = Object.keys(state).filter((id) => CITY_ID_RE.test(id)).sort();
    const parts: string[] = [];
    for (const id of ids) {
        const e = state[id];
        const exp = Math.max(0, Math.min(MAX_EXP, Math.floor(e.exp)));
        const lt = e.largeType ? LARGE_CODE[e.largeType] : '-';
        parts.push(`${id},${SCALE_CODE[e.scale]},${exp},${lt}`);
    }
    return parts.join(';');
}

/**
 * 同季計數器的存檔段（以 `@` 開頭，舊版解碼時因不是城格式而略過）：
 * `@<季>/<人表>/<城>~<城>…`；人表是本段用到的人名（轉義後、逗號分隔）；每城是 `~城id` 後接若干群，
 * 每群是 `.活動編號=本季已計經驗`，後接 `+人序:次數`（同人遞減用）。城 id 只寫一次。
 * 活動編號是資料裡的 code（固定），不是陣列位置。整群丟棄（不會只剩一半），超過預算時從後面的群開始丟。
 */
const COUNTER_SEG = '@';
const COUNTER_PERSON_MAX = 40;
const COUNTER_GROUP_RE = /^(\d{1,3})=(\d{1,6})((?:\+\d{1,3}:\d{1,3})*)$/;

function counterTok(s: string): string {
    return encodeURIComponent(s).replace(/[.~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function counterTokBack(s: string): string | null {
    if (s.length > COUNTER_PERSON_MAX * 3) return null;
    try { return decodeURIComponent(s); } catch { return null; }
}

type CounterGroup = { readonly cityId: string; readonly act: ActivityDef; cap: number; people: { id: string; n: number }[] };

/** 計數器段（只含 homeId 這座城）；budget 是可用字數上限（超過就丟後面的群）。acts 是活動表 */
function encodeCounters(counters: CityDevCounters, budget: number, acts: readonly ActivityDef[], homeId: string): string {
    if (!Number.isInteger(counters.season) || counters.season < 0) return '';
    const byId = new Map(acts.map((a) => [a.id, a] as const));
    const groups = new Map<string, CounterGroup>();
    for (const key of Object.keys(counters.used)) {
        const n = counters.used[key];
        if (!Number.isInteger(n) || n <= 0 || n > MAX_EXP) continue;
        const f = key.split('|');
        const cityId = f[0];
        const act = byId.get(f[f.length - 1]);
        if (!act || cityId !== homeId || !CITY_ID_RE.test(cityId)) continue;
        const gk = `${cityId}|${act.id}`;
        let g = groups.get(gk);
        if (!g) { g = { cityId, act, cap: 0, people: [] }; groups.set(gk, g); }
        if (f.length === 2) { g.cap = n; continue; }
        const person = f.slice(2, f.length - 1).join('|');
        if (person.length > COUNTER_PERSON_MAX || n > 999) continue;
        g.people.push({ id: person, n });
    }
    const list = Array.from(groups.values())
        .filter((g) => g.cap > 0)
        .sort((a, b) => (a.cityId === b.cityId ? a.act.code - b.act.code : a.cityId < b.cityId ? -1 : 1));
    const build = (gs: readonly CounterGroup[]): string => {
        const persons: string[] = [];
        const idx = new Map<string, number>();
        let body = '';
        let curCity: string | null = null;
        for (const g of gs) {
            if (g.cityId !== curCity) { body += `~${g.cityId}`; curCity = g.cityId; }
            const pieces = g.people.map((pp) => {
                let i = idx.get(pp.id);
                if (i === undefined) { i = persons.length; idx.set(pp.id, i); persons.push(pp.id); }
                return `+${i}:${pp.n}`;
            });
            body += `.${g.act.code}=${g.cap}${pieces.join('')}`;
        }
        return `${COUNTER_SEG}${counters.season}/${persons.map(counterTok).join(',')}/${body}`;
    };
    let kept = list;
    let seg = build(kept);
    while (kept.length > 0 && seg.length > budget) { kept = kept.slice(0, -1); seg = build(kept); }
    return kept.length === 0 ? '' : seg;
}

function decodeCounters(seg: string, acts: readonly ActivityDef[]): CityDevCounters {
    const f = seg.split('/');
    const m = /^@(\d{1,7})$/.exec(f[0] ?? '');
    if (!m || f.length < 3) return emptyCityDevCounters();
    const persons = f[1] === '' ? [] : f[1].split(',').map(counterTokBack);
    if (persons.some((x) => x === null)) return emptyCityDevCounters();
    const byCode = new Map(acts.map((a) => [a.code, a] as const));
    const used: Record<string, number> = {};
    for (const city of f.slice(2).join('/').split('~')) {
        if (city === '') continue;
        const [cityId, ...grps] = city.split('.');
        if (!CITY_ID_RE.test(cityId)) continue;
        for (const grp of grps) {
            const g = COUNTER_GROUP_RE.exec(grp);
            if (!g) continue;
            const act = byCode.get(Number(g[1]));
            if (!act) continue;
            used[`${cityId}|${act.id}`] = parseInt(g[2], 10);
            for (const piece of g[3].split('+').slice(1)) {
                const [pi, times] = piece.split(':');
                const person = persons[Number(pi)];
                if (person === undefined || person === null) continue;
                used[`${cityId}|${act.actor}|${person}|${act.id}`] = parseInt(times, 10);
            }
        }
    }
    return { season: parseInt(m[1], 10), used };
}

/**
 * 存檔字串（城資料＋同季計數器）：城段如 encodeCityDev；有計數器時多一段 `@<季>…`。
 * 計數器只寫玩家根據地（homeId）的：其他城的經驗只在季末一次算完（cityDevSeasonEnd），不需要跨讀檔的計數器。
 * acts 預設為資料活動表
 */
export function encodeCityDevFull(state: CityDevState, counters: CityDevCounters, homeId: string, acts: readonly ActivityDef[] = CITY_DEV_TUNING.activities): string {
    const body = encodeCityDev(state);
    const budget = CITY_DEV_MAX_CHARS - body.length - (body === '' ? 0 : 1);
    const seg = encodeCounters(counters, budget, acts, homeId);
    if (seg === '') return body;
    return body === '' ? seg : `${body};${seg}`;
}

/** 讀存檔字串（城資料＋同季計數器）；舊格式（沒有 `@` 段）計數器為空。acts 預設為資料活動表 */
export function decodeCityDevFull(raw: unknown, acts: readonly ActivityDef[] = CITY_DEV_TUNING.activities): { readonly state: CityDevState; readonly counters: CityDevCounters } {
    const state = decodeCityDev(raw);
    if (typeof raw !== 'string' || raw.length > CITY_DEV_MAX_CHARS) return { state, counters: emptyCityDevCounters() };
    const seg = raw.split(';').find((p) => p.startsWith(COUNTER_SEG));
    return { state, counters: seg === undefined ? emptyCityDevCounters() : decodeCounters(seg, acts) };
}

/** 讀存檔字串：缺欄、型別不對、超長、格式壞的都當預設（不丟整份存檔；壞的那一筆丟掉） */
export function decodeCityDev(raw: unknown): CityDevState {
    if (typeof raw !== 'string' || raw.length > CITY_DEV_MAX_CHARS) return {};
    const out: Record<string, CityDevEntry> = {};
    if (raw.length === 0) return out;
    for (const part of raw.split(';')) {
        if (part.startsWith(COUNTER_SEG)) continue;
        const f = part.split(',');
        if (f.length !== 4 || !CITY_ID_RE.test(f[0]) || !Object.prototype.hasOwnProperty.call(CODE_SCALE, f[1])) continue;
        if (!/^\d{1,6}$/.test(f[2])) continue;
        const scale = CODE_SCALE[f[1]];
        const large = f[3] === '-' ? null : Object.prototype.hasOwnProperty.call(CODE_LARGE, f[3]) ? CODE_LARGE[f[3]] : undefined;
        if (large === undefined) continue;
        if ((scale === 'large' || scale === 'capital') !== (large !== null)) continue;
        if (Object.prototype.hasOwnProperty.call(out, f[0])) continue;
        out[f[0]] = { scale, exp: Math.min(MAX_EXP, parseInt(f[2], 10)), largeType: large };
    }
    return out;
}

export { ITEM_LABEL as CITY_DEV_ITEM_LABEL, SCALE_ORDER as CITY_DEV_SCALE_ORDER, LARGE_TYPE_ORDER as CITY_DEV_LARGE_TYPE_ORDER };

/** 大廳「可以升級」小卡要的資料（GameSession.cityUpgradePrompt） */
export interface CityUpgradePrompt {
    readonly cityId: string;
    readonly nextTier: { readonly id: string; readonly name: string };
    /** 這一步要先選大城類型 */
    readonly chooseType: boolean;
}
