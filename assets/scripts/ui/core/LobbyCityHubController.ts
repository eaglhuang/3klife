// @spec-source → 大廳系統.md（doc_spec_0002）E-1 頂部狀態列；PROG-2-1148
/**
 * LobbyCityHubController — 主大廳「城池主視覺」的純邏輯：
 * 頂列（主將頭像、勢力、官職、四項資源）、都市卡（城名、人口、民心、守軍、陣營）、
 * 底部五類功能收納（點類別展開子功能，再點一次收起）。
 * 不依賴 cc；LobbyScene 只負責把 FlowView 套到 lobby-city-hub-screen、把子功能 id 接到既有流程。
 *
 * Unity 對照：像 HUD 的 Presenter，畫面只讀 ViewModel、把按鈕事件轉成指令。
 */

import { RELATION_TIER_LABEL, relationTier, type RivalWorld } from '../../core/systems/RivalNations';
import { lobbyActionLock, lockedActionLabel } from '../../core/systems/OfficerFeatureUnlocks';
import type { CityProfile } from '../../core/city/CityProfile';
import { homeCityId, homeCityName, provinceName } from '../../core/world/CityStartOwners';
import { resolveCityTravel, type TravelCityNode } from '../../core/city/CityTravelRange';
import { DOJO_ENTRY_ENABLED } from '../../core/api/dojo/DojoBrowseModel';
import { SEASON_PASS_OPEN } from '../../core/systems/SeasonPass';

export type LobbyCategoryId = 'sortie' | 'generals' | 'domestic' | 'nurture' | 'shop';

export type LobbyActionId =
    | 'battle' | 'rival' | 'floodBattle' | 'outing'
    | 'generalList' | 'mercenary' | 'bonding' | 'jobChange' | 'spiritCodex' | 'honorWall' | 'dojoOverview'
    | 'domestic' | 'recruitHall' | 'hallBoard' | 'sandtable' | 'governorHall' | 'prison' | 'itemBag'
    | 'nurture' | 'academy' | 'supportCard' | 'shrine' | 'relationGraph'
    | 'gacha' | 'shop' | 'warehouse' | 'seasonPass';

export interface LobbyCategoryDef {
    readonly id: LobbyCategoryId;
    readonly label: string;
    readonly items: readonly { readonly id: LobbyActionId; readonly label: string }[];
}

/** 武將類子功能；dojoEntry 為 true 時在榮譽牆前加「道場總覽」（DOJO_ENTRY_ENABLED） */
export function generalsItems(dojoEntry: boolean): readonly { readonly id: LobbyActionId; readonly label: string }[] {
    const base: { readonly id: LobbyActionId; readonly label: string }[] = [{ id: 'generalList', label: '武將名冊' }, { id: 'mercenary', label: '傭兵結義' }, { id: 'bonding', label: '結緣' }, { id: 'jobChange', label: '成人禮' }, { id: 'spiritCodex', label: '英靈' }];
    if (dojoEntry) base.push({ id: 'dojoOverview', label: '道場總覽' });
    base.push({ id: 'honorWall', label: '榮譽牆' });
    return base;
}

export const LOBBY_CATEGORIES: readonly LobbyCategoryDef[] = [
    { id: 'sortie', label: '出征', items: [{ id: 'battle', label: '戰場' }, { id: 'rival', label: '外交・征伐' }, { id: 'floodBattle', label: '洪戰' }, { id: 'outing', label: '出巡' }] },
    { id: 'generals', label: '武將', items: generalsItems(DOJO_ENTRY_ENABLED) },
    { id: 'domestic', label: '內政', items: [{ id: 'domestic', label: '內政' }, { id: 'recruitHall', label: '招賢館' }, { id: 'hallBoard', label: '任務牆' }, { id: 'sandtable', label: '天下沙盤' }, { id: 'governorHall', label: '太守府' }, { id: 'prison', label: '監獄' }] },
    // 培育沒有子選單：點了直接開培育院整頁
    { id: 'nurture', label: '培育', items: [] },
    { id: 'shop', label: '商城', items: [{ id: 'gacha', label: '轉蛋' }, { id: 'shop', label: '商店' }, { id: 'warehouse', label: '倉庫' }, { id: 'itemBag', label: '背包' }, { id: 'seasonPass', label: '通行證' }] },
];

/** 培育院整頁裡的功能（提示訊息要叫得出名字） */
export const NURTURE_HUB_ACTIONS: readonly { readonly id: LobbyActionId; readonly label: string }[] = [
    { id: 'nurture', label: '開獎・培育' }, { id: 'academy', label: '學府' }, { id: 'shrine', label: '祠堂' }, { id: 'relationGraph', label: '關係圖鑑' }, { id: 'supportCard', label: '支援卡' },
];

/** 子功能的原始顯示名稱（不含鎖頭字樣） */
export function lobbyActionName(action: LobbyActionId, t: CityHubTranslate = (_key, fallback) => fallback): string {
    const hit = [...LOBBY_CATEGORIES.flatMap(c => c.items), ...NURTURE_HUB_ACTIONS].find(i => i.id === action);
    return hit ? t('ui.lobby.action.' + hit.id, hit.label) : action;
}

/** 子選單項目點了卻沒有可開的畫面時顯示的提示（PROG-2-9121） */
export const LOBBY_ACTION_NOT_OPEN_TEXT = '此功能尚未開放';

/** 子功能槽位數＝最多子功能的類別 */
export const LOBBY_SUB_SLOTS = Math.max(...LOBBY_CATEGORIES.map(c => c.items.length));

/** 類別按鈕節點 id：btnCatSortie… */
export function categoryButtonId(id: LobbyCategoryId): string {
    return `btnCat${id[0].toUpperCase()}${id.slice(1)}`;
}

/** 從沒入過學、手上有入學令時，點「培育」直接開學府 */
export function categoryShortcut(opened: LobbyCategoryId | null, firstAdmission: boolean, tokens: number): LobbyActionId | null {
    return opened === 'nurture' && firstAdmission && tokens > 0 ? 'academy' : null;
}

/** 再點同一類別收起，點別的類別就切換 */
export function toggleCategory(open: LobbyCategoryId | null, clicked: LobbyCategoryId): LobbyCategoryId | null {
    return open === clicked ? null : clicked;
}

/** 條件顯示的選單項目：沒達條件前整個不出現（例如監獄要抓到第一位俘虜後才出現，PROG-2-12385） */
export type HiddenLobbyActions = ReadonlySet<LobbyActionId>;

/** 通行證入口（issue 5479）：SEASON_PASS_OPEN 關著時藏起「通行證」；open 參數給測試用 */
export function seasonPassEntryHidden(id: LobbyActionId, open: boolean = SEASON_PASS_OPEN): boolean {
    return id === 'seasonPass' && !open;
}

/** 某類別目前看得到的子功能（排除被隱藏的項目與通行證入口），順序不變 */
export function visibleCategoryItems(category: LobbyCategoryDef | undefined, hidden?: HiddenLobbyActions): readonly { readonly id: LobbyActionId; readonly label: string }[] {
    if (!category) return [];
    return category.items.filter(i => !seasonPassEntryHidden(i.id) && !(hidden && hidden.has(i.id)));
}

/** 子功能槽位 → 動作；空槽或沒展開回傳 null */
export function actionAt(open: LobbyCategoryId | null, slot: number, hidden?: HiddenLobbyActions): LobbyActionId | null {
    const category = LOBBY_CATEGORIES.find(c => c.id === open);
    return visibleCategoryItems(category, hidden)[slot]?.id ?? null;
}

/**
 * 玩家主城。人口與民心已改讀 GameSession 存檔值（PROG-2-9138）；
 * cityPopulation／cityMorale 只剩呼叫端沒給實際值時的退路與舊存檔人口補值的算法。
 */
export const PLAYER_HOME_CITY = {
    basePopulation: 80000,
    populationPerSeason: 1500,
    baseMorale: 60,
    /** 每 20 名聲 +1 民心，最多 +30 */
    fameMoraleStep: 20,
    fameMoraleCap: 30,
} as const;

export function cityPopulation(totalSeasonsElapsed: number): number {
    return PLAYER_HOME_CITY.basePopulation + Math.max(0, totalSeasonsElapsed) * PLAYER_HOME_CITY.populationPerSeason;
}

export function cityMorale(fame: number): number {
    const bonus = Math.min(PLAYER_HOME_CITY.fameMoraleCap, Math.floor(Math.max(0, fame) / PLAYER_HOME_CITY.fameMoraleStep));
    return Math.min(100, PLAYER_HOME_CITY.baseMorale + bonus);
}

export interface LobbyCityHubInput {
    /** 玩家所在州（session.playerHallMapSeat）；城卡的城與州由它推出 */
    readonly seat: string;
    readonly leadName: string | null;
    readonly officerRank: string;
    readonly gold: number;
    readonly gems: number;
    /** 家族銀兩（PROG-2-9593）：金＝國家公庫，銀兩＝家族；沒給顯示 0 */
    readonly silver?: number;
    readonly food: number;
    readonly cityTroops: number;
    readonly cityTroopsCap: number;
    /** 傷兵營人數（PROG-2-9717）；大於 0 時接在守軍後面顯示 */
    readonly woundedCamp?: number;
    readonly totalSeasonsElapsed: number;
    readonly fame: number;
    /** 實際人口與民心（GameSession，PROG-2-9138）；沒給時退回暫定推算值 */
    readonly population?: number;
    readonly morale?: number;
    readonly territoryCount: number;
    /** 天下征戰開局表開著時的城數；有給就寫城數、不寫領地數 */
    readonly cityCount?: number;
    readonly rivals: RivalWorld;
    readonly openCategory: LobbyCategoryId | null;
    /** 子功能的動態文字（例如天下沙盤的開放狀態），沒給就用預設名稱 */
    readonly actionLabels?: Partial<Record<LobbyActionId, string>>;
    /** 類別按鈕的提示記號（例如學府修業進行中時培育類別加 ●），讓玩家一眼看到有未完成的事（PROG-2-9189） */
    readonly categoryBadges?: Partial<Record<LobbyCategoryId, string>>;
    /** 暫時看不到的子功能（條件未達）；不佔位 */
    readonly hiddenActions?: HiddenLobbyActions;
    /** 官職階位（PROG-2-9151）：沒給就不鎖任何按鈕；有給時未達門檻的子功能顯示「🔒名稱・X開放」 */
    readonly officerTier?: number;
    /** 目前檢視的城市（PROG-M2 兩城切換）；沒給或就是玩家的城時顯示玩家的城 */
    readonly city?: CityProfile | null;
    /** 有沒有別的城可看；false 時藏「換城」 */
    readonly switchable?: boolean;
    /** 文字翻譯注入（i18n）；沒給就用預設中文 */
    readonly translate?: CityHubTranslate;
}

export interface LobbyCityHubFlowView {
    readonly texts: Record<string, string>;
    readonly actives: Record<string, boolean>;
    readonly visibleSubCount: number;
}

/** SubMenu 面板寬度上限（橫屏）；直屏設計寬 1080 扣邊距同為 1060 */
export const SUB_MENU_MAX_W = 1060;
/** 按鈕寬下限：再窄文字會截斷（最長名 4 字，約 32px 字級 ×4） */
export const SUB_MENU_BTN_MIN_W = 120;

/**
 * 依槽數與可用寬度算每顆按鈕寬：≤6 格維持 SUB_MENU_BTN_W（舊畫面零變動）；7 格起自適應收窄，
 * btnW = clamp(下限, 160, (avail − 左右邊距 − 間距×(n−1)) / n)。
 */
export function subMenuButtonWidth(visibleCount: number, avail: number = SUB_MENU_MAX_W, baseW: number = SUB_MENU_BTN_W): number {
    const count = Math.max(1, Math.floor(visibleCount));
    const fit = Math.floor((avail - SUB_MENU_PAD * 2 - SUB_MENU_BTN_GAP * (count - 1)) / count);
    return Math.max(SUB_MENU_BTN_MIN_W, Math.min(baseW, fit));
}

/** 依目前分類的可見按鈕數計算 SubMenu 緊湊寬度，避免只有 2-4 個選項時右側留下空白底板 */
export function computeSubMenuWidth(visibleCount: number, avail: number = SUB_MENU_MAX_W, baseW: number = SUB_MENU_BTN_W): number {
    const count = Math.max(0, Math.floor(visibleCount));
    if (count <= 0) return 192;
    const btnW = subMenuButtonWidth(count, avail, baseW);
    return Math.min(avail, Math.max(192, SUB_MENU_PAD * 2 + count * btnW + (count - 1) * SUB_MENU_BTN_GAP));
}

/** SubMenu 內部版面常數：與 lobby-city-hub-main.json 的 BtnSub0..4 / SubMenuTitle 保持一致 */
export const SUB_MENU_PAD = 16;
export const SUB_MENU_BTN_W = 160;
/** 直屏版面檔（lobby-city-hub-main.portrait.json）的 BtnSub 寬；直屏排版要用這個寬度算，否則按鈕會互相疊住 */
export const SUB_MENU_BTN_W_PORTRAIT = 192;
export const SUB_MENU_BTN_GAP = 12;

export interface SubMenuLayout {
    /** 面板寬度（等同 computeSubMenuWidth） */
    readonly width: number;
    /** 每顆可見按鈕左緣相對面板左緣的距離（Widget.left） */
    readonly buttonLefts: readonly number[];
    /** 標題左右邊距（Widget.left / right） */
    readonly titleInset: number;
    /** 每顆按鈕寬；未定義＝版面檔原寬 SUB_MENU_BTN_W（applySubMenuLayout 會還原，免得沿用上一個類別收窄後的寬度） */
    readonly buttonWidth?: number;
}

/**
 * 依可見按鈕數算出 SubMenu 內部每顆按鈕的位置。按鈕群寬度 = 面板寬 - 左右邊距，
 * 因此左右邊距對稱、間距一致；隱藏的按鈕不佔位（只回傳可見數量）。純函式，只在可見數量變動時呼叫。
 */
export function computeSubMenuLayout(visibleCount: number, avail: number = SUB_MENU_MAX_W, baseW: number = SUB_MENU_BTN_W): SubMenuLayout {
    const count = Math.max(0, Math.floor(visibleCount));
    const btnW = count > 0 ? subMenuButtonWidth(count, avail, baseW) : baseW;
    const buttonLefts: number[] = [];
    for (let i = 0; i < count; i++) buttonLefts.push(SUB_MENU_PAD + i * (btnW + SUB_MENU_BTN_GAP));
    return {
        width: computeSubMenuWidth(count, avail, baseW),
        buttonLefts,
        titleInset: SUB_MENU_PAD,
        buttonWidth: btnW === SUB_MENU_BTN_W ? undefined : btnW,
    };
}

function num(value: number): string {
    return Math.max(0, Math.floor(value)).toLocaleString('zh-TW');
}

/** 人口顯示：滿萬用「萬」，一位小數 */
export function populationText(population: number): string {
    return population >= 10000 ? `${(Math.floor(population / 1000) / 10).toString()} 萬` : num(population);
}

/** 天下勢力摘要：幾方勢力、同盟與交戰數 */
export function rivalSummaryText(rivals: RivalWorld): string {
    const allied = rivals.nations.filter(n => n.allied).length;
    const atWar = rivals.nations.filter(n => n.atWar).length;
    const hostile = rivals.nations.filter(n => {
        const tier = relationTier(n);
        return tier === 'hostile' || tier === 'nemesis';
    }).length;
    return `天下 ${rivals.nations.length} 方勢力\n${RELATION_TIER_LABEL.ally} ${allied}　${RELATION_TIER_LABEL.hostile} ${hostile}　交戰 ${atWar}`;
}

export function buildLobbyCityHubView(input: LobbyCityHubInput): LobbyCityHubFlowView {
    const t = input.translate ?? DEFAULT_TRANSLATE;
    const lookup = (key: string): string => t(key, key);
    const faction = t('world.nation.player', '我軍');
    const state = provinceName(input.seat, lookup);
    const homeId = homeCityId(input.seat);
    const viewed = input.city && input.city.cityId !== homeId ? input.city : null;
    const texts: Record<string, string> = {
        lordFaction: faction,
        lordSub: `${input.officerRank || t('ui.lobby.city.commoner', '白身')}　${t('ui.lobby.city.lord', '主將')} ${input.leadName ?? t('ui.lobby.city.undecided', '未定')}`,
        resGold: `${t('ui.lobby.res.gold', '金')} ${num(input.gold)}`,
        resSilver: `${t('ui.lobby.res.silver', '銀兩')} ${num(input.silver ?? 0)}`,
        resGem: `${t('ui.lobby.res.gem', '靈玉')} ${num(input.gems)}`,
        resFood: `${t('ui.lobby.res.food', '糧草')} ${num(input.food)}`,
        resTroops: `${t('ui.lobby.res.troops', '兵')} ${num(input.cityTroops)}`,
        cityName: homeCityName(input.seat, lookup),
        cityRegion: `${state ? `${state}・` : ''}${t('ui.cityHub.home_city', '主城')}　${input.cityCount === undefined ? `${t('ui.cityHub.territory', '領地')} ${input.territoryCount}` : `${t('ui.cityHub.city_count', '城')} ${input.cityCount}`}`,
        cityPopulation: `${t('ui.lobby.city.population', '人口')} ${populationText(input.population ?? cityPopulation(input.totalSeasonsElapsed))}`,
        cityMorale: `${t('ui.lobby.city.morale', '民心')} ${input.morale ?? cityMorale(input.fame)}`,
        cityGarrison: `${t('ui.lobby.city.garrison', '守軍')} ${num(input.cityTroops)} / ${num(input.cityTroopsCap)}${(input.woundedCamp ?? 0) > 0 ? `　${t('ui.lobby.city.wounded_camp', '傷兵營')} ${num(input.woundedCamp ?? 0)}` : ''}`,
        cityFaction: `${t('ui.general.faction', '陣營')}　${faction}`,
        cityRivals: rivalSummaryText(input.rivals),
    };
    if (viewed) Object.assign(texts, buildCityHubCityTexts(viewed, input.territoryCount, input.translate, input.cityCount));
    texts.citySwitchLabel = t('ui.cityHub.switch', '換城');
    // 換城鈕只在玩家的城有城市資料時出現（沒資料就沒有相鄰城可切）
    const actives: Record<string, boolean> = { subMenu: input.openCategory !== null, btnCitySwitch: input.switchable !== false };
    const open = LOBBY_CATEGORIES.find(c => c.id === input.openCategory);
    const openItems = visibleCategoryItems(open, input.hiddenActions);
    texts.subMenuTitle = open ? t('ui.lobby.category.' + open.id, open.label) : '';
    let visibleSubCount = 0;
    for (let i = 0; i < LOBBY_SUB_SLOTS; i++) {
        const item = openItems[i];
        actives[`btnSub${i}`] = !!item;
        if (item) visibleSubCount++;
        const name = item ? (input.actionLabels?.[item.id] ?? t('ui.lobby.action.' + item.id, item.label)) : '';
        const lock = item && input.officerTier !== undefined ? lobbyActionLock(item.id, input.officerTier) : null;
        texts[`sub${i}Label`] = lock?.locked ? lockedActionLabel(t('ui.lobby.action.' + item!.id, item!.label), lock) : name;
    }
    for (const c of LOBBY_CATEGORIES) {
        const badge = input.categoryBadges?.[c.id] ?? '';
        const label = t('ui.lobby.category.' + c.id, c.label);
        texts[`${categoryButtonId(c.id)}Label`] = c.id === input.openCategory ? `▲ ${label}${badge}` : `${label}${badge}`;
    }
    return { texts, actives, visibleSubCount };
}

/** 翻譯函式：key 找不到時回傳 fallback（預設中文）；由 LobbyScene 注入 i18n.t */
export type CityHubTranslate = (key: string, fallback: string) => string;

const DEFAULT_TRANSLATE: CityHubTranslate = (_key, fallback) => fallback;

/** 地域圈與特產的預設中文（畫面用 i18n key 覆寫）；未知 id 不顯示原始代碼 */
const REGION_FALLBACK: Readonly<Record<string, string>> = {
    central_plains: '中原', hebei_ji: '河北', east_xu: '徐方', jing_south: '荊楚', jiangdong_yang: '江東',
    east_qing: '青齊', north_you: '幽燕', north_bing: '并州', west_liang: '西涼', bashu_yi: '巴蜀',
    south_jiao: '嶺南', steppe_frontier: '塞外', nanman_south: '南中',
};
const SPECIALTY_FALLBACK: Readonly<Record<string, string>> = {
    good_smithing: '打鐵', good_jade_carving: '琢玉', good_farming: '耕種', good_paper_making: '造紙',
    good_weaving: '紡織', good_woodcutting: '伐木', good_herbal: '藥材', good_cooking_brew: '釀造',
    good_fishing: '捕魚', good_tea_roast: '製茶', good_pottery: '製陶', good_hunting: '狩獵', good_horse_care: '養馬',
};

/** 畫面上同一個詞已有翻譯鍵的直接沿用，不另開鍵 */
const SHARED_KEY: Readonly<Record<string, string>> = {
    'ui.cityHub.region.jiangdong_yang': 'ui.outing.place.jiangdong',
    'ui.cityHub.region.north_bing': 'world.province.bing',
    'ui.cityHub.specialty.good_hunting': 'life.skill.hunting',
};
const sharedKey = (key: string): string => SHARED_KEY[key] ?? key;

/** 物價倍率顯示：兩位小數 */
export function priceMultiplierText(value: number): string {
    return `×${(Number.isFinite(value) ? value : 1).toFixed(2)}`;
}

/**
 * 把城市資料轉成大廳城池卡的文字（城名、地域圈、特產、物價偏移）。
 * 純函式；每次都回傳同一組鍵，切換城市時整包覆寫，不會殘留前一城的文字。
 */
export function buildCityHubCityTexts(
    city: CityProfile,
    territoryCount: number,
    translate: CityHubTranslate = DEFAULT_TRANSLATE,
    cityCount?: number,
): Record<string, string> {
    const regionLabel = translate(sharedKey(`ui.cityHub.region.${city.region}`), REGION_FALLBACK[city.region] ?? '未知地域');
    const specialties = city.specialties
        .map(id => translate(sharedKey(`ui.cityHub.specialty.${id}`), SPECIALTY_FALLBACK[id] ?? ''))
        .filter(name => name.length > 0);
    const none = translate('ui.cityHub.none', '無');
    return {
        cityName: translate(`ui.cityHub.name.${city.cityId}`, translate(`world.city.${city.cityId}`, city.name)),
        cityRegion: cityCount === undefined
            ? `${regionLabel}　${translate('ui.cityHub.territory', '領地')} ${territoryCount}`
            : `${regionLabel}　${translate('ui.cityHub.city_count', '城')} ${cityCount}`,
        citySpecialty: `${translate('ui.cityHub.specialtyLabel', '特產')}　${specialties.length > 0 ? specialties.join('・') : none}`,
        cityPrice: `${translate('ui.cityHub.arms', '兵器')} ${priceMultiplierText(city.priceOffset.arms)}　${translate('ui.cityHub.food', '糧食')} ${priceMultiplierText(city.priceOffset.food)}`,
    };
}

/** 「換城」能看的別城：只輪洛陽、許昌（城市資料有二十多座，全輪要按太多次才回得了自己的城） */
const CITY_HUB_ROTATION: readonly string[] = ['luoyang', 'xuchang'];

function otherHubCities(cities: readonly CityProfile[], home: string): CityProfile[] {
    return cities.filter(c => c.cityId !== home && CITY_HUB_ROTATION.includes(c.cityId));
}

/** 「換城」輪看的下一座：玩家的城（null）→ 洛陽、許昌 → 回到玩家的城 */
export function nextCityHubView(cities: readonly CityProfile[], seat: string, viewedId: string | null): string | null {
    const home = homeCityId(seat);
    const others = otherHubCities(cities, home).map(c => c.cityId);
    return others[others.indexOf(viewedId ?? home) + 1] ?? null;
}

/** 城卡跟城有關的輸入：州、正在看的別城資料（看自己的城時 null）、有沒有別城可換 */
export function cityHubCityInput(
    cities: readonly CityProfile[],
    seat: string,
    viewedId: string | null,
): { readonly seat: string; readonly city: CityProfile | null; readonly switchable: boolean } {
    const home = homeCityId(seat);
    const others = otherHubCities(cities, home);
    return {
        seat,
        city: others.find(c => c.cityId === viewedId) ?? null,
        switchable: others.length > 0,
    };
}

export type CityHubSwitchResult =
    | { readonly ok: true; readonly cityId: string }
    | { readonly ok: false; readonly reason: 'blocked' | 'not_adjacent' | 'unknown_city' | 'same_city' };

/**
 * 兩城切換：只允許相鄰一跳（M2 不經驛站兩跳）；目的地為敵對城回傳 blocked。
 * 純函式，不讀存檔；通勤判定沿用 CityTravelRange（P23-C02）。
 */
export function switchCityHubCity(
    cities: readonly CityProfile[],
    currentCityId: string,
    targetCityId: string,
    hostileCityIds?: ReadonlySet<string>,
): CityHubSwitchResult {
    const nodes: TravelCityNode[] = cities.map(c => ({ cityId: c.cityId, adjacency: c.adjacency }));
    const r = resolveCityTravel(nodes, currentCityId, targetCityId, { hostileCityIds });
    if (r.status === 'ok') return { ok: true, cityId: targetCityId };
    if (r.status === 'blocked') return { ok: false, reason: 'blocked' };
    if (r.status === 'outOfRange') return { ok: false, reason: 'not_adjacent' };
    return { ok: false, reason: r.reason };
}
