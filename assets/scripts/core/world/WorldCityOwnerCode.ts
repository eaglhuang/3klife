// @spec-source → 勢力範圍壓縮存檔格式（1227，總PM 定案：worldCityOwners="W1:"＋每城一字元）
/**
 * WorldCityOwnerCode — 61 城城主壓成一個短字串（純函式，不讀寫存檔、不改規則）。
 * 格式：`W1:` ＋ 依 CITY_ORDER 每城一字元（勢力代碼表；P＝玩家；-＝無主）。
 * 讀取：字串短於 61 城時，尾端城用開局表；格式錯、版本碼不符、長度過長、壞字元 → 整欄當沒有（回 null），不丟例外。
 * CITY_ORDER 與 OWNER_CODE 只能往後加：改順序或改代碼等於讀壞舊存檔（測試守順序）。
 * Unity 對照：一個 ScriptableObject 的固定索引表＋編解碼函式。
 */
import { backfillWorldCities, captureTargetCity } from './WorldLordSeason';
import { buildWorldTableView } from './CityStartOwners';
import type { NationState } from '../systems/RivalNations';
import type { WorldCity } from '../../shared/lords/WorldTruth';

export const WORLD_CITY_OWNER_PREFIX = 'W1:';

/** 61 座城的固定順序（開局表展開順序）。只能往後加，不能改動既有項目。 */
export const CITY_ORDER: readonly string[] = [
    'luoyang', 'changan', 'hongnong', 'henei', 'tongguan', 'hulao', 'xuchang', 'runan', 'chen', 'qiao',
    'chenliu', 'puyang', 'dongping', 'rencheng', 'xiapi', 'pengcheng', 'tan', 'guangling', 'linzi', 'beihai',
    'donglai', 'ye', 'nanpi', 'zhongshan', 'julu', 'jicheng', 'zhuo', 'yangle', 'xiangping', 'liucheng',
    'jinyang', 'pingyang', 'changzi', 'yanmen', 'meixi', 'xianbeizhai', 'wuwei', 'tianshui', 'jincheng', 'anding',
    'qiangying', 'chengdu', 'hanzhong', 'jiangzhou', 'jianning', 'jianguan', 'nanzhai', 'xiangyang', 'jiangling', 'wan',
    'changsha', 'chaisang', 'jianye', 'shouchun', 'shanyin', 'lujiang', 'shanyuezhai', 'panyu', 'longbian', 'hepu',
    'cangwu',
];

/** 勢力代碼表（固定，只能往後加）。玩家＝P，無主＝-（不在表內，另外處理）。 */
export const OWNER_CODE: Readonly<Record<string, string>> = {
    dongzhuo: 'a', sunjian: 'b', wei: 'c', shu: 'd', taoqian: 'e', wu: 'f', kongrong: 'g',
    yuan: 'h', gongsunzan: 'i', lvbu: 'j', mateng: 'k', liuzhang: 'l', liubiao: 'm', nanman: 'n',
    player: 'P',
};

const UNOWNED_CHAR = '-';
const CODE_TO_OWNER: ReadonlyMap<string, string> = new Map(Object.entries(OWNER_CODE).map(([owner, code]) => [code, owner]));

/** 城 id → 城主 id（玩家是 'player'，無主是 ''）；存檔與記憶體共用這個形狀 */
export type CityOwnerMap = Record<string, string>;

/** 把 worldCities 轉成城主表（缺的城記成無主） */
export function ownersOfWorldCities(cities: Readonly<Record<string, { readonly ownerId: string }>>, order: readonly string[] = CITY_ORDER): CityOwnerMap {
    const out: CityOwnerMap = {};
    for (const city of order) out[city] = cities[city]?.ownerId ?? '';
    return out;
}

/**
 * 存檔當下算城主的唯一入口：worldCities 有城時以它為準；否則用備援表（記憶體的代碼表或開局表）。
 * worldCities 與字串兩欄都由這裡的結果寫出，所以兩者一定對得上。
 */
export function cityOwnersForSave(worldCities: Readonly<Record<string, { readonly ownerId: string }>> | undefined, fallback: CityOwnerMap): CityOwnerMap {
    return worldCities && Object.keys(worldCities).length > 0 ? ownersOfWorldCities(worldCities) : fallback;
}

/** 編碼：城主表 → 字串。遇到表內沒有代碼的勢力、或表裡多出固定順序之外的城，回 null（整欄不寫，測試會抓到）。 */
export function encodeCityOwners(owners: Readonly<Record<string, string>>, order: readonly string[] = CITY_ORDER): string | null {
    const known = new Set(order);
    if (Object.keys(owners).some((city) => !known.has(city))) return null;
    let body = '';
    for (const city of order) {
        const owner = owners[city] ?? '';
        if (owner === '') { body += UNOWNED_CHAR; continue; }
        const code = OWNER_CODE[owner];
        if (code === undefined) return null;
        body += code;
    }
    return WORLD_CITY_OWNER_PREFIX + body;
}

/**
 * 解碼：字串 → 完整城主表。raw 不是合格字串就回 null（整欄當沒有）。
 * 短字串：尾端沒寫到的城照 base（開局表）。
 */
export function decodeCityOwners(raw: unknown, base: Readonly<Record<string, string>>, order: readonly string[] = CITY_ORDER): CityOwnerMap | null {
    if (typeof raw !== 'string' || !raw.startsWith(WORLD_CITY_OWNER_PREFIX)) return null;
    const body = raw.slice(WORLD_CITY_OWNER_PREFIX.length);
    if (body.length === 0 || body.length > order.length) return null;
    const out: CityOwnerMap = {};
    for (let i = 0; i < order.length; i++) {
        const city = order[i];
        if (i >= body.length) { out[city] = base[city] ?? ''; continue; }
        const ch = body[i];
        if (ch === UNOWNED_CHAR) { out[city] = ''; continue; }
        const owner = CODE_TO_OWNER.get(ch);
        if (owner === undefined) return null;
        out[city] = owner;
    }
    return out;
}

/** 讀檔時決定城主來源：worldCities 有城 → 不動；否則字串有效 → 開啟時用字串發城（留守軍照開局表）或留在記憶體；都沒有 → 不動。 */
export function resolveCityOwnersOnLoad(
    save: { readonly worldCities?: Readonly<Record<string, WorldCity>> },
    decoded: CityOwnerMap | null,
    materialize: (owners: CityOwnerMap) => Readonly<Record<string, WorldCity>>,
    gateOn: boolean,
): { worldCities?: Readonly<Record<string, WorldCity>>; ownerCode: CityOwnerMap | null } {
    if (save.worldCities && Object.keys(save.worldCities).length > 0) return { worldCities: save.worldCities, ownerCode: null };
    if (gateOn && save.worldCities) return { worldCities: save.worldCities, ownerCode: null };
    if (!decoded) return { worldCities: save.worldCities, ownerCode: null };
    if (gateOn) return { worldCities: materialize(decoded), ownerCode: null };
    return { worldCities: save.worldCities, ownerCode: decoded };
}

/** 玩家打下一城（開關關著也記）：目標城照 captureTargetCity 的規則挑；回新表與被打下的城 id */
export function captureOwnerOnly(owners: Readonly<Record<string, string>>, nationId: string, aimed?: string): { owners: CityOwnerMap; cityId?: string } {
    const cities: Record<string, WorldCity> = {};
    for (const city of CITY_ORDER) cities[city] = { ownerId: owners[city] ?? '', garrison: 0 };
    const cityId = captureTargetCity(cities, nationId, aimed === undefined ? [] : [aimed]);
    if (cityId === undefined) return { owners: { ...owners } };
    return { owners: { ...owners, [cityId]: 'player' }, cityId };
}


/** 開局表的城主（玩家城已換成 player）：沒有記憶時的備援表 */
export function startCityOwners(seat: string): CityOwnerMap {
    return ownersOfWorldCities(Object.fromEntries(Object.entries(buildWorldTableView(seat).cityOwner).map(([city, ownerId]) => [city, { ownerId, garrison: 0 }])));
}

/** 存檔組裝用：恆寫此欄；只算一次，worldCities 與字串都來自同一份城主表 */
export function worldCityOwnersField(worldCities: Readonly<Record<string, { readonly ownerId: string }>> | undefined, seat: string, ownerCode: CityOwnerMap | null): string | undefined {
    return encodeCityOwners(cityOwnersForSave(worldCities, ownerCode ?? startCityOwners(seat))) ?? undefined;
}

/** 讀檔時用字串發城：照開局表的守軍（backfill），城主改成字串裡的；無主的城守軍歸零 */
export function materializeCityOwners(seat: string, nations: readonly NationState[], owners: CityOwnerMap): Record<string, WorldCity> {
    const base = backfillWorldCities(seat, nations);
    const out: Record<string, WorldCity> = {};
    for (const city of CITY_ORDER) {
        const ownerId = owners[city] ?? '';
        out[city] = { ownerId, garrison: ownerId === '' ? 0 : base[city]?.garrison ?? 0 };
    }
    return out;
}
