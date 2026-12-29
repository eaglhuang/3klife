/**
 * StreetWishClaimHint — 街上領生活心願失敗時的說明文字（純邏輯，不依賴 cc）
 *
 * 職責：把 GameSession.claimLifeWish 的失敗原因轉成一句提示，交給注入的 announce 顯示。
 * 不負責：判斷能不能領（GameSession.claimLifeWish）、畫圖（StreetQHeadProto）。
 *
 * 原因對照：
 * - alreadyClaimed：已領過（領取窗口內連點時按鈕仍可按）→ 說明
 * - notDone：條件未達成（狀態過期）→ 說明
 * - noWish：沒有心願，屬正常不可領 → 不跳
 */

export type WishClaimFailReason = 'noWish' | 'alreadyClaimed' | 'notDone';

const HINT_ZH: Record<'alreadyClaimed' | 'notDone', { key: string; zh: string }> = {
    alreadyClaimed: { key: 'life.wish.already_claimed_r45', zh: '這位武將的心願已經領過了。' },
    notDone: { key: 'life.wish.not_done_r45', zh: '心願條件還沒達成，先把它完成再來領。' },
};

/** 回傳要顯示的說明；不需要說明的原因（noWish、成功、未知）回 null */
export function wishClaimHintFor(
    reason: WishClaimFailReason | undefined,
    tr: (key: string, zh: string) => string,
): string | null {
    if (reason !== 'alreadyClaimed' && reason !== 'notDone') return null;
    const hint = HINT_ZH[reason];
    return tr(hint.key, hint.zh);
}

/** 失敗且需要說明時呼叫 announce 一次；其餘情況不呼叫 */
export function announceWishClaimFailure(
    reason: WishClaimFailReason | undefined,
    tr: (key: string, zh: string) => string,
    announce: (text: string) => void,
): void {
    const text = wishClaimHintFor(reason, tr);
    if (text) announce(text);
}
