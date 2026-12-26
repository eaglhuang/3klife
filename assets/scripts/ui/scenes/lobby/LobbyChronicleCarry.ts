/**
 * LobbyChronicleCarry — 季報轉向補開的記憶與判斷（不依賴 cc，測試可直接引用）。
 */

/** 轉向會重載場景：記住「季報還沒真的打開」，重載後補開（只在記憶體，不進存檔） */
export const chronicleCarry = { pending: false };

/** 玩家自己從信箱點「去看看」、季報還沒打開：不受換季自動窗序列的讓路限制（只在記憶體） */
export const chronicleManual = { pending: false };

/** 進大廳要不要自動開季報：換日首登；轉向重載只補開上次沒打開且仍未讀的 */
export function shouldOpenDailyChronicle(s: { newDay: boolean; rotated: boolean; carried: boolean; unread: boolean }): boolean {
    return s.rotated ? s.carried && s.unread : s.newDay;
}
