// @spec-source → PROG-2-12389 轉蛋畫面字收進框內（橫屏保底字、我的餘額、十連原價）
/**
 * GachaFrameFit — 轉蛋畫面三處字收進框內（依 cc，單測以 GachaTextFit 的算式為準）。
 *
 * 1. 保底進度一行（Pool*Guarantee）：框內寬＝保底框內寬；用引擎 SHRINK 收字、允許換行。
 * 2. 「我的餘額」值：寬＝父框內寬扣掉同排其他兄弟（「我的餘額」字）與間距；SHRINK 單行。
 * 3. 十連原價：寬＝價格底框內寬扣掉圖示與現價；SHRINK 單行；有刪除線（Graphics 畫一條線，與現價相同時不顯示）。
 *
 * 只改顯示（字的框與縮放），不碰價格數字、機率與付費／抽卡流程。
 */
import { Graphics, Label, Layout, Node, UITransform } from 'cc';
import { slotWidth, type FrameParent } from './GachaTextFit';
import { GACHA_NODES } from './GachaScreenNodes';

const STRIKE_NODE = 'StrikeLine';

/** 這個節點名要不要收框（轉蛋頁的保底字、餘額、十連原價） */
export function isGachaFrameFitNode(name: string): boolean {
    return name === GACHA_NODES.balance || name === GACHA_NODES.pullTenOriginalCost || /Guarantee$/.test(name);
}

/** 節點本身是 Label 就用它，否則取第一個子孫 Label */
function labelOf(node: Node): Label | null {
    return node.getComponent(Label) ?? node.getComponentInChildren(Label);
}

/** 把 label 收進父框的可用寬；保底字允許換行，其餘單行。 */
export function fitGachaLabelInFrame(node: Node | null, name: string): void {
    if (!node) return;
    const label = labelOf(node);
    const ln = label?.node;
    const parent = ln?.parent;
    if (!label || !ln || !parent) return;
    const parentUi = parent.getComponent(UITransform);
    const ui = ln.getComponent(UITransform);
    if (!parentUi || !ui) return;
    const lay = parent.getComponent(Layout);
    const frame: FrameParent = {
        width: parentUi.width,
        paddingLeft: lay?.paddingLeft ?? 0,
        paddingRight: lay?.paddingRight ?? 0,
        horizontal: lay?.type === Layout.Type.HORIZONTAL,
        spacingX: lay?.spacingX ?? 0,
    };
    const siblings = parent.children
        .filter((c) => c !== ln && c.active)
        .map((c) => c.getComponent(UITransform)?.width ?? 0);
    const avail = slotWidth(frame, siblings);
    if (avail <= 0) return;
    ui.setContentSize(avail, ui.height);
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = /Guarantee$/.test(name);
    if (name === GACHA_NODES.pullTenOriginalCost) drawGachaStrike(ln, label);
}

/** 十連原價刪除線：子節點 Graphics 畫一條水平線；原價隱藏時線跟著隱藏。 */
function drawGachaStrike(host: Node, label: Label): void {
    let line = host.getChildByName(STRIKE_NODE);
    if (!line) {
        line = new Node(STRIKE_NODE);
        line.addComponent(UITransform);
        line.addComponent(Graphics);
        host.addChild(line);
    }
    const ui = host.getComponent(UITransform);
    const lineUi = line.getComponent(UITransform);
    const g = line.getComponent(Graphics);
    if (!ui || !lineUi || !g) return;
    lineUi.setContentSize(ui.width, ui.height);
    g.clear();
    g.strokeColor = label.color.clone();
    g.lineWidth = Math.max(2, label.fontSize / 10);
    g.moveTo(-ui.width / 2, 0);
    g.lineTo(ui.width / 2, 0);
    g.stroke();
}
