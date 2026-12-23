/**
 * LifeShopGameExit — 店內小玩法「離開／結算」的狀態（純邏輯，不依賴 cc）
 *
 * 規則（查自 LifeShopGamePanel、LifeCookingShopPanel、LifeSkillPracticePanel）：
 *  - 次數與獎勵只在結算時才扣、才入帳：店面玩法在 finish() 送出 settle（applyLifeSkillPractice 扣次數）；
 *    練習面板在 settleWith() 才 applyLifeSkillPractice；做菜在收工且有成績時才 onDone(result) 入帳。
 *  - 所以「開始前離開」「進行中離開」都不會走到結算：不扣次數、不給獎。
 *  - 離開只生效一次（連點不重複）；離開後不再開結算頁，但已送出的結算照常入帳（不重送）。
 */
export class ShopGameExit {
    private closedNow = false;
    private finishedNow = false;

    /** 離開：只有第一次回 true（呼叫端據此拆面板、停計時器） */
    public close(): boolean {
        if (this.closedNow) return false;
        this.closedNow = true;
        return true;
    }

    /** 進入結算：離開後或已結算過都回 false（呼叫端不可再送 settle） */
    public beginFinish(): boolean {
        if (this.closedNow || this.finishedNow) return false;
        this.finishedNow = true;
        return true;
    }

    /** 離開後不再顯示結算頁（已送出的結算仍會入帳） */
    public get isClosed(): boolean {
        return this.closedNow;
    }

    public get isFinished(): boolean {
        return this.finishedNow;
    }
}
