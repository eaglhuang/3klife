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

import wishesJson from '../../../resources/data/life-wishes.json';

/** 中文後備字串集中在 life-wishes.json 的 hintZh（key 對照；沒有譯文前照這個顯示） */
const HINT_ZH: Record<string, string> = (wishesJson as { hintZh: Record<string, string> }).hintZh;

const HINT_KEY: Record<'alreadyClaimed' | 'notDone', string> = {
    alreadyClaimed: 'life.wish.already_claimed_r45',
    notDone: 'life.wish.not_done_r45',
};

/** 回傳要顯示的說明；不需要說明的原因（noWish、成功、未知）回 null */
export function wishClaimHintFor(
    reason: WishClaimFailReason | undefined,
    tr: (key: string, zh: string) => string,
): string | null {
    if (reason !== 'alreadyClaimed' && reason !== 'notDone') return null;
    const key = HINT_KEY[reason];
    return tr(key, HINT_ZH[key]);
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
