// @spec-source → 武將詳情送禮鈕（PROG-2-11334 畫面接線）；選禮面板由程式動態建立，不依賴編輯器節點
/**
 * GiftPickPanel — 武將詳情「送禮」的選禮面板（cc 端，執行期建立）。
 *
 * 列出可送的作品，點一件就回呼 onPick(uid)；最底下是關閉鈕。版面用簡單直排，位置交實機微調。
 * 面板節點掛在 hostNode 下，名稱固定，重複 show 會先拆掉舊的。
 *
 * Unity 對照：像 Presenter 在執行期 Instantiate 一個清單 Prefab，列資料、點擊回呼給外面。
 */
import { Button, Color, Graphics, Label, Node, UITransform } from 'cc';

export const GIFT_PICK_PANEL_NAME = 'giftPickPanel';
const PANEL_WIDTH = 520;
const ROW_HEIGHT = 56;
const ROW_GAP = 8;
const TITLE_HEIGHT = 64;
const FONT_SIZE = 28;
const FILL = new Color(24, 30, 44, 235);
const BORDER = new Color(200, 170, 110, 255);
const ROW_FILL = new Color(44, 54, 74, 255);
const TEXT = new Color(245, 238, 220, 255);

export interface GiftPickRow { uid: string; label: string }

export interface GiftPickTexts {
    title: string;
    empty: string;
    close: string;
}

export class GiftPickPanel {
    private _panel: Node | null = null;

    constructor(
        private readonly _host: Node,
        private readonly _onPick: (uid: string) => void,
        private readonly _onClose: () => void,
    ) {}

    public get isOpen(): boolean { return !!this._panel?.isValid && this._panel.active; }

    /** 開啟面板（重複呼叫會重建）。 */
    public show(rows: readonly GiftPickRow[], texts: GiftPickTexts): void {
        this.hide();
        const count = Math.max(rows.length, 1);
        const height = TITLE_HEIGHT + count * (ROW_HEIGHT + ROW_GAP) + ROW_HEIGHT + ROW_GAP * 2;
        const panel = this._makeBox(GIFT_PICK_PANEL_NAME, 0, 0, PANEL_WIDTH, height, FILL, this._host);
        this._makeText(panel, 'giftPickTitle', texts.title, 0, height / 2 - TITLE_HEIGHT / 2, PANEL_WIDTH, TITLE_HEIGHT);
        if (rows.length === 0) {
            this._makeText(panel, 'giftPickEmpty', texts.empty, 0, 0, PANEL_WIDTH - 40, ROW_HEIGHT);
        }
        rows.forEach((row, i) => {
            const y = height / 2 - TITLE_HEIGHT - ROW_HEIGHT / 2 - i * (ROW_HEIGHT + ROW_GAP) - ROW_GAP;
            const node = this._makeBox(`giftRow${i}`, 0, y, PANEL_WIDTH - 40, ROW_HEIGHT, ROW_FILL, panel);
            this._makeLabelOn(node, row.label);
            node.addComponent(Button).node.on(Button.EventType.CLICK, () => this._onPick(row.uid), this);
        });
        const closeY = -height / 2 + ROW_HEIGHT / 2 + ROW_GAP;
        const close = this._makeBox('btnGiftPickClose', 0, closeY, PANEL_WIDTH - 40, ROW_HEIGHT, ROW_FILL, panel);
        this._makeLabelOn(close, texts.close);
        close.addComponent(Button).node.on(Button.EventType.CLICK, () => this._onClose(), this);
        this._panel = panel;
    }

    /** 關閉並拆掉面板節點。 */
    public hide(): void {
        if (this._panel?.isValid) this._panel.destroy();
        this._panel = null;
    }

    private _makeBox(name: string, x: number, y: number, w: number, h: number, fill: Color, parent: Node): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.setPosition(x, y, 0);
        node.addComponent(UITransform).setContentSize(w, h);
        const g = node.addComponent(Graphics);
        g.fillColor = fill;
        g.strokeColor = BORDER;
        g.lineWidth = 2;
        g.roundRect(-w / 2, -h / 2, w, h, 12);
        g.fill();
        g.stroke();
        return node;
    }

    private _makeText(parent: Node, name: string, text: string, x: number, y: number, w: number, h: number): void {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.setPosition(x, y, 0);
        node.addComponent(UITransform).setContentSize(w, h);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = FONT_SIZE;
        label.lineHeight = h;
        label.color = TEXT;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
    }

    private _makeLabelOn(box: Node, text: string): void {
        const labelNode = new Node('Label');
        labelNode.layer = box.layer;
        labelNode.parent = box;
        labelNode.addComponent(UITransform).setContentSize(PANEL_WIDTH - 40, ROW_HEIGHT);
        const label = labelNode.addComponent(Label);
        label.string = text;
        label.fontSize = FONT_SIZE;
        label.lineHeight = ROW_HEIGHT;
        label.color = TEXT;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
    }
}
