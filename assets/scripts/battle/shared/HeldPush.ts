// @spec-source → 奧義演出順序（2026-12-25 使用者定案：先演出卡、再逼退）
/**
 * HeldPush — 招式逼退的畫面暫存：規則層逐格發事件，畫面要等演出卡播完才一次退到位（純邏輯）。
 *
 * Unity 對照：Animator 事件佇列裡的位移指令。
 */
import type { TroopUnit } from '../../core/models/TroopUnit';

/** 招式逼退的位移原因；河流、換位等其他位移不等演出卡 */
export const SKILL_PUSH_REASON = 'skill:push';

export interface HeldPush { unit: TroopUnit; fromLane: number; fromDepth: number; toLane: number; toDepth: number; reason?: string }

/** 同一隊連退幾格：起點留第一次的，終點取最新的 */
export function mergeHeldPush(held: HeldPush | undefined, next: HeldPush): HeldPush {
    return held ? { ...next, fromLane: held.fromLane, fromDepth: held.fromDepth } : next;
}
