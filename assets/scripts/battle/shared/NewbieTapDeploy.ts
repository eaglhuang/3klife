/**
 * NewbieTapDeploy — 新手首戰「點綠色可部署格即可部署」判斷（PROG-2-11416）
 *
 * 規則：新手首戰（尚未打贏第一場）、玩家回合、短按（未超過點擊範圍）落在部署列（depth 0）的綠色可部署格，
 * 直接用目前選中的兵種部署，不必先拖曳。其他情境（拖曳、放置武將、回合推進、單挑、技能選目標、
 * 不可部署格、非部署列）一律忽略，維持原本行為。純邏輯，BattleUIBridge 負責蒐集輸入。
 *
 * Unity 對照：DeployGridHighlighter 的 CanDeploy(cell) 為綠時，TapHandler 直接走 Deploy。
 */
import type { DeployCellHint } from './DeployCellHint';

export interface NewbieTapDeployInput {
    /** 新手首戰（尚未打贏第一場）才開啟 */
    enabled: boolean;
    /** 按下位置；沒有（例如拖曳中途）就不處理 */
    press: { x: number; y: number } | null;
    release: { x: number; y: number };
    /** 點擊容許位移（像素），超過視為拖曳 */
    slopPx: number;
    /** 放置武將、回合推進、單挑、技能選目標、cut-in 等流程忙碌中 */
    flowBusy: boolean;
    /** 點在會擋輸入的 UI 上（惰性檢查，只在前面條件都通過時才呼叫） */
    onUi: () => boolean;
    /** 放開點命中的部署格；null 表示沒命中棋盤 */
    cell: { lane: number; depth: number } | null;
    /** 該格的可部署提示（deployCellHint）；非 open 一律不部署 */
    cellHint: DeployCellHint | null;
}

export type NewbieTapDeployAction = 'deploy' | 'ignore';

export function decideNewbieTapDeploy(input: NewbieTapDeployInput): NewbieTapDeployAction {
    if (!input.enabled || input.flowBusy || !input.press) return 'ignore';
    if (Math.hypot(input.release.x - input.press.x, input.release.y - input.press.y) > input.slopPx) return 'ignore';
    if (!input.cell || input.cell.depth !== 0) return 'ignore';
    if (input.cellHint !== 'open') return 'ignore';
    if (input.onUi()) return 'ignore';
    return 'deploy';
}
