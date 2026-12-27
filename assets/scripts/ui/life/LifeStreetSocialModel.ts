/**
 * LifeStreetSocialModel.ts — 正式大街（LifeProtoScene）人際選單／結親標記／需求走店的純判斷（無 cc 依賴、無中文）。
 *
 * id 慣例：街上用生活 id（底線，liu_bei），名冊／好感／結親用連字號（liu-bei）。
 * 這裡的反查一律把底線與連字號視為同一人，避免標記、泡泡對不回街上的人。
 */
import { DEFAULT_STREET_NEED, NEED_KEYS, pickNeedVenue } from './StreetNeedBook';
import type { NeedKey, NeedValues, StreetNeedConfig } from './StreetNeedBook';

/** 兩種 id 寫法統一成連字號 */
export function normalizeGeneralId(id: string): string {
    return (id ?? '').trim().replace(/_/g, '-');
}

export function sameGeneralId(a: string, b: string): boolean {
    const na = normalizeGeneralId(a);
    return na !== '' && na === normalizeGeneralId(b);
}

/** 由名冊 id（或生活 id，兩種寫法都可）找街上武將的生活 id；找不到回 undefined */
export function lifeIdOfGeneral(generalId: string, presentLifeIds: readonly string[]): string | undefined {
    return presentLifeIds.find((id) => sameGeneralId(id, generalId));
}

/**
 * 在城名單排序：已標記（首訪要找／有故事／有戲）或有事找你（待回應請求）的人並排最前，其餘照原順序。
 * requesterIds 是名冊 id；realIdOf 把街上生活 id 換成名冊 id。
 */
export function orderCityPeople<T extends { id: string; index: number }>(
    actors: readonly T[], markedLifeIds: readonly string[], requesterIds: readonly string[], realIdOf: (lifeId: string) => string,
): { actor: T; mark: boolean }[] {
    return actors
        .map((actor) => ({ actor, mark: markedLifeIds.indexOf(actor.id) >= 0 || requesterIds.some((r) => sameGeneralId(r, realIdOf(actor.id))) }))
        .sort((x, y) => Number(y.mark) - Number(x.mark) || x.actor.index - y.actor.index);
}

/** 頭上標記：功能旗標關閉時一律不顯示 */
export function visibleBondBadge(bondsEnabled: boolean, badge: string | undefined): string | undefined {
    return bondsEnabled && badge ? badge : undefined;
}

/** 人際選單的結親／知己鈕圖示：旗標關閉時不給（選單其餘照常） */
export function bondButtonIcon(bondsEnabled: boolean, offerIcon: string | undefined): string | undefined {
    return bondsEnabled && offerIcon ? offerIcon : undefined;
}

export type BirthBubbleTarget = { kind: 'head'; lifeId: string } | { kind: 'toast' };

/** 生子泡泡：父方在街上就冒在頭上，否則改用 SHOW_TOAST；旗標關閉不出現 */
export function birthBubbleTarget(bondsEnabled: boolean, parentId: string, presentLifeIds: readonly string[]): BirthBubbleTarget | null {
    if (!bondsEnabled) return null;
    const lifeId = lifeIdOfGeneral(parentId, presentLifeIds);
    return lifeId ? { kind: 'head', lifeId } : { kind: 'toast' };
}

/** 需求面板／人際選單／結親面板不能和這些疊在一起（呼叫端把場景現況填進來） */
export interface SocialBlockFlags {
    /** 說話頁、提親頁、喜酒、送禮、奇遇、店內面板等任一開著 */
    overlayOpen: boolean;
    /** 首訪任務帶路或找人階段 */
    firstVisitActive: boolean;
    /** 正在抓起／拖曳武將 */
    grabbing: boolean;
    /** 不在大街（在店內場景） */
    offStreet: boolean;
}

export function isSocialBlocked(f: SocialBlockFlags): boolean {
    return f.overlayOpen || f.firstVisitActive || f.grabbing || f.offStreet;
}

/** 進某店能回升哪些需求 */
export function needsSatisfiedAt(venueId: string, cfg: StreetNeedConfig = DEFAULT_STREET_NEED): NeedKey[] {
    return NEED_KEYS.filter((k) => cfg.needScenes[k].indexOf(venueId) >= 0);
}

/** 低於門檻中最低的一項（與 StreetNeedBook.lowest 同規則，供只有數值時使用） */
export function lowestNeedOf(values: Readonly<NeedValues>, cfg: StreetNeedConfig = DEFAULT_STREET_NEED): NeedKey | undefined {
    let best: NeedKey | undefined;
    NEED_KEYS.forEach((k) => {
        if (values[k] >= cfg.lowThreshold) return;
        if (best === undefined || values[k] < values[best]) best = k;
    });
    return best;
}

export interface NeedVenueActor {
    id: string;
    /** 玩家下了指令（抓放指派）：不改 */
    ordered: boolean;
    /** 原本要去的店（指令或 snapshot 的結果） */
    baseVenue: string;
    lowNeed?: NeedKey;
}

export interface NeedVenueScene {
    id: string;
    capacity: number;
    openSlots: readonly number[];
}

/**
 * 低需求走店：順序＝玩家指令 > 低需求 > 原本 snapshot 選擇。
 * 只改「沒有指令、有低需求、原本不在對應店」的人；對應店必須營業（openSlots 含 slot）且沒客滿。
 * 回傳 id → 新店 id（沒改的人不在表內）。rngOf 要穩定（同輸入同結果）。
 */
export function planNeedVenues(
    actors: readonly NeedVenueActor[],
    scenes: readonly NeedVenueScene[],
    slot: number,
    rngOf: (actorId: string) => number,
    cfg: StreetNeedConfig = DEFAULT_STREET_NEED,
): Record<string, string> {
    const sceneById: Record<string, NeedVenueScene> = {};
    scenes.forEach((s) => { sceneById[s.id] = s; });
    const occ: Record<string, number> = {};
    actors.forEach((a) => { occ[a.baseVenue] = (occ[a.baseVenue] ?? 0) + 1; });
    const out: Record<string, string> = {};
    const order = actors.slice().sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    order.forEach((a) => {
        if (a.ordered || !a.lowNeed) return;
        if (cfg.needScenes[a.lowNeed].indexOf(a.baseVenue) >= 0) return;
        const open = Object.keys(sceneById).filter((id) => {
            const s = sceneById[id];
            return s.openSlots.indexOf(slot) >= 0 && (occ[id] ?? 0) < s.capacity;
        });
        const pick = pickNeedVenue(a.lowNeed, open, () => rngOf(a.id), cfg);
        if (!pick) return;
        occ[a.baseVenue] = Math.max(0, (occ[a.baseVenue] ?? 0) - 1);
        occ[pick] = (occ[pick] ?? 0) + 1;
        out[a.id] = pick;
    });
    return out;
}
