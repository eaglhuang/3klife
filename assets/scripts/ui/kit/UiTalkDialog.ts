/** UiTalkDialog — 把設計稿的對話節點穿成「頭像＋名字＋台詞」的不透明淺底對白框；節點與選項鈕沿用原本的。 */
import { Color, Graphics, Label, LabelOutline, LabelShadow, Layout, Mask, Node, Sprite, UITransform, Widget } from 'cc';
import { talkDialogLayout, type TalkBox } from '../../shared/TalkDialogLayout';
import { uiNode, uiPlace, uiPx } from './UiKitNodes';
import { borrowInto } from '../core/AvatarBorrows';
import type { BorrowedPortrait } from '../core/GeneralAvatarLoader';

export const UI_TALK_BACK = 'UiTalkBack';
const PAPER = new Color(253, 247, 232, 255);
const RIM = new Color(166, 130, 48, 255);
const NAME_INK = new Color(122, 30, 24, 255);
const BODY_INK = new Color(36, 22, 8, 255);

/** 穿好版面並回傳框的大小（設計單位） */
export function dressTalkDialog(
    bubble: Node, nameNode: Node, textNode: Node, choiceRow: Node | null, maxWidth: number,
    text: string, faceKey: string, face: () => Promise<BorrowedPortrait | null>,
): { width: number; height: number } {
    const withChoices = !!choiceRow?.active;
    const box = talkDialogLayout(maxWidth, uiPx(1), text, withChoices);
    const layout = bubble.getComponent(Layout);
    if (layout) layout.enabled = false;
    bubble.getComponent(UITransform)?.setContentSize(box.w, box.h);

    let back = bubble.getChildByName(UI_TALK_BACK);
    if (!back) {
        back = uiNode(bubble, UI_TALK_BACK);
        back.addComponent(Graphics);
    }
    back.setSiblingIndex(0);
    uiPlace(back, { x: 0, y: 0, w: box.w, h: box.h });
    const g = back.getComponent(Graphics)!;
    g.clear();
    g.fillColor = PAPER;
    g.strokeColor = RIM;
    g.lineWidth = uiPx(2);
    g.roundRect(-box.w / 2, -box.h / 2, box.w, box.h, uiPx(14));
    g.fill();
    g.stroke();

    let clip = back.getChildByName('Face');
    if (!clip) {
        clip = uiNode(back, 'Face');
        clip.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
        uiNode(clip, 'Art').addComponent(Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
    }
    uiPlace(clip, box.face);
    const art = clip.children[0];
    const sprite = art.getComponent(Sprite)!;
    sprite.spriteFrame = null;
    // 晚到的圖不可蓋掉下一位
    (clip as Node & { faceKey?: string }).faceKey = faceKey;
    void borrowInto(clip, face).then((frame) => {
        if (!frame || !clip!.isValid || (clip as Node & { faceKey?: string }).faceKey !== faceKey) return;
        sprite.spriteFrame = frame;
        const size = frame.originalSize;
        const k = Math.max(box.face.w / size.width, box.face.h / size.height);
        // 頭像多半是半身：對齊上緣才看得到臉
        uiPlace(art, { x: 0, y: box.face.h / 2 - size.height * k / 2, w: size.width * k, h: size.height * k });
    }).catch(() => undefined);

    write(nameNode, box.name, box.font, box.lineHeight, NAME_INK, true);
    write(textNode, box.text, box.font, box.lineHeight, BODY_INK, false);
    if (choiceRow && box.choices) {
        const widget = choiceRow.getComponent(Widget);
        if (widget) widget.enabled = false;
        const height = choiceRow.getComponent(UITransform)?.height ?? box.choices.h;
        const scale = box.choices.h / Math.max(1, height);
        const width = (choiceRow.getComponent(UITransform)?.width ?? 0) * scale;
        choiceRow.setScale(scale, scale, 1);
        choiceRow.setPosition(Math.max(0, box.choices.w - width) / 2, box.choices.y, 0);
        // 整列放大後鈕上的字不可比台詞大
        for (const button of choiceRow.children) {
            const label = button.getComponent(Label) ?? button.children[0]?.getComponent(Label);
            if (!label) continue;
            label.fontSize = Math.ceil(box.font / scale);
            label.lineHeight = Math.ceil(box.lineHeight / scale);
        }
    }
    return { width: box.w, height: box.h };
}

function write(node: Node, box: TalkBox, font: number, lineHeight: number, ink: Color, bold: boolean): void {
    const widget = node.getComponent(Widget);
    if (widget) widget.enabled = false;
    const label = node.getComponent(Label) ?? node.children[0]?.getComponent(Label);
    if (!label) return;
    // 深字不描邊、不加影，才清楚
    for (const effect of [label.node.getComponent(LabelOutline), label.node.getComponent(LabelShadow)]) if (effect) effect.enabled = false;
    const styled = label as Label & { enableOutline?: boolean; enableShadow?: boolean };
    styled.enableOutline = false;
    styled.enableShadow = false;
    label.fontSize = font;
    label.lineHeight = lineHeight;
    label.color = ink;
    label.isBold = bold;
    label.enableWrapText = true;
    label.overflow = Label.Overflow.SHRINK;
    label.horizontalAlign = Label.HorizontalAlign.LEFT;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    uiPlace(node, box);
}
