// @spec-source → 生活技能專屬玩法企劃表（docs/遊戲規格文件/系統規格書/生活技能專屬玩法企劃表.md）；派工-1217-1500 15:10 段 #1
/**
 * SkillPlayClock.ts — 玩家第一次操作前，玩法時間不走（純邏輯，不依賴 cc）
 *
 * 規則：一局開始後，玩家第一次按下或拖曳之前，玩法的 tick 不推進，倒數也不動。
 * 玩家一動手，時間才開始算。這一處改共用外框，52 項不必各自改。
 * 玩法若自己有「不操作也會發生」的計時，仍可在 def 裡另外標示（目前沒有）。
 */

export class SkillPlayClock {
    private started = false;

    /** 玩家第一次操作（按下、拖曳）時呼叫；之後時間持續走 */
    public touch(): void {
        this.started = true;
    }

    /**
     * 開局「點一下開始」：點畫面任何地方都算開始；這一下不算玩法操作（不送進玩法）。
     * 回傳 true＝這一下被拿去開始（呼叫端應收掉覆蓋層、不轉給操作鈕）；已開始過回傳 false。
     */
    public startByTap(): boolean {
        if (this.started) return false;
        this.started = true;
        return true;
    }

    /** 時間是否已開始走 */
    public get running(): boolean {
        return this.started;
    }

    /**
     * 本幀可推進的秒數：還沒操作回傳 0，操作後原樣回傳 dt。
     * 呼叫端只在回傳值 > 0 時才推進玩法與倒數。
     */
    public advance(dt: number): number {
        return this.started ? dt : 0;
    }
}
