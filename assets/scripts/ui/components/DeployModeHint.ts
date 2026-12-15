/**
 * DeployModeHint — 出陣放置模式的常駐提示文字（PROG-2-10777）
 *
 * 掛在戰場 UI 根上（與常駐資源列同層），位置用相對比例（Widget top 百分比），不寫死像素。
 * 只顯示文字，不攔截點擊；由 DeployComposite.setDeployModeHint 控制顯示與收起。
 */
import { _decorator, Color, Component, Label, LabelOutline, Node, UITransform, Widget } from 'cc';

const { ccclass } = _decorator;

const NODE_NAME = 'DeployModeHint';
/** 距離戰場 UI 頂端的比例：血條之下的預設位置 */
const TOP_RATIO = 0.21;
/** 棋盤最遠端頂點比例（與 data/battle-board-view.json topRatio 同值）；提示底緣不可越過它，免得蓋住後排格子 */
const BOARD_TOP_RATIO = 0.225;
const FONT_SIZE = 26;
const LINE_HEIGHT = FONT_SIZE + 6;
/** 文字框寬度占宿主寬度的比例，窄螢幕（如 812x375）不會被撐出畫面 */
const TEXT_WIDTH_RATIO = 0.92;
const TEXT_MAX_WIDTH = 900;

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
        this.layoutForHost();
        this.node.active = true;
    }

    public hide(): void {
        this.node.active = false;
    }

    /**
     * 依宿主尺寸重排：寬度跟著畫面走；頂端預設 TOP_RATIO，
     * 若文字塊會越過棋盤頂端，則上移到棋盤頂端之上。全部是畫面比例，不寫死像素。
     */
    private layoutForHost(): void {
        const hostTransform = this.node.parent?.getComponent(UITransform);
        const hostH = hostTransform?.height ?? 0;
        const hostW = hostTransform?.width ?? 0;
        const textBlockRatio = hostH > 0 ? LINE_HEIGHT / hostH : 0;
        const top = TOP_RATIO + textBlockRatio > BOARD_TOP_RATIO
            ? Math.max(0, BOARD_TOP_RATIO - textBlockRatio)
            : TOP_RATIO;
        const widget = this.node.getComponent(Widget);
        if (widget) widget.top = top;
        if (this.label && hostW > 0) {
            const ui = this.label.node.getComponent(UITransform);
            ui?.setContentSize(Math.min(TEXT_MAX_WIDTH, hostW * TEXT_WIDTH_RATIO), LINE_HEIGHT * 2);
        }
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
        labelNode.addComponent(UITransform).setContentSize(TEXT_MAX_WIDTH, LINE_HEIGHT * 2);
        const label = labelNode.addComponent(Label);
        label.fontSize = FONT_SIZE;
        label.lineHeight = LINE_HEIGHT;
        label.color = new Color(255, 232, 150, 255);
        label.overflow = Label.Overflow.SHRINK;
        const outline = labelNode.addComponent(LabelOutline);
        outline.color = new Color(20, 12, 4, 255);
        outline.width = 3;
        this.label = label;
    }
}
