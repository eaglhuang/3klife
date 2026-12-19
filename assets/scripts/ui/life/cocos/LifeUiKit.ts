// @spec-source → QSOC-01 第 4 章；PROG-2-10214
/**
 * LifeUiKit — 生活層畫面的小工具（Cocos 端）：白色 SpriteFrame、方塊節點、文字節點
 *
 * 全部節點錨點 (0,0)、座標＝左下角，和 ScenePanelController 的矩形（原點左下、y 往上）同一套，
 * 呼叫端只要減掉「畫面一半」就能放進以中心為原點的根節點。
 * 白色貼圖全遊戲只建一張：用 Sprite.color 上色，不為每個方塊配一張圖。
 */
import { Color, Label, Layers, Node, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';

let whiteFrame: SpriteFrame | null = null;

/** 共用白色 SpriteFrame（2×2，一張貼圖） */
export function getWhiteFrame(): SpriteFrame {
    if (whiteFrame && whiteFrame.isValid) return whiteFrame;
    const tex = new Texture2D();
    tex.reset({ width: 2, height: 2, format: Texture2D.PixelFormat.RGBA8888 });
    tex.uploadData(new Uint8Array(16).fill(255));
    const f = new SpriteFrame();
    f.texture = tex;
    whiteFrame = f;
    return f;
}

export function hexToColor(hex: string, alpha = 255): Color {
    const h = hex.replace('#', '');
    return new Color(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), alpha);
}

export function newUiNode(name: string, parent: Node | null): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    const ui = n.addComponent(UITransform);
    ui.setAnchorPoint(0, 0);
    if (parent) parent.addChild(n);
    return n;
}

/** 單色方塊（Sprite＋共用白貼圖）。frame 可換成別的圖（例如圓形） */
/**
 * 把整棵子樹的錨點設為中心（0.5, 0.5）。
 * newUiNode 預設左下錨點，但 placeBox 與各面板的版面都以中心為座標原點；
 * 全螢幕面板若不設中心錨點，遮罩與面板會整個偏到右上，離開鈕與買賣鈕會被裁掉或點不到。
 */
export function centerAnchorTree(root: Node): Node {
    const walk = (n: Node): void => {
        n.getComponent(UITransform)?.setAnchorPoint(0.5, 0.5);
        n.children.forEach(walk);
    };
    walk(root);
    return root;
}

export function makeBox(parent: Node | null, name: string, color: Color, frame: SpriteFrame | null = null): Node {
    const n = newUiNode(name, parent);
    const sp = n.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.spriteFrame = frame ?? getWhiteFrame();
    sp.color = color;
    return n;
}

export function placeBox(n: Node, x: number, y: number, w: number, h: number): void {
    n.setPosition(x, y, 0);
    n.getComponent(UITransform)!.setContentSize(w, h);
}

export function setBoxColor(n: Node, color: Color): void {
    const sp = n.getComponent(Sprite);
    if (sp) sp.color = color;
}

/** 文字：放在 box 內，填滿 box，水平垂直置中（或靠左）；字太長自動縮小 */
export function makeLabel(parent: Node, name: string, fontSize: number, color: Color, align: 'center' | 'left' | 'right' = 'center'): Label {
    const n = newUiNode(name, parent);
    const lb = n.addComponent(Label);
    lb.fontSize = fontSize;
    lb.lineHeight = Math.round(fontSize * 1.2);
    lb.color = color;
    lb.overflow = Label.Overflow.SHRINK;
    lb.enableWrapText = false;
    lb.horizontalAlign = align === 'center' ? Label.HorizontalAlign.CENTER : align === 'left' ? Label.HorizontalAlign.LEFT : Label.HorizontalAlign.RIGHT;
    lb.verticalAlign = Label.VerticalAlign.CENTER;
    return lb;
}

/** 把文字節點撐滿父 box（含左右內縮） */
export function fitLabel(lb: Label, w: number, h: number, padX = 0): void {
    lb.node.setPosition(padX, 0, 0);
    lb.node.getComponent(UITransform)!.setContentSize(Math.max(0, w - padX * 2), h);
}

/**
 * 可點按鈕的共用掛法：同時掛 TOUCH_START（空監聽）與 TOUCH_END。
 * 只掛 TOUCH_END 時，真實點擊會被外層 Scrim 吃掉直接關面板（工坊卡、資訊面板按鈕都中過），所以統一由這裡掛。
 */
export function onTapButton(node: Node, onTap: () => void): void {
    node.on(Node.EventType.TOUCH_START, () => undefined);
    node.on(Node.EventType.TOUCH_END, onTap);
}
