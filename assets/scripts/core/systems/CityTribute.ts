/**
 * CityTribute — 各城每季上繳（純函式）。只有預覽版網址帶 ?cityTribute=1 才生效；係數在 season-grain-harvest.provisional.json 的 cityTribute（暫定）。
 *
 * 每城分開算（使用者定案）：金主看人口、商業、建設；糧主看人口、土地肥沃度、建設；夏冬黃金只看該城商業值。再乘官員、季節、天災（官員與天災未實裝＝1）。
 * 逐城起始值在 city-attributes.provisional.json（靜態、不進存檔）；都市等階由人口、建設、商業算出；治所另吃太守府現有的等級、人口、本季商業任務。被圍不上繳、兩季內易主減收。
 * 同一支函式算三件事：本季實收、上季（比較用）、下季預估；總表 = 各城加總 = 府庫實際入帳（糧倉滿時溢出的糧不入庫，另列）。
 */
import data from '../../../resources/data/season-grain-harvest.provisional.json';
import cityProfiles from '../../../resources/data/city-profiles.provisional.json';
import cityGarrison from '../../../resources/data/city-garrison-grain.provisional.json';
import cityAttributes from '../../../resources/data/city-attributes.provisional.json';
import worldGeo from '../../../resources/data/world-geo.v1.json';
import { v66On } from './V66Switches';
import { startCityOwners } from '../world/WorldCityOwnerCode';
import type { WorldWar } from '../../shared/lords/WorldTruth';
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import { previewSearch } from './PreviewUrl';

/** 還沒實裝、公式先留乘數 1 的項目 */
export const CITY_TRIBUTE_MISSING: readonly string[] = ['官員（太守加成未實裝，乘 1）', '天災（未實裝，乘 1）', '逐城民心（只有太守府一份）'];

export interface CityTributeTuning {
    readonly note: string;
    /** 人口點數（0～100）× 此值 ＝ 人口 */
    readonly peoplePerPoint: number;
    /** 治所做了本季內政「商業」時加的商業值 */
    readonly commerceTaskBoost: number;
    /** 太守府每升一級，治所加的建設值 */
    readonly constructionPerHallLevel: number;
    /** 漁業、畜牧打獵併入糧的權重；餐飲、工具產業併入金的權重 */
    readonly sideGrainWeight: number;
    readonly sideGoldWeight: number;
    /** 治安低於此值收入打折：乘 securityFloor＋治安/100 */
    readonly securityFullAt: number;
    readonly securityFloor: number;
    readonly tierWeights: { readonly population: number; readonly construction: number; readonly commerce: number };
    readonly tierThresholds: readonly number[];
    /** 春秋黃金＝人口（萬）×金值×建設係數×季別權重；夏冬黃金＝金值×commerceTaxPerPoint */
    readonly seasonGold: Readonly<Record<string, number>>;
    readonly commerceTaxPerPoint: number;
    readonly seasonGrain: Readonly<Record<string, number>>;
    readonly soldiersPerWan: number;
    readonly smithingSoldierMul: number;
    /** 兩季內易主（本季或上一季打下來）乘數 */
    readonly recentCaptureMul: number;
    /** 沒有太守（hasGovernor === false）乘數（1＝由當地官吏代管，收成普通） */
    readonly noGovernorMul: number;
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

export const CITY_TRIBUTE_TUNING = data.cityTribute as unknown as CityTributeTuning;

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

/** 城市系統總開關（正式開關，V66Switches 的 cityTribute；預設關，網址 ?cityTribute=1 開、=0 關）。全專案都走這一支，不直接讀網址。 */
export function cityTributeFlagged(search: string = previewSearch()): boolean {
    return v66On('cityTribute', search);
}

/** 算一城要的欄位（逐城資料；hasGovernor 沒有資料時不給） */
export interface CityTributeCity {
    readonly cityId: string;
    readonly tier: string;
    readonly capital: boolean;
    readonly specialties: readonly string[];
    readonly terrainSkin: string;
    readonly population: number;
    /** 以下皆 0～100（起始值暫定） */
    readonly commerce: number;
    /** 土地肥沃度 */
    readonly fertility: number;
    readonly construction: number;
    readonly security: number;
    readonly education: number;
    readonly tool: number;
    readonly fishing: number;
    readonly catering: number;
    readonly herding: number;
    /** commerce 裡由本季商業任務加的部分；上季比較與下季預估扣掉 */
    readonly commerceBoost?: number;
    readonly hasGovernor?: boolean;
    /** 官職收入乘數（金、糧）；缺省 1。由 OfficerPostSuggest.officialIncomeMulOf 算出，未接入 GameSession */
    readonly goldOfficerMul?: number;
    readonly grainOfficerMul?: number;
}

/** 治所吃得到的太守府現有狀態（都是既有存檔欄位） */
export interface CityTributeHome {
    readonly cityId: string;
    readonly territoryLevel: number;
    readonly population: number;
    /** 開局人口（現人口除以它＝治所人口成長倍率） */
    readonly basePopulation: number;
    /** 上一季做了內政「商業」 */
    readonly commerceDone: boolean;
}

const cap100 = (v: number): number => Math.max(0, Math.min(100, Math.round(v)));

type CityAttributeRow = Readonly<Record<'security' | 'commerce' | 'construction' | 'education' | 'population' | 'soil' | 'tool' | 'fishing' | 'catering' | 'herding', number>>;

const ATTRIBUTES = cityAttributes.cities as unknown as Readonly<Record<string, CityAttributeRow>>;

/** 沒有資料的城：保守的小城 */
const SMALL_CITY: CityAttributeRow = { security: 55, commerce: 30, construction: 30, education: 25, population: 25, soil: 55, tool: 30, fishing: 20, catering: 30, herding: 30 };

/** 城 id → 逐城資料（起始值表＋治所的太守府現況） */
export function cityTributeCatalog(home?: CityTributeHome, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): Map<string, CityTributeCity> {
    const garrison = new Map<string, { tier: string; capital: boolean }>();
    for (const g of cityGarrison.cities) garrison.set(g.cityId, { tier: g.tier, capital: g.capital === true });
    const out = new Map<string, CityTributeCity>();
    for (const c of cityProfiles.cities) {
        const a = ATTRIBUTES[c.cityId] ?? SMALL_CITY;
        const mine = home !== undefined && home.cityId === c.cityId ? home : undefined;
        const growth = mine ? mine.population / Math.max(1, mine.basePopulation) : 1;
        const boosted = cap100(a.commerce + (mine?.commerceDone ? tuning.commerceTaskBoost : 0));
        out.set(c.cityId, {
            cityId: c.cityId, tier: garrison.get(c.cityId)?.tier ?? 'small', capital: garrison.get(c.cityId)?.capital ?? false,
            specialties: c.specialties, terrainSkin: c.terrainSkin,
            population: Math.round(a.population * tuning.peoplePerPoint * growth),
            commerce: boosted,
            commerceBoost: boosted - a.commerce,
            fertility: a.soil,
            construction: cap100(a.construction + (mine ? tuning.constructionPerHallLevel * Math.max(0, mine.territoryLevel - 1) : 0)),
            security: a.security, education: a.education, tool: a.tool, fishing: a.fishing, catering: a.catering, herding: a.herding,
        });
    }
    return out;
}

/** 都市等階 1～5：由人口、建設、商業算出，不存 */
export function cityTributeTierOf(city: CityTributeCity, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): number {
    const w = tuning.tierWeights;
    const score = cap100(city.population / tuning.peoplePerPoint) * w.population + city.construction * w.construction + city.commerce * w.commerce;
    return 1 + tuning.tierThresholds.filter((t) => score >= t).length;
}

export function cityTributeCityOf(cityId: string, catalog: ReadonlyMap<string, CityTributeCity> = cityTributeCatalog()): CityTributeCity {
    return catalog.get(cityId) ?? {
        cityId, tier: 'small', capital: false, specialties: [], terrainSkin: '', population: SMALL_CITY.population * CITY_TRIBUTE_TUNING.peoplePerPoint,
        commerce: SMALL_CITY.commerce, fertility: SMALL_CITY.soil, construction: SMALL_CITY.construction, security: SMALL_CITY.security,
        education: SMALL_CITY.education, tool: SMALL_CITY.tool, fishing: SMALL_CITY.fishing, catering: SMALL_CITY.catering, herding: SMALL_CITY.herding,
    };
}

export type CityTributeReason = 'besieged' | 'recentCapture' | 'noGovernor' | 'commerce' | 'fertile' | 'populous' | 'built' | 'sparse' | 'barren' | 'fishery' | 'herds' | 'unsafe';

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

/** 一城的特色（給玩家看的原因句） */
function traitReasons(city: CityTributeCity, tuning: CityTributeTuning): CityTributeReason[] {
    const out: CityTributeReason[] = [];
    const people = city.population / tuning.peoplePerPoint;
    if (city.security < tuning.securityFullAt - 10) out.push('unsafe');
    if (city.commerce >= 65) out.push('commerce');
    if (city.fertility >= 80) out.push('fertile');
    if (city.fishing >= 70) out.push('fishery');
    if (city.herding >= 75) out.push('herds');
    if (people >= 75) out.push('populous');
    if (city.construction >= 70) out.push('built');
    if (people <= 25) out.push('sparse');
    if (city.fertility <= 45) out.push('barren');
    return out.slice(0, 2);
}

/** 一城這一季的上繳（純函式；不看存檔） */
export function cityTributeRowOf(city: CityTributeCity, wars: readonly WorldWar[], season: number, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING, seasonOfYear: number = defaultSeasonOfYear(season)): CityTributeRow {
    if (wars.some((w) => isBesieged(w, city.cityId, season))) {
        return { cityId: city.cityId, gold: 0, grain: 0, soldiers: 0, besieged: true, reasons: ['besieged'] };
    }
    const reasons: CityTributeReason[] = [];
    const capture = playerCaptureSeasonOf(wars, city.cityId, season);
    const recent = capture !== null && season - capture < 2;
    if (recent) reasons.push('recentCapture');
    if (city.hasGovernor === false) reasons.push('noGovernor');
    // 官員、天災：未實裝，乘 1（公式位置保留）
    const officer = 1;
    const disaster = 1;
    // 治安低收入打折（盜匪、商隊風險尚未實裝）
    const order = city.security >= tuning.securityFullAt ? 1 : tuning.securityFloor + city.security / 100;
    const shared = officer * disaster * order * (recent ? tuning.recentCaptureMul : 1) * (city.hasGovernor === false ? tuning.noGovernorMul : 1);
    const name = CITY_TRIBUTE_SEASON_NAMES[seasonOfYear - 1] ?? 'spring';
    const wan = city.population / 10000;
    const built = 0.5 + city.construction / 100;
    const harvestTax = name === 'spring' || name === 'autumn';
    const trade = city.commerce + tuning.sideGoldWeight * (city.catering + city.tool);
    const land = city.fertility + tuning.sideGrainWeight * (city.fishing + city.herding);
    const goldRaw = harvestTax ? wan * (trade / 100) * built * (tuning.seasonGold[name] ?? 0) : trade * tuning.commerceTaxPerPoint;
    const gold = goldRaw * (city.goldOfficerMul ?? 1);
    const grain = wan * (land / 100) * built * (tuning.seasonGrain[name] ?? 0) * (city.grainOfficerMul ?? 1);
    const smithing = city.specialties.indexOf('good_smithing') >= 0;
    const soldiers = wan * tuning.soldiersPerWan * (smithing ? tuning.smithingSoldierMul : 1);
    const whole = (v: number): number => Math.max(1, Math.floor(v * shared + 1e-9));
    return { cityId: city.cityId, gold: whole(gold), grain: whole(grain), soldiers: whole(soldiers), besieged: false, reasons: reasons.concat(traitReasons(city, tuning)) };
}

/** 沒有明講季序時：絕對季數 0 為春（與 GameClock 初始狀態一致） */
export function defaultSeasonOfYear(season: number): number {
    return (((season % 4) + 4) % 4) + 1;
}

/** 某季全部城的上繳（實收或預估的同一支計算） */
export function cityTributeSeasonOf(cities: readonly CityTributeCity[], wars: readonly WorldWar[], season: number, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING, seasonOfYear: number = defaultSeasonOfYear(season)): CityTributeSeason {
    const rows = cities.map((c) => cityTributeRowOf(c, wars, season, tuning, seasonOfYear));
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
export function cityTributeOutlookOf(cities: readonly CityTributeCity[], wars: readonly WorldWar[], season: number, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING, catalog: ReadonlyMap<string, CityTributeCity> = cityTributeCatalog(), seasonOfYear: number = defaultSeasonOfYear(season)): CityTributeOutlook {
    // 本季商業任務只算本季；上季與下季預估不帶
    const plain = (list: readonly CityTributeCity[]): CityTributeCity[] => list.map((c) => (c.commerceBoost ? { ...c, commerce: c.commerce - c.commerceBoost, commerceBoost: 0 } : c));
    return {
        actual: cityTributeSeasonOf(cities, wars, season, tuning, seasonOfYear),
        lastSeason: cityTributeSeasonOf(plain(cityTributePreviousCities(cities, wars, season, catalog)), wars, season - 1, tuning, previousSeasonOfYear(seasonOfYear)),
        forecast: cityTributeSeasonOf(plain(cities), wars, season + 1, tuning, nextSeasonOfYear(seasonOfYear)),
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
    commerce: ['ui.payroll.city_commerce_reason', '商業興盛'],
    fertile: ['ui.payroll.city_fertile_reason', '土地肥沃'],
    populous: ['ui.payroll.city_populous_reason', '人口眾多'],
    built: ['ui.payroll.city_built_reason', '建設完善'],
    sparse: ['ui.payroll.city_sparse_reason', '人丁稀少'],
    barren: ['ui.payroll.city_barren_reason', '土地貧瘠'],
    fishery: ['ui.payroll.city_fishery_reason', '漁獲豐富'],
    herds: ['ui.payroll.city_herds_reason', '畜獵興旺'],
    unsafe: ['ui.payroll.city_unsafe_reason', '治安不穩，收入打折'],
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
