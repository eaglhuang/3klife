/**
 * LifeSwornPanel — 結拜焚香儀式（三行逐行出現）與盟約名單（Cocos 畫面端）。
 *
 * 文字由 ui/life/LifeSwornModel.ts 組好傳入；這裡只管節點與逐行顯示。
 * 儀式：lines 逐行（每行約 1 秒）顯示後出現關閉鈕；名單：直接列出 rows。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';

export interface SwornPanelOpts {
    readonly title: string;
    /** 儀式逐行文字；名單模式不給 */
    readonly lines?: readonly string[];
    /** 名單列；儀式模式不給 */
    readonly rows?: readonly string[];
    readonly emptyText?: string;
    readonly closeLabel: string;
    readonly onClose?: () => void;
}

const LINE_GAP_SEC = 1;
const MAX_ROWS = 8;
const C_SCRIM = new Color(0, 0, 0, 170);
const C_PANEL = new Color(40, 24, 20, 250);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 240, 210, 255);
const C_GOLD = new Color(255, 214, 120, 255);

const { ccclass } = _decorator;

@ccclass('LifeSwornPanel')
export class LifeSwornPanel extends Component {
    public static readonly NODE_NAME = 'LifeSwornPanel';
    private lineLabels: Label[] = [];
    private lines: readonly string[] = [];
    private shown = 0;
    private closeBtn!: Node;

    public static open(parent: Node, opts: SwornPanelOpts): LifeSwornPanel | null {
        if (parent.getChildByName(LifeSwornPanel.NODE_NAME)) return null;
        const root = newUiNode(LifeSwornPanel.NODE_NAME, parent);
        const pui = parent.getComponent(UITransform);
        const w = pui ? pui.width : 1280;
        const h = pui ? pui.height : 720;
        root.getComponent(UITransform)!.setContentSize(w, h);
        root.setPosition(-w * (pui ? pui.anchorX : 0), -h * (pui ? pui.anchorY : 0), 0);
        const panel = root.addComponent(LifeSwornPanel);
        panel.build(w, h, opts, () => { if (root.isValid) root.destroy(); opts.onClose?.(); });
        return panel;
    }

    private build(w: number, h: number, opts: SwornPanelOpts, close: () => void): void {
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, w, h);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);
        const pw = Math.min(w * 0.6, 640);
        const px = (w - pw) / 2;
        const panel = makeBox(this.node, 'Panel', C_PANEL);
        placeBox(panel, px, h * 0.1, pw, h * 0.8);

        const place = (name: string, y: number, hh: number, size: number, color: Color): Label => {
            const box = newUiNode(name, this.node);
            placeBox(box, px + pw * 0.04, y, pw * 0.92, hh);
            const lb = makeLabel(box, 'Text', size, color);
            fitLabel(lb, pw * 0.92, hh, 8);
            return lb;
        };
        place('Title', h * 0.78, h * 0.08, 36, C_GOLD).string = opts.title;

        const count = opts.lines ? opts.lines.length : Math.min(MAX_ROWS, opts.rows?.length ?? 0);
        const texts = opts.lines ?? opts.rows ?? [];
        for (let i = 0; i < Math.max(count, 1); i++) {
            const lb = place(`Line${i}`, h * 0.66 - i * h * 0.075, h * 0.07, 28, C_TEXT);
            lb.string = opts.lines ? '' : (texts[i] ?? opts.emptyText ?? '');
            this.lineLabels.push(lb);
        }

        const cb = makeBox(this.node, 'Close', C_CLOSE);
        placeBox(cb, px + pw * 0.3, h * 0.14, pw * 0.4, h * 0.08);
        const cl = makeLabel(cb, 'Text', 26, C_TEXT);
        cl.string = opts.closeLabel;
        fitLabel(cl, pw * 0.4, h * 0.08, 6);
        cb.on(Node.EventType.TOUCH_END, close);
        this.closeBtn = cb;

        if (opts.lines) {
            // 儀式：逐行出現，播完才給關閉鈕
            this.lines = opts.lines;
            cb.active = false;
            this.schedule(this.showNext, LINE_GAP_SEC, opts.lines.length - 1, 0.3);
        }
    }

    private showNext(): void {
        const lb = this.lineLabels[this.shown];
        if (lb) lb.string = this.lines[this.shown];
        this.shown++;
        if (this.shown >= this.lines.length) this.scheduleOnce(() => { this.closeBtn.active = true; }, 0.6);
    }
}
