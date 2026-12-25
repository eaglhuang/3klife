/**
 * OutingRevealGate.ts — 出巡盲盒開獎後的「點穿」時間閘（純邏輯，無 Cocos 依賴）
 *
 * 開獎瞬間（打開鈕連點兩下）第二下會點穿到後面的關閉類按鈕，玩家還沒看到獎品就被關掉。
 * 規則：開獎顯示後 IGNORE_MS 內的點擊一律忽略；過了時間，玩家「再點一次」才放行關閉。
 */

/** 開獎後忽略點擊的時間（毫秒） */
export const OUTING_REVEAL_IGNORE_MS = 600;

export class OutingRevealGate {
    private _armedAt: number | null = null;

    constructor(private readonly _ignoreMs: number = OUTING_REVEAL_IGNORE_MS) {}

    /** 獎品顯示出來的當下呼叫（now 為毫秒時間戳） */
    public arm(now: number): void { this._armedAt = now; }

    /** 離開獎品畫面或重置時呼叫 */
    public disarm(): void { this._armedAt = null; }

    /** 此刻的點擊是否放行（關閉類按鈕用）；沒武裝就放行 */
    public allow(now: number): boolean {
        if (this._armedAt === null) return true;
        return now - this._armedAt >= this._ignoreMs;
    }
}
