/**
 * 部署額度用完自動結束回合的提示與按鈕鎖定（純邏輯，不依賴 cc，PROG-2-10557）。
 *
 * 部署額度用完時 0.8 秒後自動結束回合（PROG-2-9397）。這段期間：
 * - 跳一句短提示，讓玩家知道不用再按；
 * - 結束回合鈕灰化並擋點擊，避免玩家等自動推進完才補按一下而多跳一回合（1→2→3）。
 * 委任（delegate）開啟時維持原本每次部署後自動推進，不顯示這句提示、不鎖按鈕。
 */

/** 部署額度用完提示的 i18n 鍵（四語系） */
export const AUTO_END_TURN_HINT_KEY = 'ui.battle.end_turn.auto_ending';

/** 是否顯示「兵力已部署完，即將自動結束回合」：額度用完且非委任 */
export function shouldShowAutoEndTurnHint(deployLimitReached: boolean, delegateEnabled: boolean): boolean {
    return deployLimitReached && !delegateEnabled;
}

/** 新手首戰第一次自動推進的說明鍵（四語系已在語系檔） */
export const TUTORIAL_AUTO_ADVANCE_KEY = 'battle.tutorial.auto_advance';

/**
 * 自動結束回合提示用哪句、放哪裡：新手首戰且還沒說明過 → 頂部說明「為什麼自己動了」一次；
 * 其餘沿用置中短提示。explained 為呼叫端記的「已說明過」旗標。
 */
export function pickAutoEndHint(tutorialBattle: boolean, explained: boolean): { key: string; placement: 'top' | 'center'; markExplained: boolean } {
    if (tutorialBattle && !explained) return { key: TUTORIAL_AUTO_ADVANCE_KEY, placement: 'top', markExplained: true };
    return { key: AUTO_END_TURN_HINT_KEY, placement: 'center', markExplained: false };
}

export interface EndTurnLockState {
    /** 部署額度用完、自動結束回合已排程但還沒觸發 */
    readonly autoEndPending: boolean;
    /** 自動結束回合已觸發、回合推進尚未收尾 */
    readonly autoAdvancing: boolean;
    /** 敵方回合行動中（isAdvancingTurn）；未傳入視為 false（PROG-2-11120） */
    readonly advancing?: boolean;
}

/** 結束回合鈕是否要灰化並擋點擊（敵方行動中、自動結束排程中皆鎖） */
export function isEndTurnLocked(state: EndTurnLockState): boolean {
    return state.autoEndPending || state.autoAdvancing || state.advancing === true;
}

/** 出陣鈕鎖定原因 → 按鈕短文字的 i18n 鍵（PROG-2-11123）；回合結算中等暫時狀態回 undefined，沿用「鎖定」 */
export function duelLockLabelKey(reason: string | null): string | undefined {
    if (reason === 'already-deployed') return 'battle.hud.duel_deployed';
    if (reason === 'front-blocked') return 'battle.hud.duel_front_full';
    if (reason === 'general-dead') return 'battle.hud.duel_general_dead';
    return undefined;
}

/**
 * 出陣（單挑）鈕文字：未鎖定顯示「出陣」；鎖定時只顯示單行鎖定文字（PROG-2-10828）。
 * 不再用換行拼「出陣\n鎖定」，避免按鈕內兩行擠壓。
 */
export function duelButtonLabel(name: string, locked: boolean, lockedText: string, fallbackLocked: string): string {
    if (!locked) return name;
    return lockedText || fallbackLocked;
}
