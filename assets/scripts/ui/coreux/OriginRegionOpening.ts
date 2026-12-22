// @spec-source → 選地區、選出身新畫面（總 PM 2026-12-17）；舊檔相容見 OriginRegionPick.effectivePlayerSeat
/**
 * OriginRegionOpening — 「先選地區、再選出身」的接線（不改 LobbyScene 本體）。
 *
 * - 選定：寫出身與根據地（分開存），存檔後才回呼接開場；開局禮物改在新局開好後才發（見 DestinyOpeningController.onNewGame）。
 * - 沒有跳過。舊存檔（只有出身、沒有根據地欄位）照舊用出身推根據地，不受影響。
 * - LobbyScene 只需在 _finishIntro 呼叫 openOriginRegionPick 一行（等輪到改大廳檔時接上；也要略過已選過出身的舊檔）。
 */
import type { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { OriginPickPage } from './OriginPickPage';

/** 這個存檔是否還沒選過出身（新局，或舊檔開場尚未播完）；已選過的不再問 */
export function needsOriginPick(playerOriginId: string | null | undefined): boolean {
    return !playerOriginId;
}

export function openOriginRegionPick(parent: Node, done: () => void): OriginPickPage {
    const session = services().session;
    const page = new OriginPickPage(parent, (result) => {
        session.setPlayerOriginId(result.playerOriginId);
        session.setPlayerSeatId(result.seatId);
        // 只記出身與根據地；禮物等新局開好才發（DestinyOpeningController.onNewGame），否則會被 startNewGame 洗掉
        void Promise.resolve()
            .then(() => session.save())
            .catch(() => undefined)
            .then(done);
    }, (key, ...args) => { try { return services().i18n.t(key, ...args); } catch { return key; } });
    page.open();
    page.node.setSiblingIndex(parent.children.length - 1);
    return page;
}
