/**
 * LobbyAttackNotice — 大廳上半部的被攻打提示：點了才收，只有這一條吃點擊，不蓋底欄。用共用按鈕。
 */
import { Node, UITransform, view } from 'cc';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { uiNode, uiPx } from '../kit/UiKitNodes';

const NODE_NAME = 'LobbyAttackNotice';
/** 最多列幾則（新的在後）；總場數看「圖」鈕紅點 */
const MAX_LINES = 3;

export class LobbyAttackNotice {
    private readonly _node: Node;
    private _button: UiButtonHandle | null = null;

    constructor(private readonly _root: Node, private readonly _onDismiss: () => void) {
        // 大廳畫面跨場景保留：舊場景留下的回呼已失效，先摘掉
        for (const stale of _root.children.filter((child) => child.name === NODE_NAME)) {
            stale.removeFromParent();
            stale.destroy();
        }
        this._node = uiNode(_root, NODE_NAME);
    }

    set(lines: readonly string[]): void {
        this._node.active = lines.length > 0;
        if (!this._node.active) return;
        const shown = lines.slice(-MAX_LINES);
        const data = { id: 'hall.attackNotice' as const, role: 'secondary' as const, text: { literal: shown.join('\n') } };
        if (!this._button) this._button = mountUiButton(this._node, data, () => { this._node.active = false; this._onDismiss(); });
        else this._button.update(data);
        const size = this._root.getComponent(UITransform) ?? view.getVisibleSize();
        // 左邊讓開「祭／圖」圖示直排（到 x=160）
        const left = 176;
        const width = Math.min(size.width - left - 20, uiPx(460));
        const height = uiPx(Math.max(44, 20 + shown.length * 28));
        this._button.place(left + width / 2 - size.width / 2, size.height / 2 - size.height * 0.22 - height / 2, width, height);
        this._node.setSiblingIndex(this._root.children.length - 1);
    }
}
