// @spec-source → 見 docs/cross-reference-index.md
/** MarriageProposalReflow — 把 MarriageProposalLayout 套到版面節點上（View）。 */
import { Label, Node, UITransform, Widget } from 'cc';
import { marriageNoticeSlot, marriageProposalLayout, type MpBox } from '../core/MarriageProposalLayout';

const BUTTON_LABELS: ReadonlyArray<readonly [string, string]> = [
    ['btnCloseMp', 'closeMpLabel'], ['btnCycleMpStat', 'cycleMpStatLabel'], ['btnProbeMpStat', 'probeMpStatLabel'],
    ['btnAcceptMp', 'acceptMpLabel'], ['btnDeclineMp', 'declineMpLabel'],
];

function place(node: Node, box: MpBox): void {
    const widget = node.getComponent(Widget);
    if (widget) widget.enabled = false;
    node.getComponent(UITransform)?.setContentSize(box.w, box.h);
    node.setPosition(box.x, box.y, 0);
    const label = node.getComponent(Label);
    if (label) {
        label.enableWrapText = true;
        label.overflow = Label.Overflow.SHRINK;
    }
}

export function reflowMarriageProposal(host: Node, getNode: (id: string) => Node | null | undefined): void {
    const size = host.getComponent(UITransform);
    if (!size) return;
    const layout = marriageProposalLayout(size.width, size.height);
    const card = getNode('mpCard');
    if (card) place(card, { x: 0, y: 0, ...layout.card });
    for (const [id, box] of Object.entries(layout.boxes)) {
        const node = getNode(id);
        if (node) place(node, box);
    }
    // 提示優先：有提親、嫁妝列被隱藏時，提示框佔嫁妝列的位置
    const notice = getNode('mpNotice');
    if (notice) place(notice, marriageNoticeSlot(layout, !!getNode('mpPanel')?.active && !getNode('mpGift')?.active));
    for (const [button, labelId] of BUTTON_LABELS) {
        const label = getNode(labelId);
        const box = layout.boxes[button];
        if (label) place(label, { x: 0, y: 0, w: box.w - 32, h: box.h - 20 });
    }
}
