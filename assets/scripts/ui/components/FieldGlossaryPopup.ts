/**
 * FieldGlossaryPopup — 名冊欄位白話說明小彈窗（View 層）。
 *
 * - 文字由 FieldGlossary 純邏輯備好（i18n 鍵＋zh-TW 退回），本檔只負責排版與顯示。
 * - 全程式建構、只建一次：節點掛在宿主下，之後每次顯示只換文字，收起時隱藏不銷毀（節點重用，不新增貼圖）。
 * - 版面一律用宿主可視尺寸的比例（錨點 Widget 撐滿宿主，底板與文字用比例定位），不寫死座標。
 * - 點任意處收起；「知道了」鍵同樣收起。
 */
import { Color, Graphics, Label, Node, UITransform, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { fieldGlossaryText, type FieldGlossaryId } from '../core/FieldGlossary';

type StopEvent = { propagationStopped?: boolean };

/** 底板佔宿主的比例 */
const PAPER_RATIO = { width: 0.74, height: 0.3 } as const;
const SHADE = new Color(0, 0, 0, 160);
const PAPER_FILL = new Color(30, 26, 20, 255);
const PAPER_BORDER = new Color(200, 160, 80, 255);
const TEXT_TITLE = new Color(240, 214, 140, 255);
const TEXT_BODY = new Color(236, 228, 210, 255);
const TEXT_CLOSE = new Color(255, 236, 170, 255);

interface Placed { node: Node; label: Label; }

export class FieldGlossaryPopup {
    private _root: Node | null = null;
    private _host: Node | null = null;
    private _shade!: Graphics;
    private _paper!: Node;
    private _paperGraphics!: Graphics;
    private _title!: Placed;
    private _body!: Placed;
    private _close!: Placed;

    get active(): boolean { return !!this._root?.isValid && this._root.active; }

    /** 掛在 host 最上層顯示；同時只會有一張，重複呼叫直接換內容 */
    show(host: Node, id: FieldGlossaryId): void {
        const root = this._ensureBuilt(host);
        const i18n = services().i18n;
        const text = fieldGlossaryText(id, key => i18n.t(key));
        this._title.label.string = text.title;
        this._body.label.string = text.body;
        this._close.label.string = text.closeLabel;
        root.active = true;
        root.setSiblingIndex(host.children.length - 1);
        this._layout();
    }

    /** 收起（不銷毀，下次重用） */
    dismiss(): void {
        if (this._root?.isValid) this._root.active = false;
    }

    /** 場景離開時真正銷毀 */
    dispose(): void {
        if (this._host?.isValid) this._host.off(Node.EventType.SIZE_CHANGED, this._layout, this);
        if (this._root?.isValid) this._root.destroy();
        this._root = null;
        this._host = null;
    }

    private _ensureBuilt(host: Node): Node {
        if (this._root?.isValid && this._host === host) return this._root;
        if (this._root) this.dispose();
        const root = new Node('FieldGlossaryPopup');
        root.layer = host.layer;
        root.addComponent(UITransform);
        // 點任意處收起；吃掉點擊，避免點穿到名冊的排序鈕
        root.on(Node.EventType.TOUCH_END, (event?: StopEvent) => {
            if (event) event.propagationStopped = true;
            this.dismiss();
        });
        const widget = root.addComponent(Widget);
        widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
        widget.left = widget.right = widget.top = widget.bottom = 0;

        this._shade = this._child(root, 'Shade').addComponent(Graphics);
        this._paper = this._child(root, 'Paper');
        this._paperGraphics = this._paper.addComponent(Graphics);

        const font = services().i18n.getFont('body');
        this._title = this._placed(this._paper, 'Title', TEXT_TITLE, font);
        this._body = this._placed(this._paper, 'Body', TEXT_BODY, font);
        this._close = this._placed(this._paper, 'CloseButton', TEXT_CLOSE, font);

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

    private _placed(parent: Node, name: string, color: Color, font: unknown): Placed {
        const node = this._child(parent, name);
        const label = node.addComponent(Label);
        label.color = color;
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = true;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        if (font) label.font = font as Label['font'];
        return { node, label };
    }

    /** 依宿主可視尺寸重排：底板取比例大小，文字用底板尺寸的比例定位 */
    private _layout(): void {
        if (!this._root?.isValid || !this._host?.isValid) return;
        const hostSize = this._host.getComponent(UITransform)?.contentSize;
        if (!hostSize || hostSize.width <= 0 || hostSize.height <= 0) return;
        const w = Math.round(hostSize.width * PAPER_RATIO.width);
        const h = Math.round(hostSize.height * PAPER_RATIO.height);

        this._root.getComponent(UITransform)!.setContentSize(hostSize.width, hostSize.height);
        this._shade.clear();
        this._shade.fillColor = SHADE;
        this._shade.rect(-hostSize.width / 2, -hostSize.height / 2, hostSize.width, hostSize.height);
        this._shade.fill();

        this._paper.getComponent(UITransform)!.setContentSize(w, h);
        this._paperGraphics.clear();
        this._paperGraphics.fillColor = PAPER_FILL;
        this._paperGraphics.strokeColor = PAPER_BORDER;
        this._paperGraphics.lineWidth = Math.max(2, Math.round(h * 0.02));
        this._paperGraphics.roundRect(-w / 2, -h / 2, w, h, Math.round(h * 0.08));
        this._paperGraphics.fill();
        this._paperGraphics.stroke();

        this._placeText(this._title, w, h, 0.8, 0.34, 0.2);
        this._placeText(this._body, w, h, 0.46, 0.36, 0.13);
        this._placeText(this._close, w, h, 0.18, 0.22, 0.13);
    }

    private _placeText(p: Placed, w: number, h: number, fy: number, fh: number, sizeRatio: number): void {
        const size = Math.max(12, Math.round(h * sizeRatio));
        p.node.getComponent(UITransform)!.setContentSize(w * 0.9, h * fh);
        p.node.setPosition(0, (fy - 0.5) * h, 0);
        p.label.fontSize = size;
        p.label.lineHeight = Math.round(size * 1.3);
    }
}
