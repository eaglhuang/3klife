// @spec-source → 戰法系統.md (doc_spec_0038)；PROG-2-1429 依建檔紀錄補標出處
/**
 * 單位持續傷害（毒箭，PROG-2-0766）。
 *
 * 每回合在所屬陣營的戰術階段扣目標最大 HP 的比例，扣完 remainingTurns 回合即移除。
 * 規格：目標中毒 2 回合；每回合扣最大 HP 5%、移動 -1（doc_spec_0359 §3，PROG-2-9720 取代原 10%）。
 */
/** 持續傷害種類：毒箭（poison）或都督符燃燒（burn，PROG-2-10886）；缺省視為 poison */
export type UnitDotKind = 'poison' | 'burn';

export interface UnitDot {
  unitId: string;
  ratio: number;
  remainingTurns: number;
  kind?: UnitDotKind;
}

import { poisonTickDamage } from "./BuffStackHeal";

/**
 * 同一單位已有持續傷害時，合併新的一筆（PROG-2-10886）：每單位只有一個槽，因此不可讓較弱的效果蓋掉較強的。
 * 每回合比例取較高者、回合數取較長者（兩個維度各自取強）；種類跟隨比例較高的一方（同比例時保留既有者）。
 */
export function mergeUnitDot(prev: UnitDot | undefined, next: UnitDot): UnitDot {
  if (!prev) return { ...next };
  const stronger = next.ratio > prev.ratio ? next : prev;
  return {
    unitId: next.unitId,
    ratio: Math.max(prev.ratio, next.ratio),
    remainingTurns: Math.max(prev.remainingTurns, next.remainingTurns),
    kind: stronger.kind,
  };
}

/** 單位若已身處由都督符施加的燃燒 DOT：只刷新回合數、不另外疊加，回傳是否已處理 */
export function refreshActiveBurnDot(dots: Map<string, UnitDot>, unitId: string, turns: number): boolean {
  const dot = dots.get(unitId);
  if (!dot || dot.kind !== 'burn') return false;
  dot.remainingTurns = Math.max(dot.remainingTurns, turns);
  return true;
}

/** 中毒每回合傷害（走 BuffStackHeal.poisonTickDamage，至少 1） */
export function poisonDotTick(maxHp: number): number {
  return Math.max(1, poisonTickDamage(maxHp).damage);
}

/** 每回合傷害：最大 HP × 比例，至少 1 */
export function dotTickAmount(maxHp: number, ratio: number): number {
  return Math.max(1, Math.floor(maxHp * ratio));
}

/** 推進一次結算後回傳是否仍需保留 */
export function advanceUnitDot(dot: UnitDot): boolean {
  dot.remainingTurns -= 1;
  return dot.remainingTurns > 0;
}
