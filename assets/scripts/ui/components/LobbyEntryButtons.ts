/**
 * LobbyEntryButtons — 大廳角落的榮譽牆入口按鈕（畫面節點建立）。
 * 文字與顯示規則見 ui/core/LobbyEntryController.ts；這裡只負責節點與點擊綁定。
 */
import { Button, Color, Graphics, Label, Node, Widget, UITransform } from 'cc';
import type { HonorWallEntryView } from '../core/LobbyEntryController';
import { peekOrientation } from '../core/OrientationManager';
import { entryButtonLayout, honorBottomLandscape } from '../core/LobbyEntryLayout';
import { getHallHonorGap, getHallStreetBottom, getHallStreetScale } from '../../core/systems/HallLandscapeChrome';

export const HONOR_WALL_ENTRY_NODE_NAME = 'HonorWallEntry';
// 方向相關尺寸（直屏：高 ≥88、字級 ≥32）由 LobbyEntryLayout 提供，橫屏回傳原值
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
        const lay = entryButtonLayout(peekOrientation());
        const BUTTON_SIZE = lay.button;
        const HINT_SIZE = lay.hint;
        node = new Node(HONOR_WALL_ENTRY_NODE_NAME);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform).setContentSize(BUTTON_SIZE.width, BUTTON_SIZE.height);
        const widget = node.addComponent(Widget);
        // 錨點放在右側中下段（推進一季按鈕上方的空位），避開右上角內政／人脈面板標題與卡片
        widget.isAlignBottom = true;
        widget.bottom = lay.bottom;
        widget.isAlignRight = true;
        widget.right = lay.right;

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
        label.fontSize = lay.labelFont;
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
        hint.fontSize = lay.hintFont;
        hint.lineHeight = HINT_SIZE.height;
        hint.color = HINT_COLOR;
        hint.horizontalAlign = Label.HorizontalAlign.RIGHT;
        hint.verticalAlign = Label.VerticalAlign.CENTER;

        node.addComponent(Button).node.on(Button.EventType.CLICK, onClick, parent);
    }

    // 橫屏：逛逛鈕在小視窗會放大，榮譽牆每次都依目前倍率與資料檔間距重算 bottom，永遠在逛逛鈕上緣之上（直屏已收進 ☰）
    if (peekOrientation() !== 'portrait') {
        const widget = node.getComponent(Widget);
        const canvasH = parent.getComponent(UITransform)?.height ?? 0;
        if (widget && canvasH > 0) {
            const bottom = honorBottomLandscape(canvasH, getHallStreetScale(), getHallHonorGap(), getHallStreetBottom());
            if (widget.bottom !== bottom) {
                widget.bottom = bottom;
                widget.updateAlignment();
            }
        }
    }
    const labelComp = node.getChildByName('Label')?.getComponent(Label);
    if (labelComp) labelComp.string = view.label;
    const hintNode = node.getChildByName('Hint');
    const hintComp = hintNode?.getComponent(Label);
    if (hintNode && hintComp) {
        hintNode.active = view.hint !== null;
        hintComp.string = view.hint ?? '';
    }
    // 直屏：榮譽牆入口收進 ☰（總 PM 12/16），底欄上方不放第二顆鈕，避免壓到推進一季／出去逛逛
    if (peekOrientation() === 'portrait') node.active = false;
    return node;
}
