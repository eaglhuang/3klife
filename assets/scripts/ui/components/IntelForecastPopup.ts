// @spec-source → 情報購買（PROG-2-11359）；畫面入口（PROG-2-11396）；彈窗（PROG-2-11415）
/**
 * IntelForecastPopup — 打聽消息後的「下季預測」彈窗（View 層）。
 *
 * - 全程式建構（不用預製體），紙面底色與墨色沿用 SeasonNewsPopup（同一套小報風格）。
 * - 內容由呼叫端給：標題一行＋最多 6 件預測，每件一行；底部一顆關閉鈕。
 * - 版面一律用宿主尺寸的比例定位；宿主尺寸變了（SIZE_CHANGED）自動重排。
 * - 點任意處或關閉鈕收起；show() 的 Promise 在收起時完成。節點收起後重用，不每次重建。
 */
import { Color, Graphics, Label, Node, Tween, tween, UITransform, Vec3, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { ACCENT, INK, INK_SOFT, PAPER_BORDER, PAPER_FILL, SHADE } from './SeasonNewsPopup';

/** 紙面佔宿主的比例 */
export const INTEL_FORECAST_PAPER_RATIO = { width: 0.56, height: 0.62 } as const;
/** 單次最多顯示幾件預測（超過截斷） */
export const INTEL_FORECAST_MAX_ROWS = 6;
/** 預測行的中心高度範圍（紙面高度比例，0＝底、1＝頂） */
const ROW_TOP = 0.7;
const ROW_BOTTOM = 0.28;
/** 關閉鈕在紙面比例中的位置與大小 */
const CLOSE_RECT = { fx: 0.5, fy: 0.1, fw: 0.34, fh: 0.09 } as const;

/** 把預測行平均排在 [ROW_BOTTOM, ROW_TOP]；只有一行時放在中間 */
export function intelForecastRowFy(count: number): number[] {
    if (count <= 0) return [];
    if (count === 1) return [(ROW_TOP + ROW_BOTTOM) / 2];
    const step = (ROW_TOP - ROW_BOTTOM) / (count - 1);
    return Array.from({ length: count }, (_, i) => ROW_TOP - step * i);
}

/** 截斷到 1～6 件（空陣列回空陣列） */
export function clampIntelForecastItems(items: readonly string[]): string[] {
    return items.slice(0, INTEL_FORECAST_MAX_ROWS);
}

export interface IntelForecastView {
    readonly title: string;
    readonly items: readonly string[];
}

interface PlacedLabel {
    readonly node: Node;
    readonly label: Label;
    fx: number;
    fy: number;
    fw: number;
    fh: number;
    size: number;
}

export class IntelForecastPopup {
    private _root: Node | null = null;
    private _host: Node | null = null;
    private _paper!: Node;
    private _paperGraphics!: Graphics;
    private _shade!: Graphics;
    private _title!: PlacedLabel;
    private _rows: PlacedLabel[] = [];
    private _closeBgNode!: Node;
    private _closeBg!: Graphics;
    private _closeLabel!: PlacedLabel;
    private _resolve: (() => void) | null = null;

    get active(): boolean { return !!this._root?.isValid && this._root.active; }

    /** 掛在 host 最上層顯示；同時只會有一張，重複呼叫會先收起前一張 */
    show(host: Node, view: IntelForecastView): Promise<void> {
        this.dismiss();
        const root = this._ensureBuilt(host);
        const t = (key: string) => services().i18n.t(key);
        this._title.label.string = view.title;
        this._closeLabel.label.string = t('ui.close');
        const items = clampIntelForecastItems(view.items);
        this._rows.forEach((row, i) => {
            const text = items[i];
            row.node.active = text !== undefined;
            row.label.string = text !== undefined ? `◆ ${text}` : '';
        });
        root.active = true;
        root.setSiblingIndex(host.children.length - 1);
        this._layout();
        Tween.stopAllByTarget(this._paper);
        this._paper.setScale(new Vec3(0.86, 0.86, 1));
        tween(this._paper).to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        return new Promise<void>((resolve) => { this._resolve = resolve; });
    }

    /** 收起（節點保留，下次重用）並完成 show() 的 Promise */
    dismiss(): void {
        if (this._paper?.isValid) Tween.stopAllByTarget(this._paper);
        if (this._root?.isValid) this._root.active = false;
        const done = this._resolve;
        this._resolve = null;
        done?.();
    }

    /** 場景離開時真正銷毀 */
    dispose(): void {
        this.dismiss();
        if (this._host?.isValid) this._host.off(Node.EventType.SIZE_CHANGED, this._layout, this);
        if (this._root?.isValid) this._root.destroy();
        this._root = null;
        this._host = null;
    }

    private _ensureBuilt(host: Node): Node {
        if (this._root?.isValid && this._host === host) return this._root;
        if (this._root) this.dispose();
        const root = new Node('IntelForecastPopup');
        root.layer = host.layer;
        root.addComponent(UITransform);
        // 吃掉點擊並收起：遮罩與紙面都一樣，避免點穿到大廳
        root.on(Node.EventType.TOUCH_END, (event?: { propagationStopped: boolean }) => { if (event) event.propagationStopped = true; this.dismiss(); });
        const widget = root.addComponent(Widget);
        widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
        widget.left = widget.right = widget.top = widget.bottom = 0;

        this._shade = this._child(root, 'Shade').addComponent(Graphics);
        this._paper = this._child(root, 'Paper');
        this._paperGraphics = this._paper.addComponent(Graphics);
        this._title = this._placed(this._paper, 'Title', 0.5, 0.88, 0.86, 0.1, 0.06, INK, Label.HorizontalAlign.CENTER);
        this._rows = intelForecastRowFy(INTEL_FORECAST_MAX_ROWS).map((fy, i) =>
            this._placed(this._paper, `Row${i + 1}`, 0.5, fy, 0.86, 0.08, 0.04, INK, Label.HorizontalAlign.LEFT));
        this._closeBgNode = this._child(this._paper, 'CloseBg');
        this._closeBg = this._closeBgNode.addComponent(Graphics);
        this._closeLabel = this._placed(this._paper, 'CloseLabel', CLOSE_RECT.fx, CLOSE_RECT.fy, CLOSE_RECT.fw, CLOSE_RECT.fh, 0.04, PAPER_FILL, Label.HorizontalAlign.CENTER);

        host.addChild(root);
        host.on(Node.EventType.SIZE_CHANGED, this._layout, this);
        this._root = root;
        this._host = host;
        return root;
    }

    private _child(parent: Node, name: string): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }

    private _placed(parent: Node, name: string, fx: number, fy: number, fw: number, fh: number, size: number, color: Color, align: number): PlacedLabel {
        const node = this._child(parent, name);
        const label = node.addComponent(Label);
        label.color = color;
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = true;
        label.horizontalAlign = align;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        const font = services().i18n.getFont('body');
        if (font) label.font = font;
        return { node, label, fx, fy, fw, fh, size };
    }

    /** 依宿主可視尺寸重排：紙面取比例大小，子節點全用紙面尺寸的比例定位 */
    private _layout(): void {
        if (!this._root?.isValid || !this._host?.isValid) return;
        const hostSize = this._host.getComponent(UITransform)?.contentSize;
        if (!hostSize || hostSize.width <= 0 || hostSize.height <= 0) return;
        const w = Math.round(hostSize.width * INTEL_FORECAST_PAPER_RATIO.width);
        const h = Math.round(hostSize.height * INTEL_FORECAST_PAPER_RATIO.height);

        this._root.getComponent(UITransform)!.setContentSize(hostSize.width, hostSize.height);
        this._shade.clear();
        this._shade.fillColor = SHADE;
        this._shade.rect(-hostSize.width / 2, -hostSize.height / 2, hostSize.width, hostSize.height);
        this._shade.fill();

        this._paper.getComponent(UITransform)!.setContentSize(w, h);
        this._paperGraphics.clear();
        this._paperGraphics.fillColor = PAPER_FILL;
        this._paperGraphics.strokeColor = PAPER_BORDER;
        this._paperGraphics.lineWidth = Math.max(3, Math.round(h * 0.006));
        this._paperGraphics.roundRect(-w / 2, -h / 2, w, h, Math.round(h * 0.02));
        this._paperGraphics.fill();
        this._paperGraphics.stroke();

        for (const item of [this._title, this._closeLabel, ...this._rows]) {
            item.node.setPosition((item.fx - 0.5) * w, (item.fy - 0.5) * h, 0);
            item.node.getComponent(UITransform)!.setContentSize(Math.round(item.fw * w), Math.round(item.fh * h));
            item.label.fontSize = Math.max(14, Math.round(item.size * h));
            item.label.lineHeight = Math.round(item.label.fontSize * 1.3);
        }

        // 關閉鈕底色（圓角）
        const cw = Math.round(CLOSE_RECT.fw * w);
        const ch = Math.round(CLOSE_RECT.fh * h);
        this._closeBgNode.setPosition((CLOSE_RECT.fx - 0.5) * w, (CLOSE_RECT.fy - 0.5) * h, 0);
        this._closeBg.clear();
        this._closeBg.fillColor = INK_SOFT;
        this._closeBg.roundRect(-cw / 2, -ch / 2, cw, ch, Math.round(ch * 0.3));
        this._closeBg.fill();

        // 標題下的細紅線，沿用小報的強調色
        this._paperGraphics.strokeColor = ACCENT;
        this._paperGraphics.lineWidth = Math.max(2, Math.round(h * 0.004));
        const ruleY = (0.8 - 0.5) * h;
        this._paperGraphics.moveTo(-w * 0.43, ruleY);
        this._paperGraphics.lineTo(w * 0.43, ruleY);
        this._paperGraphics.stroke();
    }
}
