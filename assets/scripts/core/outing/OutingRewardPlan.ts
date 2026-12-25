/**
 * OutingRewardPlan — 出巡結算的「領獎畫面要列什麼」（純呈現邏輯，不 import 'cc'）
 *
 * 只決定畫面：入帳量已經在結算時定案（靈玉、盲盒、民心），這裡不改任何數值。
 * - 領獎畫面只列「正的」實得量（撤退已打七折、與實際入帳一致）。
 * - 民心為負（例如全軍無功的 -1）不進領獎畫面慶祝，改成總結頁的小字。
 * - 一樣東西都沒有：不出領獎畫面，改顯示「平安回來了」。
 */

export interface OutingSettledAmounts {
    /** 實際入帳的民心變動（可為負；已套上限） */
    morale: number;
    /** 實際入帳的靈玉（撤退已打七折；發放失敗不會走到這裡） */
    gems: number;
    /** 實際入帳成功的盲盒數 */
    blindbox: number;
    /** 其中來自路上事件的民心（已折撤退、已夾上限）；只用於領獎畫面的「路上遇到的事」一行 */
    eventMorale?: number;
}

export interface OutingRewardPlan {
    /** 領獎畫面要列的量：只含正數，且有值才放 */
    amounts: { morale?: number; gems?: number; blindbox?: number };
    /** 民心被扣的量（≤0，0 代表沒扣）；放總結頁小字 */
    moraleDrop: number;
    /** 領獎畫面有東西可列 */
    hasReward: boolean;
    /** 路上事件民心（只正數；0 不顯示） */
    eventMorale: number;
}

export function outingRewardPlan(a: OutingSettledAmounts): OutingRewardPlan {
    const amounts: { morale?: number; gems?: number; blindbox?: number } = {};
    if (a.morale > 0) amounts.morale = a.morale;
    if (a.gems > 0) amounts.gems = a.gems;
    if (a.blindbox > 0) amounts.blindbox = a.blindbox;
    const moraleDrop = a.morale < 0 ? a.morale : 0;
    const eventMorale = a.eventMorale !== undefined && a.eventMorale > 0 ? Math.min(a.eventMorale, Math.max(0, a.morale)) : 0;
    return { amounts, moraleDrop, hasReward: Object.keys(amounts).length > 0, eventMorale };
}
