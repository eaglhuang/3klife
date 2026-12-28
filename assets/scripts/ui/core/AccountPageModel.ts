/**
 * AccountPageModel — 帳號頁純邏輯（PROG-2-12787）
 *
 * 不依賴 cc、不接登入或雲端服務。綁定狀態由呼叫端傳入，本檔只產出顯示文字與規則判斷。
 */

/** 正式開關，預設關閉；後端未就緒前不得開。關閉時帳號頁完全不出現。 */
export const ACCOUNT_PAGE_ENABLED = false;

export type BindState = 'unbound' | 'bound';

/** 綁定狀態文字：未綁定 → 「未設定」，已綁定 → 「已設定」 */
export function bindStateText(s: BindState): string {
    return s === 'bound' ? '已設定' : '未設定';
}

/** 帳號獎勵文字（尚未定案前一律顯示「待定」） */
export const ACCOUNT_REWARD_TEXT = '待定';
export const ACCOUNT_REWARD_CLAIMED_TEXT = '已領取';

export function rewardText(claimed: boolean): string {
    return claimed ? ACCOUNT_REWARD_CLAIMED_TEXT : ACCOUNT_REWARD_TEXT;
}

/**
 * 解除綁定一律需要二次確認。
 * 常數化是為了讓確認流程不能被個別畫面略過。
 */
export function unbindNeedsSecondConfirm(): true {
    return true;
}

/**
 * 解除後是否已沒有任何找回方式。
 * 傳入的是「解除後」的綁定狀態；三種方式皆未綁定時回傳 true。
 * 為 true 時確認畫面要寫明「解除後若無找回方式，換手機會無法接回進度」。
 */
export function unbindLeavesNoRecovery(boundMethods: { code: boolean; apple: boolean; google: boolean }): boolean {
    return !boundMethods.code && !boundMethods.apple && !boundMethods.google;
}

/** 第一年提醒（只出現一次） */
export const FIRST_YEAR_REMINDER = {
    title: '把進度保護好',
    body: '設定引繼碼，換手機或不小心刪掉遊戲，都能接回進度。',
    buttonPrimary: '現在設定',
    buttonLater: '之後再說',
} as const;

/** 第一年且未顯示過才顯示；之後不再出現 */
export function shouldShowFirstYearReminder(shownBefore: boolean, year: number): boolean {
    return year === 1 && !shownBefore;
}

/** 登入頁的忘記密碼說明 */
export const FORGOT_PASSWORD_NOTE = '忘記密碼只能在仍登入的手機上重設。';

/** 名帖頁文字 */
export const NAMECARD_SMALL_TEXT = '不要傳給別人';
export const NAMECARD_SAVE_BUTTON = '存到相簿';

/** 設定引繼碼成功後的導向：直接去名帖 */
export function afterCodeSetRoute(): 'namecard' {
    return 'namecard';
}
