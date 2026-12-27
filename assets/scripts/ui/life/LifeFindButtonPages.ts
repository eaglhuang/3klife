/**
 * LifeFindButtonPages — 「找人」鈕在哪些頁面要顯示（純函式，不依賴 cc）
 *
 * 規則：大街與店內的生活層畫面都顯示；疊著下列「不放」的頁面、抽屜開著、或正在進行中的流程（結親、奇遇、首訪、跳過確認、店內交易）時隱藏。
 * 「要放」的頁面（全城圖、作品、市集、公示欄、馬廄、劇情、雜貨店等；來信頁例外，蓋版時隱藏）不擋找人鈕，找人鈕會蓋在它們上面。
 * 節點名與 LifeProtoScene 開頁時用的 name 一致。
 */

/** 疊著這些頁面時隱藏找人鈕（找人頁自己也在內） */
export const FIND_BUTTON_HIDE_PAGES: readonly string[] = [
    'LifeCityPeople',
    'LifeFindPage',
    'LifeWorkSendPage',
    'LifeProfilePage',
    'LifeSkillPractice',
    'LifeShopGame',
    'LifeEncounter',
    'LifeHorseEvent',
    'LifeShopPanel',
    'ShopRoster',
    'CookingShopPanel',
    'LifeWeekStory',
    // 蓋版的來信頁不浮找人鈕（仍列在下面的可關頁面裡）
    'LifeLettersPage',
];

/** 疊著、點「帶我去」時要先關掉的頁面（有各自的 close 才會被關） */
export const FIND_BUTTON_SHOW_PAGES: readonly string[] = [
    'LifeWorksPanel',
    'LifeCityMapPanel',
    'GroceryShopPanel',
    'LifeMarketSell',
    'LifeListingBoard',
    'LifeStable',
    'FigureStory',
    'MindMailboxPanel',
    'LifeLettersPage',
];

export interface FindButtonVisibilityInput {
    /** 目前是否在生活圈的大街或店內（只有從大廳進來的畫面有找人鈕） */
    street: boolean;
    /** 進行中的流程（結親、奇遇、首訪、跳過確認、店內交易、街上對話等）：不放 */
    blocked: boolean;
    /** 抽屜（場景面板）是否開著 */
    drawerOpen: boolean;
    /** 目前掛在場景下、且 active 的頁面節點名 */
    openNames: readonly string[];
}

export function findButtonVisible(v: FindButtonVisibilityInput): boolean {
    if (!v.street || v.blocked || v.drawerOpen) return false;
    for (let i = 0; i < v.openNames.length; i++) {
        if (FIND_BUTTON_HIDE_PAGES.indexOf(v.openNames[i]) >= 0) return false;
    }
    return true;
}

/** 點「帶我去」時，下面還開著、要先關掉的頁面名（依 FIND_BUTTON_SHOW_PAGES 的順序） */
export function findPagesToClose(openNames: readonly string[]): string[] {
    return FIND_BUTTON_SHOW_PAGES.filter((n) => openNames.indexOf(n) >= 0);
}

export type VisitPlan =
    | { kind: 'scene'; sceneId: string }
    | { kind: 'away' }
    | { kind: 'none' };

/**
 * 「帶我去／visitGeneral」的判斷：在街上（或店內）找得到且有地點 → 去那一處；
 * 是不在街上的家臣（awayIds）→ 只能回報不在街上；其餘找不到 → 回報找不到行蹤。
 * venueOf 回傳此人目前的地點（玩家指派、需求改道後的實際地點），沒有就用他在街上的場景。
 */
export function planVisit(
    lifeId: string,
    onStreet: readonly { id: string; sceneId: string }[],
    venueOf: (id: string) => string | null | undefined,
    awayIds: readonly string[],
): VisitPlan {
    const a = onStreet.find((x) => x.id === lifeId);
    if (!a) return awayIds.indexOf(lifeId) >= 0 ? { kind: 'away' } : { kind: 'none' };
    const sceneId = venueOf(lifeId) || a.sceneId;
    return sceneId ? { kind: 'scene', sceneId } : { kind: 'none' };
}

/**
 * 「看戲」去的場景：戲在哪就去哪（showSceneId），不依領頭人的店選擇（plan.sceneId）改去別處；
 * 沒給戲的場景（一般帶我去）就用 plan 的場景。
 */
export function visitSceneOf(plan: Extract<VisitPlan, { kind: 'scene' }>, showSceneId?: string): string {
    return showSceneId || plan.sceneId;
}
