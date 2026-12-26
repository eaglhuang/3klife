/**
 * 環形選單能不能開的純判斷（不碰 Cocos 節點）。
 * 泡泡、走路、互動中都不擋；只擋劇情、送禮、打工、帶路、拖曳、結婚頁等。
 */
export interface RingGateInput {
    /** 角色節點是否顯示中 */
    readonly viewActive: boolean;
    /** 目前場景是否為大街 */
    readonly onStreet: boolean;
    /** 送禮面板開著 */
    readonly giftOpen: boolean;
    /** 結婚頁開著 */
    readonly marriageOpen: boolean;
    /** 路人事件忙碌中 */
    readonly encounterBusy: boolean;
    /** 劇情主持人要求此人不開選單 */
    readonly storyBlocks: boolean;
    /** 劇情暫停（storyHold）中 */
    readonly storyHeld: boolean;
    /** 正被拖曳 */
    readonly grabbed: boolean;
    /** 正在打工演出 */
    readonly working: boolean;
    /** 正在帶路 */
    readonly escorting: boolean;
}

export function isRingBlocked(s: RingGateInput): boolean {
    return !s.viewActive || !s.onStreet || s.giftOpen || s.marriageOpen
        || s.encounterBusy || s.storyBlocks || s.storyHeld
        || s.grabbed || s.working || s.escorting;
}
