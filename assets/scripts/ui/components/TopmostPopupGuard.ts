import { _decorator, Component, Node } from 'cc';
import { bringNodeToFront } from '../core/NodeBringToFront';
import { isTopmostPopupNode } from '../core/TopmostPopupPolicy';

const { ccclass } = _decorator;

/** 掛在報表彈窗節點上：每幀確認仍是同層最上方，後來動態加入的大廳節點壓不住它（PROG-2-11309） */
@ccclass('TopmostPopupGuard')
export class TopmostPopupGuard extends Component {
    protected update(): void {
        if (this.node.activeInHierarchy) bringNodeToFront(this.node);
    }
}

/** 報表彈窗節點顯示前呼叫：是報表彈窗且尚未掛守門元件才掛上；其他節點不動 */
export function ensureTopmostPopupGuard(node: Node): void {
    if (!isTopmostPopupNode(node.name) || node.getComponent(TopmostPopupGuard)) return;
    node.addComponent(TopmostPopupGuard);
}
