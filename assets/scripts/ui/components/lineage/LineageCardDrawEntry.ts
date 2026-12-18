/**
 * 傳承頁「抽傳承卡」小入口的純決策（不碰節點，好測）。
 * 入口只在呼叫端有給開啟函式時才出現；按下後開共用轉蛋（池未定時只顯示提示）。
 * 池未定：不扣費、不抽、不計保底（見 GachaFlowCoordinator 的守門）。
 */
export const LINEAGE_CARD_DRAW_LABEL_KEY = 'lineage.gacha.drawCard';
/** 池未定提示鍵（與 GachaFlowCoordinator 的 LINEAGE_CARD_POOL_UNDECIDED_KEY 相同） */
export const LINEAGE_CARD_UNDECIDED_NOTICE_KEY = 'gacha.lineage.undecided';
/** 旗標：跟隨 #4940；傳承卡池開放前維持開啟（按下只提示，不扣費不抽） */
export const LINEAGE_CARD_DRAW_ENABLED = true;

export interface LineageCardDrawEntry {
    visible: boolean;
    label: string;
}

/** 有開啟函式且旗標開著才顯示入口；沒有就整顆隱藏（不留空按鈕）。 */
export function lineageCardDrawEntry(onDraw: (() => void) | undefined, translate: (key: string) => string, enabled: boolean = LINEAGE_CARD_DRAW_ENABLED): LineageCardDrawEntry {
    return { visible: enabled && typeof onDraw === 'function', label: translate(LINEAGE_CARD_DRAW_LABEL_KEY) };
}

export interface LineageCardDrawPlan {
    openSharedGacha: boolean;
    noticeKey: string | null;
    spendAmount: number;
}

/** 按下入口後要做什麼：開共用轉蛋＋池未定提示；永遠不扣費。 */
export function lineageCardDrawPlan(enabled: boolean = LINEAGE_CARD_DRAW_ENABLED): LineageCardDrawPlan {
    if (!enabled) return { openSharedGacha: false, noticeKey: null, spendAmount: 0 };
    return { openSharedGacha: true, noticeKey: LINEAGE_CARD_UNDECIDED_NOTICE_KEY, spendAmount: 0 };
}
