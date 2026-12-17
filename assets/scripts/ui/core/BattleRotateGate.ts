// @spec-source → 總 PM 派工 12/17：戰場與大街先維持橫式，直屏進戰場前要先提示轉橫
/**
 * BattleRotateGate — 手機直拿時按「出征」，進戰場前先蓋一整頁「請把手機轉成橫的」。
 * 轉成橫的（畫面寬大於高）就自動繼續進戰場；也可以按「先不去」留在原地。
 *
 * - 判斷只看實際視窗大小（寬 ≤ 高就是直拿），所以桌機視窗、QA 無頭瀏覽器、網址強制直屏的測試都不受影響。
 * - 純判斷放在 battleNeedsRotate，方便測試；畫面與監聽放在 showBattleRotateGate。
 *
 * Unity 對照：像進橫向關卡前的「請旋轉裝置」遮罩，用 Screen.width/height 判斷，轉對了才 LoadScene。
 */
import { BlockInputEvents, Canvas, Color, director, Graphics, Label, Layers, Node, UITransform, view, Widget } from 'cc';

export interface FrameLike { width: number; height: number }

/** 視窗是直的（寬不大於高）就要先轉橫；尺寸不明（0）時不擋，避免誤擋 */
export function battleNeedsRotate(frame: FrameLike | null | undefined): boolean {
    if (!frame || !(frame.width > 0) || !(frame.height > 0)) return false;
    return frame.height > frame.width;
}

export const ROTATE_TEXT = {
    title: '請把手機轉成橫的',
    body: '戰場要橫著看才完整，轉過來就會自動出發。',
    cancel: '先不去',
    proceed: '照樣進去',
} as const;

export type RotateText = { title: string; body: string; cancel: string; proceed: string };

const GATE_NAME = 'BattleRotateGate';
let active: Node | null = null;
let activeOff: (() => void) | null = null;

function frameNow(): FrameLike {
    const f = view.getFrameSize();
    return { width: f.width, height: f.height };
}

function labelNode(parent: Node, text: string, size: number, color: Color, y: number, width: number): Node {
    const n = new Node('Label');
    n.layer = Layers.Enum.UI_2D;
    parent.addChild(n);
    n.setPosition(0, y, 0);
    n.addComponent(UITransform).setContentSize(width, size * 3);
    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = size;
    l.lineHeight = Math.round(size * 1.4);
    l.color = color;
    l.overflow = Label.Overflow.SHRINK;
    l.enableWrapText = true;
    return n;
}

/** 把整頁提示蓋在目前場景最上層；已經在顯示就不重複。onReady＝轉橫後繼續；onCancel＝玩家選擇不去 */
export function showBattleRotateGate(text: RotateText, onReady: () => void, onCancel?: () => void, onProceed?: () => void): void {
    if (active) return;
    const scene = director.getScene();
    if (!scene) { onReady(); return; }
    const host = scene.getComponentInChildren(Canvas)?.node ?? scene;
    const size = view.getVisibleSize();
    const w = Math.max(size.width, 1);
    const h = Math.max(size.height, 1);

    const root = new Node(GATE_NAME);
    root.layer = Layers.Enum.UI_2D;
    host.addChild(root);
    root.setSiblingIndex(host.children.length - 1);
    root.addComponent(UITransform).setContentSize(w, h);
    const widget = root.addComponent(Widget);
    widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
    widget.top = widget.bottom = widget.left = widget.right = 0;
    root.addComponent(BlockInputEvents);
    const g = root.addComponent(Graphics);
    g.fillColor = new Color(14, 10, 6, 255);
    g.rect(-w / 2, -h / 2, w, h);
    g.fill();

    const textW = w * 0.82;
    const unit = Math.min(w, h);
    labelNode(root, text.title, Math.round(unit * 0.085), new Color(240, 200, 102, 255), h * 0.12, textW);
    labelNode(root, text.body, Math.round(unit * 0.052), new Color(243, 232, 207, 255), -h * 0.02, textW);
    // 兩顆鈕：照樣進去（不強迫轉橫，桌機窄視窗與直屏也能打）、先不去
    const bw = unit * 0.62;
    const bh = Math.max(56, unit * 0.14);
    const addButton = (label: string, y: number, fill: Color, ink: Color, onTap: () => void): void => {
        const n = labelNode(root, label, Math.round(unit * 0.058), ink, y, bw);
        n.getComponent(UITransform)!.setContentSize(bw, bh);
        const bg = new Node('ButtonBg');
        bg.layer = Layers.Enum.UI_2D;
        n.insertChild(bg, 0);
        bg.addComponent(UITransform).setContentSize(bw, bh);
        const bgG = bg.addComponent(Graphics);
        bgG.fillColor = fill;
        bgG.roundRect(-bw / 2, -bh / 2, bw, bh, 12);
        bgG.fill();
        n.on(Node.EventType.TOUCH_END, onTap);
    };
    const close = (): void => {
        activeOff?.();
        activeOff = null;
        if (root.isValid) root.destroy();
        active = null;
    };
    const check = (): void => {
        if (battleNeedsRotate(frameNow())) return;
        close();
        onReady();
    };
    addButton(text.proceed, -h * 0.17, new Color(200, 150, 44, 255), new Color(42, 26, 8, 255), () => { close(); (onProceed ?? onReady)(); });
    addButton(text.cancel, -h * 0.17 - bh * 1.4, new Color(58, 48, 38, 255), new Color(243, 232, 207, 255), () => { close(); onCancel?.(); });
    view.on('canvas-resize', check);
    activeOff = () => { view.off('canvas-resize', check); };
    active = root;
}
