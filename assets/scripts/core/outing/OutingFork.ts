/**
 * OutingFork — 出巡岔路：每段結束後二選一「下一段事件類型」（純邏輯，不 import 'cc'）
 *
 * 規則（總PM 12/24 裁定，取代原本的成功率加減）：
 * - 穩行＝下一段只從「日常單張卡」卡池抽（role: single）。
 * - 險行＝下一段只從「伏筆卡」卡池抽（role: foreshadow）；已埋的伏筆若有揭曉配對，揭曉卡仍優先。
 * - 只在段與段之間出現（段序 ≥ 1 且未跑完）；第一段前不問。
 * - 只影響下一張卡一次；交給武將自動跑時不問岔路。
 * - 種子不變，讀檔結果不變；不新增存檔欄位。
 */
import { OutingRun, isFinished } from './OutingStageFlow';

export type OutingLane = 'steady' | 'wild';

/** 畫面上兩個岔路的順序（文字由畫面端用翻譯鍵組，這裡不含字串） */
export const LANE_CHOICES: readonly OutingLane[] = ['steady', 'wild'];

/** 這一段結束後、下一段開始前，是否該問岔路 */
export function forkOpen(run: OutingRun): boolean {
    return run.stageIndex > 0 && !isFinished(run) && run.laneStage !== run.stageIndex;
}

/** 選岔路：記下段序與事件類型；只對目前這一張卡生效 */
export function applyLane(run: OutingRun, lane: OutingLane): OutingRun {
    if (!forkOpen(run)) return run;
    return { ...run, laneKind: lane, laneStage: run.stageIndex };
}
