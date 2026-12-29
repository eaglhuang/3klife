// @spec-source → issue 5456（行動演出藏操作介面的每幀同步；不擋點擊）
import { _decorator, Component, Node } from 'cc';

const { ccclass } = _decorator;

/**
 * 每幀呼叫一次 onFrame（依旗標藏或還原、重藏新節點）。
 * 本身沒有 UITransform、沒有 BlockInputEvents：不攔任何點擊。
 */
@ccclass('BattleActionVeilSync')
export class BattleActionVeilSync extends Component {
  public onFrame: (() => void) | null = null;

  public static attach(canvas: Node): BattleActionVeilSync {
    const node = new Node('BattleActionVeilSync');
    node.layer = canvas.layer;
    node.parent = canvas;
    return node.addComponent(BattleActionVeilSync);
  }

  lateUpdate(): void {
    if (!this.node?.isValid) return;
    this.onFrame?.();
  }

  /** 離場或重打：停止同步、移除節點；可重複呼叫 */
  public release(): void {
    this.onFrame = null;
    if (this.node?.isValid) this.node.destroy();
  }
}
