// @spec-source → 見 docs/cross-reference-index.md（年終典禮與季報彈窗的先後順序，PROG-2-10356）
/**
 * YearEndCeremonyOrder — 年終典禮與季報彈窗疊放順序的純邏輯（不依賴 cc）。
 *
 * 事故（11/29 線上試玩第 2 年）：守城後回大廳換年，換季流程是「季報 → 小報 → 典禮」，
 * 但 _resumeYearEndRollover 在 _onClickAdvanceSeason 回來後立刻補開典禮，此時季報還在非同步開窗，
 * 結果季報蓋在典禮上面、典禮的「收下賞賜」被季報遮罩擋住，信箱入口也可能被抬到典禮上方。
 */

export interface CeremonyFallbackState {
    /** 待播年份（>0 才有典禮要播） */
    pendingCeremonyYear: number;
    /** 典禮宿主目前是否已顯示 */
    ceremonyActive: boolean;
    /** 換季彈窗流程（季報 → 小報 → 典禮）還沒走完；走完時會自己開典禮，不可搶先 */
    seasonFlowPending: boolean;
}

/** 換年補開典禮：只有待播、典禮沒開、且換季彈窗流程已結束（流程自己沒開成）才補 */
export function shouldFallbackOpenCeremony(state: CeremonyFallbackState): boolean {
    return state.pendingCeremonyYear > 0 && !state.ceremonyActive && !state.seasonFlowPending;
}

/** 浮動入口（例如武將信箱）要抬到最上層時，典禮顯示中就不可蓋住典禮 */
export function mayRaiseAboveCeremony(ceremonyActive: boolean): boolean {
    return !ceremonyActive;
}
