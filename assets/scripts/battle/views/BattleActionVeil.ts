// @spec-source → issue 5456（行動演出藏操作介面：只藏清單上的節點，用 active 收，不用透明度）
/**
 * BattleActiveVeil — 行動演出時把清單上的操作 UI 節點 active 收起；還原時寫回「最後一次想要的值」。
 *
 * 不攔截 active（不用 defineProperty，節點上不會留下任何自訂屬性）：
 * - hide（每幀、與換階段後都會呼叫）：節點若為 true，表示別人在行動中打開它，記 wanted=true；然後寫 false。
 *   第一次藏時 wanted 取當下值。
 * - show：每個攔過的節點寫回 wanted，清空名單。擁有者的重畫由 BattleUIBridge 在 show 之後另外呼叫。
 *
 * 已知限制：行動中別人把節點寫成 false，而先前已記 wanted=true，偵測不到，還原時會寫回 true。
 * 這類節點（行動指令面板、戰報、資源條、輔助排、虎符列）在還原後由擁有者依目前狀態重畫，覆蓋掉過期值。
 */
import type { Node } from 'cc';
import { collectVeilTargets, type ActionVeilTarget } from './BattleActionVeilPolicy';

export class BattleActiveVeil implements ActionVeilTarget<Node> {
  /** 攔過的節點 → 還原時要寫回的值 */
  private readonly wanted = new Map<Node, boolean>();

  /** 重複呼叫安全：每幀呼叫即可，新冒出來或被打開的清單節點會再被收起 */
  public hide(canvas: Node): void {
    if (!canvas?.isValid) return;
    for (const node of collectVeilTargets(canvas)) {
      if (!this.wanted.has(node)) this.wanted.set(node, node.active);
      else if (node.active) this.wanted.set(node, true);
      node.active = false;
    }
  }

  /** 還原：寫回每個節點最後想要的值；單一節點失敗不擋其他節點 */
  /** 還原（立即；參數與 BattleHudVeil.show(seconds) 對齊，目前一律立即，0 也是立即） */
  public show(_seconds?: number): void {
    for (const [node, value] of Array.from(this.wanted)) {
      try {
        if (node.isValid) node.active = value;
      } catch {
        // 單一節點失敗不擋其他節點還原
      }
    }
    this.wanted.clear();
  }

  /** 目前攔過（藏著）的節點數（測試與除錯用） */
  public get hookedCount(): number { return this.wanted.size; }
}
