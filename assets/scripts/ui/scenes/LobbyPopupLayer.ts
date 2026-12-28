// 大廳彈窗層序（PROG-2-11137，本次改為「彈窗一律在非彈窗節點之上」）：純函式，不碰 cc。
// 大廳殿內（LobbyHallHost）、城池、選將等底層宿主若在彈窗之後才掛載或被取回，會蓋住季報、日報、紅顏來信等彈窗。
// 這裡不再只看殿內，而是看「任何啟用中的非彈窗宿主」是否壓在彈窗之上；有的話，LobbyScene 把彈窗整批抬到最上層。

import { confirmModalNodeName } from '../components/ConfirmModalLogic';

/** 必須壓在大廳底層宿主之上的彈窗宿主，由下到上的相對層序（後面的在上面）。 */
export const LOBBY_POPUP_HOST_ORDER: readonly string[] = [
    'Year1GoalsHost',
    'RedFaceShowcaseHost',
    'SeasonChronicleHost',
    'DailyReportHost',
    'OpeningOfferHost',
    'LordInteractionHost',
    'PortraitMenuHost',
    'PortraitMissionHost',
    'SeasonNewsPopup',
    'RotateToLandscapeHost',
    // 戰後回大廳會依序彈的三個窗；之前不在名單內，殿內等底層宿主被抬起後會蓋住它們（俘虜處置看不到卻點得到）
    'DaughterRouteHost',
    'MarriageProposalHost',
    'PrisonerPopupHost',
    // 換季事件窗：季報信箱入口比它晚掛時會畫在窗上面
    'SeasonEventHost',
    'SeasonStoryHost',
    // 學府先生空位告示（程式建宿主，走大廳彈窗佇列）：要壓在底層宿主之上
    'AcademyReplacementNoticeHost',
    // 頓悟小卡：漏列時會被當成底層節點，俘虜窗被抬到它上面，第一下點擊落到俘虜窗（放最後＝最上）
    'EpiphanyCardPage',
];

/** 確認窗節點名帶 key（動態），用前綴認：它跟彈窗整批走、保持原相對順序，不可被當成底層而讓彈窗浮到暗幕上 */
export function isConfirmModalName(name: string): boolean {
    return name.startsWith(confirmModalNodeName(''));
}

/** 不算底層、也不被抬動的節點（提示條永遠在彈窗之上，不能因為彈窗抬起而被蓋住）。 */
export const LOBBY_LAYER_NEUTRAL_NODES: readonly string[] = ['ToastContainer'];

export interface LobbyLayerChild {
    readonly name: string;
    readonly active: boolean;
}

/**
 * 依目前子節點順序（由下到上），回傳要抬到最上層的彈窗宿主名單（依原本相對順序，新的在最後）。
 * 只要有「啟用中、非彈窗、非中性」的節點排在某個啟用中彈窗之上，就整批抬起所有啟用中彈窗；
 * 否則回空陣列。整批抬起可保持彈窗彼此的相對順序。
 */
export function planPopupsAboveHall(children: readonly LobbyLayerChild[], popupNames: readonly string[] = LOBBY_POPUP_HOST_ORDER): string[] {
    const popups = new Set(popupNames);
    const neutral = new Set(LOBBY_LAYER_NEUTRAL_NODES);
    const isPopup = (name: string): boolean => popups.has(name) || isConfirmModalName(name);
    const activePopupIndexes = children.map((c, i) => (c.active && isPopup(c.name) ? i : -1)).filter((i) => i >= 0);
    if (activePopupIndexes.length === 0) return [];
    const lowestPopup = activePopupIndexes[0];
    const covered = children.some((c, i) => i > lowestPopup && c.active && !isPopup(c.name) && !neutral.has(c.name));
    if (!covered) return [];
    return activePopupIndexes.map((i) => children[i].name);
}

/**
 * 這個宿主此刻是否被別的啟用中節點壓住（排在它之上、非提示條）。
 * 被壓住代表玩家看不到它，它的按鈕不能處理點擊（否則點空地會誤觸看不見的按鈕）。
 * 沒開（不在啟用狀態或不存在）也回 true：不能處理。
 */
export function isPopupCovered(children: readonly LobbyLayerChild[], hostName: string): boolean {
    const idx = children.findIndex((c) => c.name === hostName);
    if (idx < 0 || !children[idx].active) return true;
    const neutral = new Set(LOBBY_LAYER_NEUTRAL_NODES);
    return children.some((c, i) => i > idx && c.active && !neutral.has(c.name));
}

/**
 * 節點本身常駐啟用、真正看得見要看內容的宿主（PROG-2-12475）：LordInteractionHost 掛載後節點一直是 active，
 * 面板收起時不能算擋住底下的俘虜頁；否則它被抬到最上層後，俘虜頁會永遠判成「被蓋住」、點擊全被吞掉。
 */
export const CONTENT_GATED_LAYER_HOSTS: readonly string[] = ['LordInteractionHost'];

/**
 * 把子節點轉成「真正看得見」的版本：常駐宿主的 active 改看 contentShown（面板實際可見與否）。
 * 其餘節點照原樣。給 isPopupCovered／planPopupsAboveHall 用，不改節點本身。
 */
export function effectiveLayerChildren(
    children: readonly LobbyLayerChild[],
    contentShown: (name: string) => boolean,
): LobbyLayerChild[] {
    return children.map((c) => ({
        name: c.name,
        active: c.active && (!CONTENT_GATED_LAYER_HOSTS.includes(c.name) || contentShown(c.name)),
    }));
}

/** 要玩家做決定的彈窗：開著時不能再被日報之類的資訊頁蓋上去（日報蓋在俘虜處置上，選項看不到也點不到） */
export const LOBBY_DECISION_POPUP_HOSTS: readonly string[] = ['PrisonerPopupHost', 'DaughterRouteHost', 'MarriageProposalHost'];

/** 現在有沒有決定型彈窗開著；有的話日報不要自己跳出來（玩家之後仍可從信箱或「更多」手動開） */
export function isDecisionPopupOpen(children: readonly LobbyLayerChild[]): boolean {
    return children.some((c) => c.active && LOBBY_DECISION_POPUP_HOSTS.includes(c.name));
}

/** 大廳底層宿主：回大廳時會被抬到最上層，常駐入口要跟著回到它們上面。 */
export const LOBBY_BASE_HOSTS: readonly string[] = ['LobbyMainHost', 'LobbyHallHost'];

/**
 * 常駐入口（季報信箱）被啟用中的底層宿主蓋住時，回傳它該移到的 sibling index（緊貼最上面那個底層宿主之上，
 * 彈窗與整頁仍在它上面）；不用動回 -1。index 依 Cocos setSiblingIndex 語意（先移出再插入）。
 */
export function planEntryAboveBase(children: readonly LobbyLayerChild[], entryName: string): number {
    const entry = children.findIndex((c) => c.name === entryName);
    // 入口暫時隱藏也要移：整頁剛關掉那一幀它還沒恢復顯示，恢復時不會再重排
    if (entry < 0) return -1;
    let base = -1;
    children.forEach((c, i) => { if (c.active && LOBBY_BASE_HOSTS.includes(c.name)) base = i; });
    return base > entry ? base : -1;
}
