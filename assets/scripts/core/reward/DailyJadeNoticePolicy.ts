/**
 * DailyJadeNoticePolicy — 每日靈玉入帳後，要不要另跳一次「每日靈玉」領獎畫面（純邏輯，不 import 'cc'）
 *
 * 出巡來源的靈玉已列在出巡領獎畫面（OutingRewardPlan），這裡不再另跳，避免同一筆跳兩次。
 * 登入來源與沒帶 origin 的舊 payload 照舊跳。
 */

export interface DailyJadeNoticeInput {
    /** 入帳來源；出巡來源是 'outing'，其餘（含缺省）照舊跳 */
    origin?: string;
}

export function shouldShowDailyJadeNotice(payload: DailyJadeNoticeInput): boolean {
    return payload.origin !== 'outing';
}
