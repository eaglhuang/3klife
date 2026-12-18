/**
 * 錢莊兌換的純計算：金幣⇄糧草。匯率來源是 gold-grain-rate.provisional.json 的 normalGrainPerGold（平時區間），
 * 取中間值作參考行情；不自造匯率。全部暫定，待 PM 裁決。
 */

export interface GrainPerGoldRange {
    readonly min: number;
    readonly max: number;
}

/** 平時行情：1 金可換幾糧（區間中間值） */
export function midGrainPerGold(range: GrainPerGoldRange): number {
    return (range.min + range.max) / 2;
}

/** 金幣換糧草：向下取整，最少 0 */
export function goldToGrain(gold: number, grainPerGold: number): number {
    if (!(gold > 0) || !(grainPerGold > 0)) return 0;
    return Math.floor(gold * grainPerGold);
}

/** 糧草換金幣：向下取整，最少 0 */
export function grainToGold(grain: number, grainPerGold: number): number {
    if (!(grain > 0) || !(grainPerGold > 0)) return 0;
    return Math.floor(grain / grainPerGold);
}
