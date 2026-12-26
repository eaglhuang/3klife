/**
 * DuelChoice — 單挑由玩家決定（使用者 2026-12-27 定案）。這支是畫面與規則之間的接口。
 *
 * 畫面要做的事：收到 EVENT_NAMES.DuelChoiceRequested（payload＝DuelChoiceRequest），或自己讀
 * ctrl.pendingDuelChoice()；顯示「單挑／避戰」兩顆鈕與 winPercent；按下後呼叫 ctrl.answerDuelChoice(id, reply)。
 * 沒有待回覆時 pendingDuelChoice() 回 null。畫面不自己算勝算、不自己扣士氣。
 *
 * 逾時與略過：不設倒數（timeoutSec=0）。關掉視窗、略過、視窗建不起來一律當「避戰」
 * （絕不替玩家接受，接了主將可能陣亡）。自動代打直接回 autoReply。
 */
export const DUEL_CHOICE_RULES = {
    /** 拒絕單挑的一方（不分敵我），場上部隊士氣扣多少（士氣 1 點＝攻擊 1%，持續 3 回合） */
    declineMoraleCost: 5,
    /** 代打主動挑戰敵將的最低勝算（百分比） */
    autoInitiateMinPercent: 40,
    /** 代打接受敵將叫陣的最低勝算（百分比） */
    autoAcceptMinPercent: 40,
    /** 敵將最早第幾回合叫陣；一場最多一次 */
    enemyCallOutFromTurn: 3,
    /** 敵將自己的勝算（百分比）低於此值不叫陣 */
    enemyCallOutMinPercent: 40,
    /** 秒；0＝不倒數 */
    timeoutSec: 0,
} as const;

export type DuelInitiator = 'player' | 'enemy';
export type DuelChoiceReply = 'duel' | 'decline';

export interface DuelChoiceRequest {
    /** 回覆時帶回；舊的或已回覆過的 id 會被忽略 */
    id: number;
    /** 'player'＝我方主將走到敵陣前，問要不要挑；'enemy'＝敵將叫陣 */
    initiator: DuelInitiator;
    playerGeneralName: string;
    playerGeneralTemplateId: string | null;
    enemyGeneralName: string;
    enemyGeneralTemplateId: string | null;
    /** 我方勝算，整數 0～100（與自動代打同一個估計） */
    winPercent: number;
    /** 避戰要扣的士氣；我方主動那一問不算拒絕，是 0 */
    declineMoraleCost: number;
    /** 自動代打會怎麼回 */
    autoReply: DuelChoiceReply;
}

/** 回覆後要結算的單挑：challenger 發起、accepted 對方是否應戰 */
export interface DuelResolution<F> { challenger: F; accepted: boolean }

/** 由 BattleController 實作 */
export interface DuelChoiceHost {
    pendingDuelChoice(): DuelChoiceRequest | null;
    /** 回合推進時呼叫：該問玩家就建立請求（發 DuelChoiceRequested）；已有待回覆就回同一筆 */
    offerDuelChoice(): DuelChoiceRequest | null;
    /** 回傳戰鬥結果字串（同 resolveDuelChallenge）；id 不符或沒有待回覆時回 'ongoing' 且不動任何狀態 */
    answerDuelChoice(id: number, reply: DuelChoiceReply): string;
}

/** 0~1 勝算轉成畫面的整數百分比；NaN 視為 0 */
export function duelPercent(odds: number): number {
    return Number.isFinite(odds) ? Math.round(odds * 100) : 0;
}

export function autoDuelReply(initiator: DuelInitiator, winPercent: number): DuelChoiceReply {
    const min = initiator === 'player' ? DUEL_CHOICE_RULES.autoInitiateMinPercent : DUEL_CHOICE_RULES.autoAcceptMinPercent;
    return winPercent >= min ? 'duel' : 'decline';
}

export function declineCostOf(initiator: DuelInitiator): number {
    return initiator === 'enemy' ? DUEL_CHOICE_RULES.declineMoraleCost : 0;
}
