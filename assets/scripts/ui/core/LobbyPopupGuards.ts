// 大廳彈窗防疊加的純判斷（不碰 cc，可單元測試）；PROG-2-11844
// 事故：新手首年第一季，諸侯來訪面板（BlockInputEvents）疊在季末小報與季報上，擋住關閉鈕，卡死。

/** 判斷首年需要的最小 session 形狀（GameSession.gameTime 的子集） */
export interface FirstYearSessionLike {
    readonly gameTime: { readonly currentYear: number };
}

/** 新手首年（第 1 年）期間：諸侯來訪面板不顯示，等進入第 2 年再顯示 */
export function isLobbyFirstYearTutorial(session: FirstYearSessionLike): boolean {
    return session.gameTime.currentYear <= 1;
}
