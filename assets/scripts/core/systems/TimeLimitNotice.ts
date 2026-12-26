// @spec-source → 使用者 12/26 裁定「打滿回合算玩家輸」；時限提示示意 1226（UIUX 核可）
/**
 * TimeLimitNotice — 時限快到時回合牌要顯示什麼（純邏輯，不依賴 cc）。
 *
 * 只有「時間到就判玩家輸」的關卡會提示；守城與教學（撐到就贏）、比戰果的關卡一律回 null，不能套這套字。
 *
 * Unity 對照：給 HUD Presenter 用的純函式。
 */

/** 剩幾回合開始提示 */
export const TIME_LIMIT_NOTICE_TURNS = 5;

export interface TimeLimitNotice {
    /** 含這回合在內還剩幾回合 */
    left: number;
    last: boolean;
    /** 這回合開始時要不要自動展開敵城、敵將剩餘 */
    expand: boolean;
}

export function timeLimitNoticeOf(turn: number, limit: number, outcome: string): TimeLimitNotice | null {
    if (outcome !== 'enemy-win' || !(limit > 0)) return null;
    const left = limit - turn + 1;
    if (left < 1 || left > TIME_LIMIT_NOTICE_TURNS) return null;
    return { left, last: left === 1, expand: left === TIME_LIMIT_NOTICE_TURNS || left === 1 };
}
