/**
 * AccountPageView — 帳號頁「帳號安全」一頁的版面資料（PROG-2-12787）
 *
 * 只產出三列的純資料（引繼碼／Apple／Google）。
 * 畫面節點待 Cocos 實作；入口不接線，開關 ACCOUNT_PAGE_ENABLED 仍為關閉。
 */
import { type BindState, bindStateText, rewardText } from './AccountPageModel';

export interface AccountSafetyState {
    readonly code: BindState;
    readonly apple: BindState;
    readonly google: BindState;
}

export interface AccountSafetyRow {
    readonly key: 'code' | 'apple' | 'google';
    readonly label: string;
    readonly statusText: string;
    readonly rewardText: string;
}

/** 帳號安全一頁的三列，順序固定：引繼碼、Apple、Google */
export function buildAccountRows(state: AccountSafetyState): AccountSafetyRow[] {
    return [
        { key: 'code', label: '引繼碼', statusText: bindStateText(state.code), rewardText: rewardText(false) },
        { key: 'apple', label: 'Apple', statusText: bindStateText(state.apple), rewardText: rewardText(false) },
        { key: 'google', label: 'Google', statusText: bindStateText(state.google), rewardText: rewardText(false) },
    ];
}
