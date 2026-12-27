// @spec-source → 道具系統（付費免費道具）.md §掉落機率（極限任務）；WBS ITM-07（PROG-2-1366）
/**
 * ExtremeTaskDrop — 極限任務的額外掉落（純邏輯，不依賴 cc）。
 *
 * 一般勝利獎勵照發，這裡只算「額外」的部分（總PM 裁決：1.5 倍只算額外掉落、不給付費貨幣）：
 * 黃金必掉 225、糧草必掉 180（各為一般勝利 150／120 的 1.5 倍），另有 5% 掉補元散。
 * 隨機來源由呼叫端注入，測試可固定種子。
 *
 * Unity 對照：像一張 Loot Table 的 ScriptableObject：兩項保底，一項稀有。
 */
import type { RandomSource } from './GeneralAging';
import { ITEM_VITALITY_PILL } from './PlayerInventory';

/** 舊版掉過、現在不再掉的兩樣；只為了舊存檔待領清單顯示名稱而保留 */
export const EXTREME_TASK_ITEM_SORGHUM = 'ITEM_SORGHUM';
export const EXTREME_TASK_ITEM_TACTIC_NOTE = 'ITEM_TACTIC_NOTE';
export const EXTREME_TASK_GOLD = 225;
export const EXTREME_TASK_GRAIN = 180;
export const EXTREME_TASK_PILL_PERCENT = 5;

export type ExtremeTaskDrop =
    | { kind: 'gold'; amount: number }
    | { kind: 'grain'; amount: number }
    | { kind: 'item'; itemId: string; count: 1 };

/** 一次通關的額外掉落；random 回傳 [0, 1)。 */
export function rollExtremeTaskDrop(random: RandomSource = Math.random): ExtremeTaskDrop[] {
    const drops: ExtremeTaskDrop[] = [{ kind: 'gold', amount: EXTREME_TASK_GOLD }, { kind: 'grain', amount: EXTREME_TASK_GRAIN }];
    if (random() * 100 < EXTREME_TASK_PILL_PERCENT) drops.push({ kind: 'item', itemId: ITEM_VITALITY_PILL, count: 1 });
    return drops;
}
