// @spec-source → 使用者 12/20 裁決：兩位副將上場後依個性各放一次奧義與軍師戰法；實作卡 PROG-2-12597
/**
 * 副將自動施放時機（純函式，不碰戰場狀態）。
 *
 * 條件都設計成「單調」：一旦成立就一直成立，配合「各放一次」旗標，即使當下不能施放（還沒輪到玩家、沒有目標）
 * 也會在之後的回合補放，不會漏掉。
 * - 勇（Brave）：開戰（第 1 回合）
 * - 智（Wise）：第 3 回合起
 * - 忠（Loyal）：主將血量降到一半以下
 * - 玩（Playful）：固定種子決定的回合（第 2～6 回合），同一組陣容每次都一樣，防止讀檔刷時機
 */
export type DeputyPersonality = 'Loyal' | 'Brave' | 'Wise' | 'Playful';

export const DEPUTY_WISE_TURN = 3;
export const DEPUTY_LOYAL_HP_RATIO = 0.5;
export const DEPUTY_PLAYFUL_MIN_TURN = 2;
export const DEPUTY_PLAYFUL_MAX_TURN = 6;

/** FNV-1a 32 位雜湊（固定、不依賴任何亂數源） */
function hash32(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** 玩（Playful）副將的施放回合：由種子字串固定算出，介於 MIN 與 MAX 之間 */
export function playfulFireTurn(seedKey: string): number {
    const span = DEPUTY_PLAYFUL_MAX_TURN - DEPUTY_PLAYFUL_MIN_TURN + 1;
    return DEPUTY_PLAYFUL_MIN_TURN + (hash32(seedKey) % span);
}

export interface DeputyAutoCastContext {
    turn: number;
    /** 主將目前血量比例（0～1） */
    commanderHpRatio: number;
}

export function deputyShouldFire(personality: DeputyPersonality, ctx: DeputyAutoCastContext, seedKey: string): boolean {
    switch (personality) {
        case 'Brave':
            return ctx.turn >= 1;
        case 'Wise':
            return ctx.turn >= DEPUTY_WISE_TURN;
        case 'Loyal':
            return ctx.commanderHpRatio <= DEPUTY_LOYAL_HP_RATIO;
        case 'Playful':
            return ctx.turn >= playfulFireTurn(seedKey);
        default:
            return false;
    }
}
