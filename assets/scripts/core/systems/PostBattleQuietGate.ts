// @spec-source → 總 PM 裁決 12/16：戰後回大廳只留俘虜處置一個彈窗；日報、季報、紅顏來信改收進信箱亮點
/**
 * PostBattleQuietGate — 「戰後首次回大廳」彈窗靜默閘（純邏輯，不依賴 cc，可單元測試）。
 *
 * 打完仗回大廳，原本會連續疊：日報、季報、紅顏來信、紅顏池展示、俘虜處置。
 * 規則：剛從戰場回來時只留「俘虜處置」（要玩家抉擇）；日報／季報／紅顏來信改收進信箱（紅點，玩家自己點才開，
 * 內容與獎勵都還在）；紅顏池展示直接不顯示（之後仍可從大廳入口手動開）。
 * 一般進大廳（不是剛打完）照舊全部依序彈。
 *
 * 「剛從戰場回來」是記憶體內的一次性旗標：戰場返回大廳前 mark，大廳取用後 clear；重新整理頁面就不算。
 * 換季當下的季報（season-advance）不歸這裡管，照舊會跳。
 *
 * Unity 對照：像進場前的 PopupQueue 過濾器；宿主只問「這個彈窗現在開、進信箱、還是略過」。
 */

export type LobbyEntryPopup = 'dailyReport' | 'seasonChronicle' | 'openingOffer' | 'redFaceShowcase' | 'prisoner';

export type LobbyEntryDecision = 'openNow' | 'mailbox' | 'skip';

/** 一般進大廳的彈出順序（與舊流程一致：日報→季報→來信→紅顏池→俘虜） */
export const LOBBY_ENTRY_ORDER: readonly LobbyEntryPopup[] = ['dailyReport', 'seasonChronicle', 'openingOffer', 'redFaceShowcase', 'prisoner'];

export interface LobbyEntryPlan {
    openNow: LobbyEntryPopup[];
    mailbox: LobbyEntryPopup[];
    skip: LobbyEntryPopup[];
}

/** 單一彈窗的處置：afterBattle 只留俘虜，其餘三項進信箱、紅顏池展示略過 */
export function decideLobbyEntry(popup: LobbyEntryPopup, afterBattle: boolean): LobbyEntryDecision {
    if (!afterBattle) return 'openNow';
    switch (popup) {
        case 'prisoner': return 'openNow';
        case 'redFaceShowcase': return 'skip';
        default: return 'mailbox';
    }
}

/** 把待彈清單排成處置計畫（依固定順序、去重；不認得的項目忽略） */
export function planLobbyEntry(pending: readonly LobbyEntryPopup[], afterBattle: boolean): LobbyEntryPlan {
    const plan: LobbyEntryPlan = { openNow: [], mailbox: [], skip: [] };
    for (const popup of LOBBY_ENTRY_ORDER) {
        if (!pending.includes(popup)) continue;
        plan[decideLobbyEntry(popup, afterBattle)].push(popup);
    }
    return plan;
}

/**
 * 進大廳時日報／紅顏來信要怎麼處理：剛打完一律收進信箱（優先）；
 * 否則轉向重載不重播（略過）；其餘照舊彈。
 */
export function entryPopupAction(afterBattle: boolean, fromRotate: boolean): LobbyEntryDecision {
    if (afterBattle) return 'mailbox';
    return fromRotate ? 'skip' : 'openNow';
}

let returnFromBattle = false;

/** 戰場返回大廳前呼叫 */
export function markReturnFromBattle(): void { returnFromBattle = true; }
/** 只看不清（多個彈窗各自查詢時用） */
export function isReturnFromBattle(): boolean { return returnFromBattle; }
/** 大廳這一輪彈窗都排完後呼叫 */
export function clearReturnFromBattle(): void { returnFromBattle = false; }
