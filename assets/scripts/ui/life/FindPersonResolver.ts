// @spec-source → Q版社會總規格書 QSOC-01 第 4.3 節（搜尋武將）、第 5.2 節（情報等級）；PROG-2-10212
/**
 * FindPersonResolver — 「找人」分頁：依情報等級決定每位武將顯示什麼（純邏輯，不依賴 cc）
 *
 * 職責：intel 值換等級、熟人例外（+1 級、上限 Lv5）、搜尋（名、拼音、勢力、官職）、
 *       把「武將實際所在」過濾成該等級看得到的內容與可跳的目標。
 * 不負責：武將真正在哪個場景（WP3 作息引擎提供；本包只收假資料）、情報值怎麼升（QSOC-01 第 5.3 節）。
 * 重點：低等級的結果「不帶」不該知道的欄位（Lv0 沒有 sceneId、Lv1 沒有場景），避免 UI 誤顯示洩漏。
 */
import type { SceneRegistry } from './SceneRegistry';
import type { ItineraryEntry, Whereabouts } from '../../core/life/LifeWhereabouts';

export type IntelLevel = 0 | 1 | 2 | 3 | 4 | 5;

/** intel 值門檻（QSOC-01 第 5.2 節，PM 暫定；正式值日後由 life-intel-levels.json 提供） */
export const DEFAULT_INTEL_THRESHOLDS: readonly number[] = [0, 10, 25, 45, 65, 85];

/** 友誼達此值（含）以上視為熟人（好感段「熟識」下限，affinity-line-stages.json）：知道他在哪一區 */
export const ACQUAINTANCE_FRIENDSHIP = 20;

/** 友誼達此值（含）以上視為知己（好感段「至交」下限）：知道確切地點 */
export const CONFIDANT_FRIENDSHIP = 80;

export interface FindPersonEntry {
    generalId: string;
    /** 名字的 i18n key（武將資料接上前用假資料） */
    nameKey: string;
    pinyin: string;
    /** 勢力、官職的 i18n key */
    factionKey: string;
    officeKey: string;
    /** 友誼值（-100～100） */
    friendship: number;
    hasBond: boolean;
    /** 此刻實際所在場景（WP3 提供，這裡先吃假資料） */
    sceneId: string;
    /** 此刻活動（符號組 id，例如 S04） */
    activityId: string;
    /** 下一時段預測場景 */
    nextSceneId?: string;
    /** 自家麾下：一律知道確切地點（總 PM 12/17 裁定，取代 11/28 的低情報隱藏） */
    isOwnVassal?: boolean;
    /** 本季在茶館打聽過：知道確切地點 */
    inquired?: boolean;
    /** 行蹤（LifeWhereabouts.whereaboutsOf）：不在街上就只給在哪與何時回來；沒給＝在街上 */
    whereabouts?: Whereabouts | null;
    /** 本日行程（LifeWhereabouts.dayItinerary）；沒給就不顯示行程 */
    itinerary?: ItineraryEntry[];
    /** 名字旁小頭像的外框（共用頭像框由別組提供）；沒給就不畫 */
    avatarFrame?: string;
}

/** 要跳去哪：focus=center 鏡頭置中、actor 對焦該武將、none 不特別對焦 */
export interface FindJumpTarget {
    sceneId: string;
    focus: 'center' | 'actor' | 'none';
}

export interface FindResultView {
    generalId: string;
    /** 名字的 i18n key（由 UI 翻譯） */
    nameKey: string;
    /** 實際套用的等級（含熟人加成） */
    level: IntelLevel;
    friendBoost: boolean;
    /** 「在哪」文字的 i18n key 與參數 key（參數是要再翻譯的 i18n key） */
    locationTextKey: string;
    locationArgKeys: string[];
    /** Lv2 場景名後面的「？」符號 */
    questionMark: boolean;
    showAvatar: boolean;
    /** Lv4 以上才有 */
    activityId?: string;
    /** Lv5 才有（下一時段預測） */
    nextSceneNameKey?: string;
    /** null＝這個等級沒有可跳的地方（Lv0） */
    jump: FindJumpTarget | null;
    /** 不在街上：在哪（地點翻譯鍵代碼）、何時回來（翻譯鍵與參數）；沒有＝在街上。沒有「帶我去」 */
    away?: { placeKey: string; backKey: string; backArgs: string[] };
    /** 本日行程（在街上才有）：每段的場景名翻譯鍵，current 表示目前時段 */
    itinerary?: { slot: number; endSlot: number; sceneNameKey: string; current: boolean }[];
    /** 小頭像外框（沒給就不畫） */
    avatarFrame?: string;
}

/** 何時回來的翻譯鍵：季數（1 季用「下一季」）優先，其次小時，都沒有就「未定」 */
export function backKeyOf(w: Whereabouts): { backKey: string; backArgs: string[] } {
    if (w.backInSeasons !== null) {
        return w.backInSeasons <= 1
            ? { backKey: 'life.where.back_next_season', backArgs: [] }
            : { backKey: 'life.where.back_seasons', backArgs: [String(w.backInSeasons)] };
    }
    if (w.backInHours !== null) return { backKey: 'life.where.back_hours', backArgs: [String(w.backInHours)] };
    return { backKey: 'life.where.back_unknown', backArgs: [] };
}

export function intelLevelFromValue(intel: number, thresholds: readonly number[] = DEFAULT_INTEL_THRESHOLDS): IntelLevel {
    let level = 0;
    for (let i = 0; i < thresholds.length && i <= 5; i++) {
        if (intel >= thresholds[i]) level = i;
    }
    return level as IntelLevel;
}

export function isAcquaintance(entry: Pick<FindPersonEntry, 'friendship' | 'hasBond'>): boolean {
    return entry.friendship >= ACQUAINTANCE_FRIENDSHIP || entry.hasBond;
}

/** 熟人例外：顯示等級比自己情報等級高 1 級，最高 Lv5 */
export function effectiveIntelLevel(baseLevel: IntelLevel, acquaintance: boolean): IntelLevel {
    return Math.min(5, baseLevel + (acquaintance ? 1 : 0)) as IntelLevel;
}

/** 搜尋用的翻譯函式；未傳入時以 key 本身比對（測試與無語系情境） */
export type FindTranslate = (key: string) => string;

export function matchesQuery(entry: FindPersonEntry, query: string, t: FindTranslate = (k) => k): boolean {
    const q = query.trim().toLowerCase();
    if (q.length === 0) return true;
    return t(entry.nameKey).toLowerCase().includes(q)
        || entry.pinyin.toLowerCase().includes(q)
        || t(entry.factionKey).toLowerCase().includes(q)
        || t(entry.officeKey).toLowerCase().includes(q);
}

export class FindPersonResolver {
    public constructor(
        private readonly _registry: SceneRegistry,
        private readonly _thresholds: readonly number[] = DEFAULT_INTEL_THRESHOLDS,
    ) {}

    public levelOf(intel: number): IntelLevel {
        return intelLevelFromValue(intel, this._thresholds);
    }

    public resolve(entry: FindPersonEntry, playerIntel: number): FindResultView {
        const boost = isAcquaintance(entry);
        const base = this.levelOf(playerIntel);
        // 不靠情報就知道的部分：麾下／打聽過／知己＝確切地點，熟人＝哪一區；情報（大牢問出來的）再往上加
        const known = entry.isOwnVassal || entry.inquired || entry.hasBond || entry.friendship >= CONFIDANT_FRIENDSHIP
            ? 3 : (boost ? 1 : 0);
        const level = Math.max(known, effectiveIntelLevel(base, boost)) as IntelLevel;
        const friendBoost = boost && level > base;
        const view: FindResultView = {
            generalId: entry.generalId,
            nameKey: entry.nameKey,
            level,
            friendBoost,
            locationTextKey: 'life.panel.find.cityOnly',
            locationArgKeys: [],
            questionMark: false,
            showAvatar: false,
            jump: null,
        };
        if (entry.isOwnVassal) view.showAvatar = true; // 家臣的臉與名永遠可見
        if (entry.avatarFrame) view.avatarFrame = entry.avatarFrame;
        if (entry.whereabouts && entry.whereabouts.away) {
            // 不在街上：只給在哪與何時回來，不給跳轉（沒有「帶我去」）
            view.away = { placeKey: entry.whereabouts.placeKey ?? '', ...backKeyOf(entry.whereabouts) };
            view.locationTextKey = 'life.where.away';
            view.locationArgKeys = [];
            return view;
        }
        if (entry.itinerary && entry.itinerary.length > 0) {
            view.itinerary = entry.itinerary.map((e) => ({
                slot: e.slot,
                endSlot: e.endSlot,
                sceneNameKey: this._registry.getScene(e.sceneId)?.nameKey ?? '',
                current: e.current,
            }));
        }
        const scene = this._registry.getScene(entry.sceneId);
        if (level === 0 || !scene) return view;

        if (level === 1) {
            const area = this._registry.getArea(scene.areaId);
            const first = this._registry.firstSceneOfArea(scene.areaId);
            if (!area || !first) return view;
            view.locationTextKey = 'life.panel.find.inArea';
            view.locationArgKeys = [area.nameKey];
            view.jump = { sceneId: first.id, focus: 'center' };
            return view;
        }

        view.locationTextKey = 'life.panel.find.inScene';
        view.locationArgKeys = [scene.nameKey];
        view.questionMark = level === 2;
        view.showAvatar = level >= 3 || entry.isOwnVassal === true;
        view.jump = { sceneId: scene.id, focus: level >= 3 ? 'actor' : 'none' };
        if (level >= 4) view.activityId = entry.activityId;
        if (level >= 5 && entry.nextSceneId) {
            const next = this._registry.getScene(entry.nextSceneId);
            if (next) view.nextSceneNameKey = next.nameKey;
        }
        return view;
    }

    public search(entries: readonly FindPersonEntry[], query: string, playerIntel: number, t?: FindTranslate): FindResultView[] {
        return entries
            .filter((e) => matchesQuery(e, query, t))
            .map((e) => this.resolve(e, playerIntel));
    }
}

/** 假資料：先讓「找人」分頁能試用；WP3 作息引擎接上後換成真實所在 */
export const FAKE_FIND_ROSTER: readonly FindPersonEntry[] = [
    { generalId: 'zhangfei', nameKey: 'life.find.name.zhangfei', pinyin: 'zhangfei', factionKey: 'life.faction.shu', officeKey: 'life.office.zhangfei', friendship: 45, hasBond: true, sceneId: 'mkt_tavern', activityId: 'S04', nextSceneId: 'home_nursery' },
    { generalId: 'zhugeliang', nameKey: 'life.find.name.zhugeliang', pinyin: 'zhugeliang', factionKey: 'life.faction.shu', officeKey: 'life.office.zhugeliang', friendship: 10, hasBond: false, sceneId: 'mkt_teahouse', activityId: 'S10', nextSceneId: 'gov_strategy' },
    { generalId: 'guanyu', nameKey: 'life.find.name.guanyu', pinyin: 'guanyu', factionKey: 'life.faction.shu', officeKey: 'life.office.guanyu', friendship: 20, hasBond: true, sceneId: 'mil_barracks', activityId: 'S02', nextSceneId: 'out_river' },
    { generalId: 'zhaoyun', nameKey: 'life.find.name.zhaoyun', pinyin: 'zhaoyun', factionKey: 'life.faction.shu', officeKey: 'life.office.zhaoyun', friendship: 5, hasBond: false, sceneId: 'mil_arena', activityId: 'S49', nextSceneId: 'mil_range' },
    { generalId: 'caocao', nameKey: 'life.find.name.caocao', pinyin: 'caocao', factionKey: 'life.faction.wei', officeKey: 'life.office.caocao', friendship: -10, hasBond: false, sceneId: 'gov_hall', activityId: 'S08', nextSceneId: 'home_garden' },
    { generalId: 'zhouyu', nameKey: 'life.find.name.zhouyu', pinyin: 'zhouyu', factionKey: 'life.faction.wu', officeKey: 'life.office.zhouyu', friendship: 0, hasBond: false, sceneId: 'edu_music', activityId: 'S18', nextSceneId: 'mkt_theater' },
    { generalId: 'diaochan', nameKey: 'life.find.name.diaochan', pinyin: 'diaochan', factionKey: 'life.faction.qun', officeKey: 'life.office.diaochan', friendship: 35, hasBond: false, sceneId: 'mkt_theater', activityId: 'S18', nextSceneId: 'home_garden' },
    { generalId: 'huatuo', nameKey: 'life.find.name.huatuo', pinyin: 'huatuo', factionKey: 'life.faction.qun', officeKey: 'life.office.huatuo', friendship: 15, hasBond: false, sceneId: 'mkt_clinic', activityId: 'S23', nextSceneId: 'mkt_pharmacy' },
];
