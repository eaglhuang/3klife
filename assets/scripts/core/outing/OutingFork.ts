/**
 * OutingFork — 出巡岔路：每段結束後二選一下一段的走法（純邏輯，不 import 'cc'）
 *
 * 草案規則（待 PM 裁，見 outing-flow.md）：
 * - 只在段與段之間出現（段序 ≥ 1 且未跑完）；第一段前不問。
 * - 穩行：下一段成功率 +5%；險行：下一段成功率 −10%。
 * - 只影響下一次判定；交給武將自動跑時不問岔路，視同不加減（0）。
 * - 種子不變，讀檔結果不變；不新增存檔欄位。
 */
import { OutingRun, isFinished } from './OutingStageFlow';

export type OutingLane = 'steady' | 'wild';

export const LANE_SHIFT: Record<OutingLane, number> = { steady: 0.05, wild: -0.10 };

/** 畫面上兩個岔路的順序（文字由畫面端用翻譯鍵組，這裡不含字串） */
export const LANE_CHOICES: readonly OutingLane[] = ['steady', 'wild'];

/** 這一段結束後、下一段開始前，是否該問岔路 */
export function forkOpen(run: OutingRun): boolean {
    return run.stageIndex > 0 && !isFinished(run) && run.laneStage !== run.stageIndex;
}

/** 選岔路：記下段序並設定下一段的成功率加減；不該問時原樣回傳 */
export function applyLane(run: OutingRun, lane: OutingLane): OutingRun {
    if (!forkOpen(run)) return run;
    return { ...run, rateShift: LANE_SHIFT[lane], laneStage: run.stageIndex };
}
