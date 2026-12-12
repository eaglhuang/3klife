// @spec-source → doc_spec_1596 §14.4：盟軍卡只顯示、不可拖；12/09 裁決盟軍列放畫面底部（PROG-2-12169）
import { Color, Graphics, Label, Node, UITransform, Widget } from 'cc';
import { battleTr } from '../../core/managers/BattleTr';
import type { AllyAidBarText } from '../../core/systems/diplomacy/AllyAidBarModel';

/** 戰場底部盟軍列：一條半透明底＋一行字，貼底置中，寬度取父節點的比例，不吃點擊（只顯示）。 */
export class AllyAidBar {
    private _node: Node | null = null;
    private _label: Label | null = null;

    mount(parent: Node): void {
        if (this._node) return;
        const node = new Node('AllyAidBar');
        parent.addChild(node);
        const parentUi = parent.getComponent(UITransform);
        const width = Math.round((parentUi?.width ?? 812) * 0.4);
        const height = Math.max(22, Math.round((parentUi?.height ?? 375) * 0.07));
        const ui = node.addComponent(UITransform);
        ui.setContentSize(width, height);
        const bg = node.addComponent(Graphics);
        bg.fillColor = new Color(20, 24, 32, 190);
        bg.roundRect(-width / 2, -height / 2, width, height, 6);
        bg.fill();
        const widget = node.addComponent(Widget);
        widget.isAlignBottom = true;
        widget.isAlignHorizontalCenter = true;
        widget.bottom = Math.round((parentUi?.height ?? 375) * 0.01);
        const textNode = new Node('Text');
        node.addChild(textNode);
        textNode.addComponent(UITransform).setContentSize(width, height);
        const label = textNode.addComponent(Label);
        label.fontSize = Math.max(12, Math.round(height * 0.6));
        label.lineHeight = height;
        label.color = new Color(255, 236, 170, 255);
        label.overflow = Label.Overflow.SHRINK;
        this._node = node;
        this._label = label;
        node.active = false;
    }

    /** 更新文字；null = 本場沒有盟軍，整條隱藏 */
    show(text: AllyAidBarText | null): void {
        if (!this._node || !this._label) return;
        this._node.active = text !== null;
        if (text) this._label.string = battleTr(text.key, text.zhTW, ...text.args);
    }

    dispose(): void {
        this._node?.destroy();
        this._node = null;
        this._label = null;
    }
}
