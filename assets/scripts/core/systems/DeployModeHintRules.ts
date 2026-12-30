/**
 * DeployModeHintRules — 武將出陣放置模式的提示判斷（PROG-2-10777，純函式，不依賴 cc）
 *
 * 只決定「要不要顯示提示、綠格要不要閃」，不改部署規則與操作方式。
 * 放置模式＝按「出陣」後等待玩家點綠格（ctrl.isWaitingDuelPlacement）；回合推進或單挑演出中一律收掉。
 */

export interface DeployModeHintInput {
  /** 控制器是否正在等玩家選格放置武將 */
  waitingGeneralPlacement: boolean;
  /** 回合推進中 */
  advancingTurn: boolean;
  /** 單挑演出面板開啟中 */
  duelPanelActive: boolean;
}

/** 綠格脈動的半週期（秒）：亮、暗各一段 */
export const DEPLOY_PULSE_HALF_PERIOD_SEC = 0.35;

export function deployModeHintActive(input: DeployModeHintInput): boolean {
  return input.waitingGeneralPlacement && !input.advancingTurn && !input.duelPanelActive;
}

/** 第 tick 次脈動時綠格是否亮（偶數亮、奇數暗） */
export function deployPulseLit(tick: number): boolean {
  return tick % 2 === 0;
}
