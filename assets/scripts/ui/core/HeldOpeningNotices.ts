/**
 * HeldOpeningNotices — 開場與教學期間壓著沒發的通知（紅顏、子嗣名字）。
 * 放在模組裡（比照 chronicleCarry）：轉向重載大廳場景時不跟著丟；不是轉向進大廳就清掉。只在記憶體，不進存檔。
 */
export const heldOpeningNotices: { beauty: string | null; starterYouth: string | null } = { beauty: null, starterYouth: null };

export function clearHeldOpeningNotices(): void {
    heldOpeningNotices.beauty = null;
    heldOpeningNotices.starterYouth = null;
}
