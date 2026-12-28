/**
 * SeasonFriendshipFullToast — 本季好感已滿時的提示條（聊天、戰鬥、任務等所有來源共用；每人每季一次由 session 控制）。
 */
import { GAME_SESSION_EVENTS } from '../../core/managers/GameSession';
import { services } from '../../core/managers/ServiceLoader';
import { showUiToast } from '../kit/UiStatus';

let installed = false;

/** 安裝一次，之後跨場景有效 */
export function installSeasonFriendshipFullToast(): void {
    if (installed) return;
    installed = true;
    services().event.on(GAME_SESSION_EVENTS.SeasonFriendshipFull, () => {
        showUiToast({ key: 'friendship.season-full', text: { key: 'ui.friendship.season_full', zhTW: '這一季你們已經很熟了，下季再聚' }, seconds: 3 } as Parameters<typeof showUiToast>[0]);
    });
}
