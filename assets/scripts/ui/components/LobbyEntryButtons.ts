/**
 * LobbyEntryButtons — 大廳角落的榮譽牆入口按鈕（畫面節點建立）。
 * 文字與顯示規則見 ui/core/LobbyEntryController.ts；這裡只負責節點與點擊綁定。
 */
import { Button, Color, Graphics, Label, Node, Widget, UITransform } from 'cc';
import type { HonorWallEntryView } from '../core/LobbyEntryController';

export const HONOR_WALL_ENTRY_NODE_NAME = 'HonorWallEntry';
const BUTTON_SIZE = { width: 168, height: 48, radius: 10 };
/** 入口距畫面底緣的距離（像素），避開右下「推進一季」按鈕 */
const ENTRY_BOTTOM_OFFSET = 130;
const HINT_SIZE = { width: 360, height: 28 };
const FILL_COLOR = new Color(18, 26, 24, 230);
const BORDER_COLOR = new Color(134, 225, 165, 160);
const TEXT_COLOR = new Color(226, 240, 230, 255);
const HINT_COLOR = new Color(230, 214, 160, 255);

/**
 * 取得（或建立）榮譽牆入口並套用 view 的文字與預告。
 * 重複呼叫只更新文字，不會疊出第二顆按鈕。
 */
export function applyLobbyHonorWallEntry(parent: Node, view: HonorWallEntryView, onClick: () => void): Node {
    let node = parent.getChildByName(HONOR_WALL_ENTRY_NODE_NAME);
    if (!node) {
        node = new Node(HONOR_WALL_ENTRY_NODE_NAME);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform).setContentSize(BUTTON_SIZE.width, BUTTON_SIZE.height);
        const widget = node.addComponent(Widget);
        // 錨點放在右側中下段（推進一季按鈕上方的空位），避開右上角內政／人脈面板標題與卡片
        widget.isAlignBottom = true;
        widget.bottom = ENTRY_BOTTOM_OFFSET;
        widget.isAlignRight = true;
        widget.right = 24;

        const graphics = node.addComponent(Graphics);
        graphics.fillColor = FILL_COLOR;
        graphics.strokeColor = BORDER_COLOR;
        graphics.lineWidth = 2;
        graphics.roundRect(-BUTTON_SIZE.width / 2, -BUTTON_SIZE.height / 2, BUTTON_SIZE.width, BUTTON_SIZE.height, BUTTON_SIZE.radius);
        graphics.fill();
        graphics.stroke();

        const labelNode = new Node('Label');
        labelNode.layer = parent.layer;
        labelNode.parent = node;
        labelNode.addComponent(UITransform).setContentSize(BUTTON_SIZE.width, BUTTON_SIZE.height);
        const label = labelNode.addComponent(Label);
        label.fontSize = 20;
        label.lineHeight = BUTTON_SIZE.height;
        label.color = TEXT_COLOR;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;

        const hintNode = new Node('Hint');
        hintNode.layer = parent.layer;
        hintNode.parent = node;
        // 提示放在按鈕上方、右緣對齊按鈕，整段留在畫面內（舊版往下右溢出被切掉）
        hintNode.setPosition(BUTTON_SIZE.width / 2 - HINT_SIZE.width / 2, BUTTON_SIZE.height / 2 + HINT_SIZE.height / 2 + 4, 0);
        hintNode.addComponent(UITransform).setContentSize(HINT_SIZE.width, HINT_SIZE.height);
        const hint = hintNode.addComponent(Label);
        hint.fontSize = 18;
        hint.lineHeight = HINT_SIZE.height;
        hint.color = HINT_COLOR;
        hint.horizontalAlign = Label.HorizontalAlign.RIGHT;
        hint.verticalAlign = Label.VerticalAlign.CENTER;

        node.addComponent(Button).node.on(Button.EventType.CLICK, onClick, parent);
    }

    const labelComp = node.getChildByName('Label')?.getComponent(Label);
    if (labelComp) labelComp.string = view.label;
    const hintNode = node.getChildByName('Hint');
    const hintComp = hintNode?.getComponent(Label);
    if (hintNode && hintComp) {
        hintNode.active = view.hint !== null;
        hintComp.string = view.hint ?? '';
    }
    return node;
}
