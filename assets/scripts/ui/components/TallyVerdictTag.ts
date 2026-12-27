// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §9 剋制推薦
/** TallyVerdictTag — 虎符卡上的角標：推薦／優勢／劣勢（可按，按了看原因），以及已放進卡組的勾。 */
import { Color, Graphics, Label, Node, UITransform } from 'cc';
import type { TallyVerdict } from '../../core/systems/TallyMatchup';

const FILL: Readonly<Record<TallyVerdict, Color | null>> = {
    recommend: new Color(24, 88, 168, 255), good: new Color(40, 122, 76, 255), even: null, bad: new Color(146, 52, 44, 255),
};
const LINE = new Color(238, 214, 150, 255);
const TEXT = new Color(255, 250, 236, 255);

function part(parent: Node, name: string): Node {
    let node = parent.getChildByName(name);
    if (!node) {
        node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform);
    }
    node.setSiblingIndex(parent.children.length - 1);
    return node;
}

export const TallyVerdictTag = {
    /** 角標在卡片左側中段；看得到的牌子小，可按範圍是整個節點 */
    show(card: Node, verdict: TallyVerdict, text: string, font: number, onPress?: () => void): void {
        const fill = FILL[verdict];
        const node = part(card, 'VerdictTag');
        node.active = !!fill;
        if (!fill) return;
        const { width, height } = card.getComponent(UITransform)!;
        const w = font * 2.6;
        const h = font * 1.4;
        node.getComponent(UITransform)!.setContentSize(Math.max(w, 124), 124);
        node.setPosition(-width / 2 + 6 + w / 2, height / 2 - font * 1.35 - 18 - h / 2, 0);
        const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
        g.clear();
        g.fillColor = fill;
        g.strokeColor = LINE;
        g.lineWidth = 3;
        g.roundRect(-w / 2, -h / 2, w, h, 8);
        g.fill();
        g.stroke();
        const label = part(node, 'Text').getComponent(Label) ?? part(node, 'Text').addComponent(Label);
        label.string = text;
        label.fontSize = font;
        label.lineHeight = Math.round(font * 1.2);
        label.isBold = true;
        label.color = TEXT;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        node.off(Node.EventType.TOUCH_END);
        if (onPress) {
            node.on(Node.EventType.TOUCH_END, (event: { propagationStopped: boolean }) => {
                event.propagationStopped = true;
                onPress();
            });
        }
    },

    /** 已放進卡組：外圈亮框＋右側打勾 */
    pick(card: Node, on: boolean): void {
        const node = part(card, 'PickedMark');
        node.active = on;
        if (!on) return;
        const { width, height } = card.getComponent(UITransform)!;
        const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
        g.clear();
        g.strokeColor = new Color(90, 200, 120, 255);
        g.lineWidth = 8;
        g.roundRect(-width / 2 + 3, -height / 2 + 3, width - 6, height - 6, 10);
        g.stroke();
        const x = width / 2 - 44;
        g.fillColor = new Color(40, 122, 76, 255);
        g.circle(x, 0, 30);
        g.fill();
        g.strokeColor = TEXT;
        g.lineWidth = 7;
        g.moveTo(x - 14, 0); g.lineTo(x - 3, -12); g.lineTo(x + 15, 12);
        g.stroke();
    },
};
