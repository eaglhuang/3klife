// @spec-source → 天下征戰 S0：城主統一顯示（docs/design/conquest-phase1-assessment.md §1）
/**
 * CityStartOwners — 天下征戰開局城主表（純 TS）。只管「畫面上這座城是誰的」，不讀寫存檔、不改任何規則。
 * 開關 worldTableOn 預設關：關著時 worldTableView 回 null，各畫面走原本的程式。
 * Unity 對照：一份 ScriptableObject 開局表＋查詢函式。
 */
import { previewSearch } from '../systems/PreviewUrl';
import provinces from '../../../resources/data/hall-map/han13-provinces.json';
import { cityZhFallback } from './CityZhNames';
import table from '../../../resources/data/world-city-start-owner.v1.json';
import { PLAYER_OWNER_ID } from '../systems/HallMapOwnership';

export interface WorldTableView {
    /** 城 id → 勢力 id（玩家是 'player'）；沒有主人的城不列 */
    readonly cityOwner: Readonly<Record<string, string>>;
    /** 州 id → 勢力 id：多數持有者；玩家根據地州只要有玩家的城就算玩家 */
    readonly provinceOwner: Readonly<Record<string, string>>;
    /** 勢力 id → 城數 */
    readonly cityCount: Readonly<Record<string, number>>;
}

interface Table {
    readonly worldTableOn: boolean;
    /** v66：城卡打探鈕與情報價格（intel-purchase 的 v66 檔位）；預設關 */
    readonly intelOn?: boolean;
    /** v66：城卡買賣糧鈕；預設關 */
    readonly granaryOn?: boolean;
    readonly cities: Readonly<Record<string, Readonly<Record<string, string>>>>;
    readonly playerCities: Readonly<Record<string, readonly string[]>>;
    readonly seatChanges: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

const TABLE = table as unknown as Table;

/** 開關：資料檔的 worldTableOn，或網址 ?worldTableOn=1（只有預覽模式有效） */
let forcedOn: boolean | null = null;

/** 只給測試用：強制開或關（null＝照資料檔與網址）。正式程式不呼叫。 */
export function setWorldTableOnForTest(v: boolean | null): void {
    forcedOn = v;
}

export function worldTableOn(): boolean {
    if (forcedOn !== null) return forcedOn;
    if (TABLE.worldTableOn === true) return true;
    return /[?&]worldTableOn=1(&|$)/.test(previewSearch());
}

let forcedIntelOn: boolean | null = null;
let forcedGranaryOn: boolean | null = null;

/** 只給測試用：強制開或關打探（null＝照資料檔與網址）。正式程式不呼叫。 */
export function setIntelOnForTest(v: boolean | null): void {
    forcedIntelOn = v;
}

/** 只給測試用：強制開或關買賣糧（null＝照資料檔與網址）。正式程式不呼叫。 */
export function setGranaryOnForTest(v: boolean | null): void {
    forcedGranaryOn = v;
}

/** 開關：資料檔的 intelOn（預設 false），或網址 ?intelOn=1（只有預覽模式有效）。管城卡打探鈕與情報價格。 */
export function intelOn(): boolean {
    if (forcedIntelOn !== null) return forcedIntelOn;
    if (TABLE.intelOn === true) return true;
    return /[?&]intelOn=1(&|$)/.test(previewSearch());
}

/** 開關：資料檔的 granaryOn（預設 false），或網址 ?granaryOn=1（只有預覽模式有效）。管城卡買賣糧鈕。 */
export function granaryOn(): boolean {
    if (forcedGranaryOn !== null) return forcedGranaryOn;
    if (TABLE.granaryOn === true) return true;
    return /[?&]granaryOn=1(&|$)/.test(previewSearch());
}

/** 玩家的城：所在州的主城（playerCities 第一座）；州認不得時退回襄陽（同根據地的荊州退路） */
export function homeCityId(seat: string): string {
    return TABLE.playerCities[seat]?.[0] ?? 'xiangyang';
}

/** t 找不到鍵時回傳鍵本身或空字串，這裡一律退回中文 */
function named(t: (key: string) => string, key: string, zh: string): string {
    const s = t(key);
    return s && s !== key ? s : zh;
}

export function homeCityName(seat: string, t: (key: string) => string): string {
    const id = homeCityId(seat);
    return named(t, `world.city.${id}`, cityZhFallback(id));
}

/** 州顯示名；認不得的州回空字串（畫面就不寫州） */
export function provinceName(seat: string, t: (key: string) => string): string {
    const zh = (provinces.provinces as readonly { id: string; name: string }[]).find((p) => p.id === seat)?.name;
    return zh ? named(t, `world.province.${seat}`, zh) : '';
}

/** 開局表上的全部城 id */
export function allCityIds(): string[] {
    return Object.values(TABLE.cities).flatMap((cities) => Object.keys(cities));
}

let savedCities: Readonly<Record<string, { readonly ownerId: string }>> | null = null;

/** 存檔有 worldCities 時交進來，畫面的城主以它為準；null＝照開局表 */
export function setSavedWorldCities(cities: Readonly<Record<string, { readonly ownerId: string }>> | null): void {
    savedCities = cities;
}

/**
 * 全圖城主的唯一算法。每座城依序：存檔裡玩家擁有 → 已發生的戰事結果（captured）→ 存檔城主 → 開局表。
 * fallen 是已滅亡的勢力（牠的城畫成無主）。州只照多數，玩家和別家同數時算別家（不因根據地把整州算玩家）。
 */
export function buildWorldTableView(
    seat: string, fallen: ReadonlySet<string> = new Set(), saved: Readonly<Record<string, { readonly ownerId: string }>> | null = null,
    captured: Readonly<Record<string, string>> = {},
): WorldTableView {
    const mine = new Set(TABLE.playerCities[seat] ?? []);
    const changes = TABLE.seatChanges[seat] ?? {};
    const cityOwner: Record<string, string> = {};
    const provinceOwner: Record<string, string> = {};
    const cityCount: Record<string, number> = {};
    for (const [province, cities] of Object.entries(TABLE.cities)) {
        const here: Record<string, number> = {};
        for (const [city, start] of Object.entries(cities)) {
            const held = saved?.[city]?.ownerId;
            const owner = held === PLAYER_OWNER_ID ? held : captured[city] ?? held ?? (mine.has(city) ? PLAYER_OWNER_ID : changes[city] ?? start);
            if (owner === '' || fallen.has(owner)) continue;
            cityOwner[city] = owner;
            cityCount[owner] = (cityCount[owner] ?? 0) + 1;
            here[owner] = (here[owner] ?? 0) + 1;
        }
        const last = (id: string): number => (id === PLAYER_OWNER_ID ? 1 : 0);
        const top = Object.keys(here).sort((a, b) => here[b] - here[a] || last(a) - last(b) || (a < b ? -1 : 1))[0];
        if (top) provinceOwner[province] = top;
    }
    return { cityOwner, provinceOwner, cityCount };
}

/** 開關關著回 null */
export function worldTableView(seat: string, fallen?: ReadonlySet<string>): WorldTableView | null {
    return worldTableOn() ? buildWorldTableView(seat, fallen, savedCities) : null;
}

/** 開關開著時各勢力的城數（畫面原本寫「領地 N 塊」的地方改顯示它）；關著回 undefined */
export function worldTableCityCounts(seat: string, nations: readonly { id: string; fallen?: boolean }[]): Readonly<Record<string, number>> | undefined {
    return worldTableView(seat, new Set(nations.filter((n) => n.fallen).map((n) => n.id)))?.cityCount;
}

let published: WorldTableView | null = null;

/** 大廳更新勢力圖時交出目前的歸屬，大地圖讀同一份；回傳原值方便接著用 */
export function publishWorldTable(view: WorldTableView | null): WorldTableView | null {
    published = view;
    return view;
}

export function publishedWorldTable(): WorldTableView | null {
    return published;
}

/** 現在的城主表：地盤、城旗、資訊卡、戰事演出、季末推演都讀這一份 */
export function currentWorldTable(seat: string, captured: Readonly<Record<string, string>> = {}): WorldTableView {
    return published ?? buildWorldTableView(seat, new Set(), savedCities, captured);
}

/** 玩家現在真的擁有的城（主城還在手上就排第一） */
export function playerCityIds(seat: string): string[] {
    const owners = currentWorldTable(seat).cityOwner;
    const home = homeCityId(seat);
    return Object.keys(owners).filter((c) => owners[c] === PLAYER_OWNER_ID).sort((a, b) => Number(b === home) - Number(a === home));
}

/** 開關開著時，推演出來的「攻下／倒戈」和開局表對不上，不顯示；關著時原樣交回同一個陣列 */
export function withoutSimulatedCaptures<T extends { kind: string } | { event: { kind: string } }>(events: T[]): T[] {
    // 換季分級後的事件種類在 event.kind，原始事件在 kind
    const kindOf = (e: T): string => { const x = e as { kind?: string; event?: { kind: string } }; return x.event?.kind ?? x.kind ?? ''; };
    return worldTableOn() ? events.filter((e) => kindOf(e) !== 'city_captured' && kindOf(e) !== 'defection') : events;
}
