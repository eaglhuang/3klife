/**
 * CityTribute — 各城每季上繳（純函式）。只有預覽版網址帶 ?cityTribute=1 才生效；數值在 season-grain-harvest.provisional.json 的 cityTribute（暫定）。
 *
 * 每城各算各的：城級（garrison tier）、首都、特產、地形；被圍那一季不上繳；開局後才打下來的城兩季內少收；沒有太守的城少收。
 * 人口、民心、太守都沒有逐城資料，缺的一律乘 1（見 CITY_TRIBUTE_MISSING）。
 * 同一支函式算三件事：本季實收、上季（比較用）、下季預估；總表 = 各城加總 = 府庫實際入帳（糧倉滿時溢出的糧不入庫，另列）。
 */
import data from '../../../resources/data/season-grain-harvest.provisional.json';
import cityProfiles from '../../../resources/data/city-profiles.provisional.json';
import cityGarrison from '../../../resources/data/city-garrison-grain.provisional.json';
import worldGeo from '../../../resources/data/world-geo.v1.json';
import { startCityOwners } from '../world/WorldCityOwnerCode';
import type { WorldWar } from '../../shared/lords/WorldTruth';
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import { previewSearch } from './PreviewUrl';

/** 逐城資料沒有的欄位（列給企劃看；計算時一律乘 1） */
export const CITY_TRIBUTE_MISSING: readonly string[] = ['人口（只有太守府一份，無逐城值）', '民心（同上）', '太守（只有太守府一份，無逐城值；hasGovernor 未給時乘 1）'];

export interface CityTributePreset {
    readonly label: string;
    readonly gold: Readonly<Record<string, number>>;
    readonly grain: Readonly<Record<string, number>>;
    readonly soldiers: Readonly<Record<string, number>>;
    readonly capitalMul: number;
    readonly specialtyGoldMul: number;
    readonly farmingGrainMul: number;
    readonly smithingSoldierMul: number;
    readonly terrainMul: Readonly<Record<string, number>>;
    /** 兩季內易主（本季或上一季打下來）乘數 */
    readonly recentCaptureMul: number;
    /** 沒有太守（hasGovernor === false）乘數（1＝由當地官吏代管，收成普通） */
    readonly noGovernorMul: number;
    /** 治所三城以外的城：金、糧折減（兵不折）；每季至少 1，所以每多一城總數一定上升 */
    readonly farGoldMul: number;
    readonly farGrainMul: number;
    /** 季別權重（暫定）：春收黃金稅最多、秋收軍糧最多；夏冬只有小額商稅 */
    readonly seasonGold: Readonly<Record<string, number>>;
    readonly seasonGrain: Readonly<Record<string, number>>;
}

/** 季序 1～4 → 季名（與 GameClock.currentSeason 相同：1 春、2 夏、3 秋、4 冬） */
export const CITY_TRIBUTE_SEASON_NAMES: readonly string[] = ['spring', 'summer', 'autumn', 'winter'];
const SEASON_ZH: readonly string[] = ['春', '夏', '秋', '冬'];

/** 下一季（季序 1～4，跨年回到 1） */
export function nextSeasonOfYear(seasonOfYear: number): number {
    return (((seasonOfYear % 4) + 4) % 4) + 1;
}

/** 上一季（季序 1～4，跨年回到 4） */
export function previousSeasonOfYear(seasonOfYear: number): number {
    return (((seasonOfYear - 2) % 4) + 4) % 4 + 1;
}

export interface CityTributeTuning {
    readonly note: string;
    readonly defaultPreset: string;
    readonly presets: Readonly<Record<string, CityTributePreset>>;
}

export const CITY_TRIBUTE_TUNING = data.cityTribute as unknown as CityTributeTuning;

/** 全額上繳的城數（治所三城＝擴張順序前三座） */
export const CITY_TRIBUTE_HOME_COUNT = 3;

/** 擴張順序：開局自己的城在前，其餘照離最近一座開局城的距離由近到遠（world-geo 經緯度） */
export function cityTributeExpansionOrder(seat: string): string[] {
    const owners = startCityOwners(seat);
    const geo = worldGeo.cities.map((c) => ({ id: c.id, lon: c.lon, lat: c.lat }));
    const start = geo.filter((c) => owners[c.id] === 'player');
    const distance = (c: { lon: number; lat: number }): number => start.reduce((best, s) => Math.min(best,
        Math.hypot((c.lon - s.lon) * Math.cos((s.lat * Math.PI) / 180), c.lat - s.lat)), Number.POSITIVE_INFINITY);
    const rest = geo.filter((c) => owners[c.id] !== 'player').map((c) => ({ id: c.id, d: distance(c) }));
    rest.sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1));
    return start.map((c) => c.id).concat(rest.map((c) => c.id));
}

/** 「規模值」：逐城沒有人口、民心資料，先用城級×地形×特產推一個固定值，只供顯示（暫定） */
export function cityTributeScaleOf(city: CityTributeCity, preset: CityTributePreset = cityTributePreset()): number {
    const base = (data.cityTribute as unknown as { scaleByTier: Record<string, number> }).scaleByTier;
    return Math.round((base[city.tier] ?? base.small) * (preset.terrainMul[city.terrainSkin] ?? 1) * (1 + 0.1 * city.specialties.length));
}

export function cityTributePreset(name: string = CITY_TRIBUTE_TUNING.defaultPreset, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): CityTributePreset {
    return tuning.presets[name] ?? tuning.presets[tuning.defaultPreset];
}

export function cityTributeFlagged(search: string = previewSearch()): boolean {
    return /[?&]cityTribute=1(&|$)/.test(search);
}

/** 算一城要的欄位（逐城資料；hasGovernor 沒有資料時不給） */
export interface CityTributeCity {
    readonly cityId: string;
    readonly tier: string;
    readonly capital: boolean;
    readonly specialties: readonly string[];
    readonly terrainSkin: string;
    readonly hasGovernor?: boolean;
    /** 不在治所三城內：金、糧上繳折減 */
    readonly far?: boolean;
}

/** 城 id → 逐城資料（來自 city-profiles 與 city-garrison-grain）；查不到的城給保守的小城預設 */
export function cityTributeCatalog(seat?: string): Map<string, CityTributeCity> {
    const home = seat === undefined ? null : new Set<string>(cityTributeExpansionOrder(seat).slice(0, CITY_TRIBUTE_HOME_COUNT));
    const garrison = new Map<string, { tier: string; capital: boolean }>();
    for (const g of cityGarrison.cities) garrison.set(g.cityId, { tier: g.tier, capital: g.capital === true });
    const out = new Map<string, CityTributeCity>();
    for (const c of cityProfiles.cities) {
        const g = garrison.get(c.cityId);
        out.set(c.cityId, { cityId: c.cityId, tier: g?.tier ?? 'small', capital: g?.capital ?? false, specialties: c.specialties, terrainSkin: c.terrainSkin, far: home !== null && !home.has(c.cityId) });
    }
    return out;
}

export function cityTributeCityOf(cityId: string, catalog: ReadonlyMap<string, CityTributeCity> = cityTributeCatalog()): CityTributeCity {
    return catalog.get(cityId) ?? { cityId, tier: 'small', capital: false, specialties: [], terrainSkin: '' };
}

export type CityTributeReason = 'besieged' | 'recentCapture' | 'noGovernor' | 'farFromSeat';

export interface CityTributeRow {
    readonly cityId: string;
    readonly gold: number;
    readonly grain: number;
    readonly soldiers: number;
    readonly besieged: boolean;
    /** 此季有效的減免原因（被圍時只有 besieged） */
    readonly reasons: readonly CityTributeReason[];
}

export interface CityTributeSeason {
    /** 戰事用的季序（絕對季數；GameSession 傳入 totalSeasonsElapsed） */
    readonly season: number;
    /** 這一季在一年中的季序 1～4（1 春、2 夏、3 秋、4 冬）；決定季別權重 */
    readonly seasonOfYear: number;
    readonly rows: readonly CityTributeRow[];
    /** 有上繳的城數 */
    readonly cities: number;
    /** 被圍沒上繳的城數 */
    readonly besieged: number;
    readonly gold: number;
    readonly grain: number;
    readonly soldiers: number;
}

/** 這一季這城是否被圍：玩家是守方、仍在進行（或本季才結束的戰事還沒結）、已開打 */
function isBesieged(w: WorldWar, cityId: string, season: number): boolean {
    if (w.defenderId !== PLAYER_LORD_ID || w.cityId !== cityId || w.startSeason > season) return false;
    return w.outcome === undefined || (w.endSeason ?? w.startSeason) > season;
}

/** 玩家打下這城的季（最近一次）；沒有則 null */
function playerCaptureSeasonOf(wars: readonly WorldWar[], cityId: string, season: number): number | null {
    let best: number | null = null;
    for (const w of wars) {
        if (w.attackerId !== PLAYER_LORD_ID || w.outcome !== 'captured' || w.cityId !== cityId) continue;
        const k = w.endSeason ?? w.startSeason;
        if (k <= season && (best === null || k > best)) best = k;
    }
    return best;
}

function scaled(base: number, factors: readonly number[]): number {
    let v = base;
    for (const f of factors) v *= f;
    return Math.floor(v + 1e-9);
}

/** 遠城運送折減：至少 1，避免打下城卻一點也不增加 */
function hauled(value: number, mul: number | null): number {
    return mul === null ? value : Math.max(1, Math.floor(value * mul + 1e-9));
}

/** 一城這一季的上繳（純函式；不看存檔） */
export function cityTributeRowOf(city: CityTributeCity, wars: readonly WorldWar[], season: number, preset: CityTributePreset, seasonOfYear: number = defaultSeasonOfYear(season)): CityTributeRow {
    if (wars.some((w) => isBesieged(w, city.cityId, season))) {
        return { cityId: city.cityId, gold: 0, grain: 0, soldiers: 0, besieged: true, reasons: ['besieged'] };
    }
    const reasons: CityTributeReason[] = [];
    const capture = playerCaptureSeasonOf(wars, city.cityId, season);
    const recent = capture !== null && season - capture < 2;
    if (recent) reasons.push('recentCapture');
    if (city.hasGovernor === false) reasons.push('noGovernor');
    if (city.far) reasons.push('farFromSeat');
    const terrain = preset.terrainMul[city.terrainSkin] ?? 1;
    const cap = city.capital ? preset.capitalMul : 1;
    const hasSpec = city.specialties.length > 0;
    const farming = city.specialties.indexOf('good_farming') >= 0;
    const smithing = city.specialties.indexOf('good_smithing') >= 0;
    const shared = [cap, terrain, recent ? preset.recentCaptureMul : 1, city.hasGovernor === false ? preset.noGovernorMul : 1];
    const name = CITY_TRIBUTE_SEASON_NAMES[seasonOfYear - 1] ?? 'spring';
    return {
        cityId: city.cityId,
        gold: hauled(scaled(preset.gold[city.tier] ?? 0, [...shared, hasSpec ? preset.specialtyGoldMul : 1, preset.seasonGold[name] ?? 1]), city.far ? preset.farGoldMul : null),
        grain: hauled(scaled(preset.grain[city.tier] ?? 0, [...shared, farming ? preset.farmingGrainMul : 1, preset.seasonGrain[name] ?? 1]), city.far ? preset.farGrainMul : null),
        soldiers: scaled(preset.soldiers[city.tier] ?? 0, [...shared, smithing ? preset.smithingSoldierMul : 1]),
        besieged: false,
        reasons,
    };
}

/** 沒有明講季序時：絕對季數 0 為春（與 GameClock 初始狀態一致） */
export function defaultSeasonOfYear(season: number): number {
    return (((season % 4) + 4) % 4) + 1;
}

/** 某季全部城的上繳（實收或預估的同一支計算） */
export function cityTributeSeasonOf(cities: readonly CityTributeCity[], wars: readonly WorldWar[], season: number, preset: CityTributePreset = cityTributePreset(), seasonOfYear: number = defaultSeasonOfYear(season)): CityTributeSeason {
    const rows = cities.map((c) => cityTributeRowOf(c, wars, season, preset, seasonOfYear));
    const paying = rows.filter((r) => !r.besieged);
    return {
        season,
        seasonOfYear,
        rows,
        cities: paying.length,
        besieged: rows.length - paying.length,
        gold: rows.reduce((s, r) => s + r.gold, 0),
        grain: rows.reduce((s, r) => s + r.grain, 0),
        soldiers: rows.reduce((s, r) => s + r.soldiers, 0),
    };
}

/**
 * 上季的城表：目前的城，去掉本季才打下的，加回本季才失守的（只能從戰事紀錄還原；
 * 其他事件造成的易主還原不了，比較值會有誤差，見報告）。
 */
export function cityTributePreviousCities(cities: readonly CityTributeCity[], wars: readonly WorldWar[], season: number, catalog: ReadonlyMap<string, CityTributeCity>): CityTributeCity[] {
    const ids = new Set<string>(cities.map((c) => c.cityId));
    for (const w of wars) {
        if (w.outcome !== 'captured' || (w.endSeason ?? w.startSeason) !== season) continue;
        if (w.attackerId === PLAYER_LORD_ID) ids.delete(w.cityId);
        if (w.defenderId === PLAYER_LORD_ID) ids.add(w.cityId);
    }
    const byId = new Map<string, CityTributeCity>(cities.map((c) => [c.cityId, c]));
    return Array.from(ids).map((id) => byId.get(id) ?? cityTributeCityOf(id, catalog));
}

export interface CityTributeOutlook {
    readonly actual: CityTributeSeason;
    readonly lastSeason: CityTributeSeason;
    readonly forecast: CityTributeSeason;
}

/** 本季實收、上季、下季預估（預估假設沒有新的戰事與易主） */
export function cityTributeOutlookOf(cities: readonly CityTributeCity[], wars: readonly WorldWar[], season: number, preset: CityTributePreset = cityTributePreset(), catalog: ReadonlyMap<string, CityTributeCity> = cityTributeCatalog(), seasonOfYear: number = defaultSeasonOfYear(season)): CityTributeOutlook {
    return {
        actual: cityTributeSeasonOf(cities, wars, season, preset, seasonOfYear),
        lastSeason: cityTributeSeasonOf(cityTributePreviousCities(cities, wars, season, catalog), wars, season - 1, preset, previousSeasonOfYear(seasonOfYear)),
        forecast: cityTributeSeasonOf(cities, wars, season + 1, preset, nextSeasonOfYear(seasonOfYear)),
    };
}

/** 季末入帳時的快照（各城總表用）：本季實收、上季、下季預估，加上實際入庫的那一行 */
export interface CityTributeSnapshot {
    readonly season: number;
    readonly outlook: CityTributeOutlook;
    readonly line: CityTributeLine;
}

export type TributeArrow = 'up' | 'down' | 'flat';

export interface CityTributeDelta {
    readonly value: number;
    readonly diff: number;
    readonly arrow: TributeArrow;
}

/** 比較一個數值與上季：箭頭與差額 */
export function cityTributeDeltaOf(now: number, last: number): CityTributeDelta {
    const diff = now - last;
    return { value: now, diff, arrow: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat' };
}

/** 季報與領地頁共用的「實收」行數：金、糧、可招兵 */
export interface CityTributeLine {
    /** 有上繳的城數 */
    readonly cities: number;
    /** 被圍沒上繳的城數 */
    readonly besieged: number;
    /** 實際入糧倉的糧（扣掉糧倉溢出） */
    readonly food: number;
    readonly gold: number;
    /** 可招兵（只顯示，不直接加兵） */
    readonly soldiers?: number;
    /** 糧倉滿溢出、沒入庫的糧 */
    readonly grainOverflow?: number;
}

/** 這一季入府庫的上繳（扣糧倉上限）；糧倉滿時溢出的糧列在 grainOverflow */
export function cityTributeLineOf(season: CityTributeSeason, food: number, foodCap: number): CityTributeLine {
    const added = Math.max(0, Math.min(foodCap, food + season.grain) - food);
    return { cities: season.cities, besieged: season.besieged, food: added, gold: season.gold, soldiers: season.soldiers, grainOverflow: season.grain - added };
}

/** 玩家出征打下城的那幾家（搶先得手：他們本季不向玩家宣戰） */
export function preemptedLords(wars: readonly WorldWar[], season: number): string[] {
    return wars.filter((w) => w.attackerId === PLAYER_LORD_ID && w.outcome === 'captured' && w.startSeason === season).map((w) => w.defenderId);
}

const REASON_TEXT: Readonly<Record<CityTributeReason, [string, string]>> = {
    besieged: ['ui.payroll.city_besieged_reason', '被圍，本季不上繳'],
    recentCapture: ['ui.payroll.city_recent_capture_reason', '兩季內易主，只收一半'],
    noGovernor: ['ui.payroll.city_no_governor_reason', '由當地官吏代管，收成普通'],
    farFromSeat: ['ui.payroll.city_far_reason', '離治所遠，運送耗去大半'],
};

/** 減免原因的一行說明（zhTW） */
export function cityTributeReasonLine(reason: CityTributeReason, tr: (key: string, zhTW: string, ...args: string[]) => string): string {
    const [key, zh] = REASON_TEXT[reason];
    return tr(key, zh);
}

/** 季報「本季行動」的上繳行；沒開或沒有城回空 */
export function cityTributeReportLines(tribute: CityTributeLine | undefined, tr: (key: string, zhTW: string, ...args: string[]) => string): string[] {
    if (!tribute || (tribute.cities === 0 && tribute.besieged === 0)) return [];
    return [
        tr('ui.payroll.city_tribute', '各城上繳（{0} 城）：軍糧 {1}、府庫黃金 {2}', String(tribute.cities), String(tribute.food), String(tribute.gold)),
        ...(tribute.besieged > 0 ? [tr('ui.payroll.city_besieged', '{0} 座城被圍，本季沒有上繳', String(tribute.besieged))] : []),
        ...(tribute.grainOverflow && tribute.grainOverflow > 0 ? [tr('ui.payroll.city_grain_overflow', '糧倉已滿，{0} 糧溢出未入庫', String(tribute.grainOverflow))] : []),
    ];
}

/** 下季預估的一行（含季名；預估假設沒有天災、沒有新的戰事與易主）；zhTW 為「若無天災」 */
export function cityTributeForecastLine(forecast: CityTributeSeason, tr: (key: string, zhTW: string, ...args: string[]) => string): string {
    const zh = SEASON_ZH[forecast.seasonOfYear - 1] ?? '';
    return tr('ui.payroll.city_forecast', '下季（{0}）若無天災，各城預估上繳：軍糧 {1}、府庫黃金 {2}', zh, String(forecast.grain), String(forecast.gold));
}
