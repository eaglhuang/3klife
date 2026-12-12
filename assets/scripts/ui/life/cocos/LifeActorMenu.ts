/**
 * LifeActorMenu — 生活圈點 Q 頭後跳出的小選單（送禮、結拜…各入口共用一個）。
 *
 * 只負責節點與點擊：每個選項由呼叫端給文字、是否可按、不可按時的說明；
 * 不可按的選項顯示灰色，點下去只顯示說明、不關閉選單。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';

export interface ActorMenuEntry {
    readonly key: string;
    readonly label: string;
    readonly enabled: boolean;
    /** 不可按時顯示的原因 */
    readonly hint?: string;
    readonly onTap: () => void;
}

export interface ActorMenuOpts {
    readonly title: string;
    readonly closeLabel: string;
    readonly entries: readonly ActorMenuEntry[];
    readonly onClose?: () => void;
}

const C_SCRIM = new Color(0, 0, 0, 110);
const C_PANEL = new Color(28, 32, 44, 250);
const C_BTN = new Color(70, 110, 170, 255);
const C_BTN_OFF = new Color(90, 96, 110, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(255, 214, 120, 255);

const { ccclass } = _decorator;

@ccclass('LifeActorMenu')
export class LifeActorMenu extends Component {
    public static readonly NODE_NAME = 'LifeActorMenu';
    private hintLb!: Label;

    /** 開啟選單（覆蓋父節點）；同名節點已在時不重複開 */
    public static open(parent: Node, opts: ActorMenuOpts): LifeActorMenu | null {
        if (parent.getChildByName(LifeActorMenu.NODE_NAME)) return null;
        const root = newUiNode(LifeActorMenu.NODE_NAME, parent);
        const pui = parent.getComponent(UITransform);
        const w = pui ? pui.width : 1280;
        const h = pui ? pui.height : 720;
        root.getComponent(UITransform)!.setContentSize(w, h);
        root.setPosition(-w * (pui ? pui.anchorX : 0), -h * (pui ? pui.anchorY : 0), 0);
        const menu = root.addComponent(LifeActorMenu);
        menu.build(w, h, opts, () => { if (root.isValid) root.destroy(); opts.onClose?.(); });
        return menu;
    }

    private build(w: number, h: number, opts: ActorMenuOpts, close: () => void): void {
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, w, h);
        scrim.on(Node.EventType.TOUCH_END, close);

        const rowH = Math.max(56, h * 0.085);
        const pw = Math.min(w * 0.4, 420);
        const total = opts.entries.length + 1;
        const ph = rowH * (total + 1.6);
        const panel = makeBox(this.node, 'Panel', C_PANEL);
        placeBox(panel, (w - pw) / 2, (h - ph) / 2, pw, ph);
        panel.on(Node.EventType.TOUCH_END, () => undefined);

        const tn = newUiNode('TitleBox', this.node);
        placeBox(tn, (w - pw) / 2, (h + ph) / 2 - rowH * 1.1, pw, rowH);
        const title = makeLabel(tn, 'Title', 30, C_TEXT);
        title.string = opts.title;
        fitLabel(title, pw, rowH, 8);

        let y = (h + ph) / 2 - rowH * 1.1;
        for (const e of opts.entries) {
            y -= rowH * 1.05;
            const btn = makeBox(this.node, `Entry_${e.key}`, e.enabled ? C_BTN : C_BTN_OFF);
            placeBox(btn, (w - pw) / 2 + pw * 0.08, y, pw * 0.84, rowH * 0.9);
            const lb = makeLabel(btn, 'Text', 26, C_TEXT);
            lb.string = e.label;
            fitLabel(lb, pw * 0.84, rowH * 0.9, 6);
            btn.on(Node.EventType.TOUCH_END, () => {
                if (e.enabled) { close(); e.onTap(); } else this.hintLb.string = e.hint ?? '';
            });
        }

        y -= rowH * 1.05;
        const closeBtn = makeBox(this.node, 'Close', C_CLOSE);
        placeBox(closeBtn, (w - pw) / 2 + pw * 0.08, y, pw * 0.84, rowH * 0.9);
        const cl = makeLabel(closeBtn, 'Text', 26, C_TEXT);
        cl.string = opts.closeLabel;
        fitLabel(cl, pw * 0.84, rowH * 0.9, 6);
        closeBtn.on(Node.EventType.TOUCH_END, close);

        // 灰色選項的說明列（面板下緣）
        const hb = newUiNode('HintBox', this.node);
        placeBox(hb, (w - pw) / 2, (h - ph) / 2 - rowH * 1.1, pw, rowH);
        this.hintLb = makeLabel(hb, 'Hint', 22, C_SUB);
        fitLabel(this.hintLb, pw, rowH, 8);
    }
}
