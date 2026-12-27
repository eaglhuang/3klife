// @spec-source → 選地區、選出身新畫面（總 PM 2026-12-17）；舊檔相容見 OriginRegionPick.effectivePlayerSeat
/**
 * OriginRegionOpening — 「先選地區、再選出身」的接線（不改 LobbyScene 本體）。
 *
 * - 選定：寫出身與根據地（分開存），發出存檔後接開場（最多等一下，不等死）；開局禮物改在新局開好後才發（見 DestinyOpeningController.onNewGame）。
 * - 沒有跳過。舊存檔（只有出身、沒有根據地欄位）照舊用出身推根據地，不受影響。
 * - LobbyScene 只需在 _finishIntro 呼叫 openOriginRegionPick 一行（等輪到改大廳檔時接上；也要略過已選過出身的舊檔）。
 */
import type { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { saveOrMoveOn } from '../core/DestinyOpeningController';
import { saveRetryFailedText } from '../core/LobbyOpeningPanels';
import { OriginPickPage } from './OriginPickPage';

/** 這個存檔是否還沒選過出身（新局，或舊檔開場尚未播完）；已選過的不再問 */
export function needsOriginPick(playerOriginId: string | null | undefined): boolean {
    return !playerOriginId;
}

/** 出生城三行介紹可不可以顯示：繁中一律可以；其他語系要自己的字串表有這個鍵（t() 會退回繁中，不能用它判斷） */
export function birthIntroReady(key: string): boolean {
    try {
        const i18n = services().i18n;
        return i18n.locale === 'zh-TW' || i18n.hasOwn(key);
    } catch { return true; }
}

export function openOriginRegionPick(parent: Node, done: () => void, notify: (message: string) => void): OriginPickPage {
    const session = services().session;
    const page = new OriginPickPage(parent, (result) => {
        session.setPlayerOriginId(result.playerOriginId);
        session.setPlayerSeatId(result.seatId);
        // 只記出身與根據地；禮物等新局開好才發（DestinyOpeningController.onNewGame），否則會被 startNewGame 洗掉
        // 存檔卡住也往下（1227-c）；失敗或逾時在背景重試，出身與根據地仍在記憶體，之後任何一次存檔都會帶上
        void saveOrMoveOn(() => session.save(), error => {
            console.warn('[OriginRegionOpening] 出身存檔重試仍失敗', error);
            notify(saveRetryFailedText());
        }, true).then(done);
    }, (key, ...args) => { try { return services().i18n.t(key, ...args); } catch { return key; } }, undefined, undefined, birthIntroReady);
    page.open();
    page.node.setSiblingIndex(parent.children.length - 1);
    return page;
}
