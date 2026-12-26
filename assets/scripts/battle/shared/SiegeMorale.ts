/**
 * SiegeMorale — 被圍的城，守軍開場士氣下降（規格 20261226-2101 第一節）。
 * 旗標關時一律 0，戰鬥結果與原本相同。
 */
export const SIEGE_MORALE_FLAGS = { enabled: false };
export const SIEGE_MORALE_PER_TURN = 8;
export const SIEGE_MORALE_MAX_PENALTY = 30;

/** 守方要扣多少士氣（正數）；沒給、不是正整數或旗標關回 0 */
export function siegeMoralePenalty(turns: number | null | undefined, enabled = SIEGE_MORALE_FLAGS.enabled): number {
    if (!enabled || typeof turns !== 'number' || !Number.isFinite(turns) || turns < 1) return 0;
    return Math.min(Math.floor(turns) * SIEGE_MORALE_PER_TURN, SIEGE_MORALE_MAX_PENALTY);
}
