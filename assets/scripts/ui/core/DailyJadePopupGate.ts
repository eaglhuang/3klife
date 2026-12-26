/**
 * DailyJadePopupGate — 每日靈玉領獎畫面何時可以開（純邏輯，不 import 'cc'）
 *
 * 靈玉在登入時就已入帳並存檔，這裡只等「畫面」：新玩家要等開場（宿命、選州、名將登場）、
 * 開場信、新手導覽都走完、大廳掛好才跳，不疊在開場第一畫面上。老帳號不經過這裡，照舊立刻跳。
 * 判斷條件與每日補給閘門相同，直接沿用 shouldPresentDailySubsidy。
 */
import { shouldPresentDailySubsidy, type DailySubsidyPopupContext } from './DailySubsidyPopupGate';
import type { RewardNotice } from '../../core/reward/RewardScreenLogic';

export type DailyJadePopupContext = DailySubsidyPopupContext;

/** 只有「有待顯示的靈玉畫面」且開場流程都結束時才開 */
export function shouldPresentDailyJade(context: DailyJadePopupContext): boolean {
    return shouldPresentDailySubsidy(context);
}

/**
 * 已入帳、還在等開啟的靈玉畫面。放在模組層級，轉向重載（場景重建）後仍保留；
 * 入帳本身已存檔，同日的 grantKey 擋重複領，所以這裡只存畫面，不影響發放。
 */
let heldNotice: RewardNotice | null = null;

export function holdDailyJadeNotice(notice: RewardNotice): void {
    heldNotice = notice;
}

export function peekDailyJadeNotice(): RewardNotice | null {
    return heldNotice;
}

export function releaseDailyJadeNotice(): void {
    heldNotice = null;
}
