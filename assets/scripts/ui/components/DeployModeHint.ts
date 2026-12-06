/**
 * DeployModeHint — 出陣放置模式的常駐提示文字（PROG-2-10777）
 *
 * 掛在戰場 UI 根上（與常駐資源列同層），位置用相對比例（Widget top 百分比），不寫死像素。
 * 只顯示文字，不攔截點擊；由 DeployComposite.setDeployModeHint 控制顯示與收起。
 */
import { _decorator, Color, Component, Label, LabelOutline, Node, UITransform, Widget } from 'cc';

const { ccclass } = _decorator;

const NODE_NAME = 'DeployModeHint';
/** 距離戰場 UI 頂端的比例：血條之下、中央提示面板（ToastPlacement normalTopRatio 0.28）之上的空隙 */
const TOP_RATIO = 0.21;
const FONT_SIZE = 26;

@ccclass('DeployModeHint')
export class DeployModeHint extends Component {
    private label: Label | null = null;

    public static mount(host: Node): DeployModeHint {
        const existing = host.getChildByName(NODE_NAME);
        if (existing?.isValid) {
            const comp = existing.getComponent(DeployModeHint);
            if (comp) return comp;
        }
        const node = new Node(NODE_NAME);
        node.layer = host.layer;
        host.addChild(node);
        const comp = node.addComponent(DeployModeHint);
        comp.build();
        comp.node.active = false;
        return comp;
    }

    /** 顯示常駐提示（已在顯示時只換文字，不重排） */
    public show(text: string): void {
        if (this.label) this.label.string = text;
        this.node.active = true;
    }

    public hide(): void {
        this.node.active = false;
    }

    private build(): void {
        const node = this.node;
        node.addComponent(UITransform);
        const widget = node.addComponent(Widget);
        widget.isAlignTop = true;
        widget.isAbsoluteTop = false;
        widget.top = TOP_RATIO;
        widget.isAlignHorizontalCenter = true;
        widget.horizontalCenter = 0;

        const labelNode = new Node('Text');
        labelNode.layer = node.layer;
        node.addChild(labelNode);
        labelNode.addComponent(UITransform).setContentSize(900, FONT_SIZE * 2);
        const label = labelNode.addComponent(Label);
        label.fontSize = FONT_SIZE;
        label.lineHeight = FONT_SIZE + 6;
        label.color = new Color(255, 232, 150, 255);
        label.overflow = Label.Overflow.SHRINK;
        const outline = labelNode.addComponent(LabelOutline);
        outline.color = new Color(20, 12, 4, 255);
        outline.width = 3;
        this.label = label;
    }
}
