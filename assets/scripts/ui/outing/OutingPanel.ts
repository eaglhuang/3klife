// @spec-source → 出巡卡局（混合版定案 1220）；文字版面板，簡單直排，位置交實機微調
/**
 * OutingPanel — 出巡卡局的畫面面板（cc 端，執行期建立）。
 *
 * 只負責畫「標題＋內文＋一排按鈕」；每一步（任務板／選人／事件卡／結果）由 OutingFlow 決定畫什麼。
 * 面板節點名稱固定，重複 show 會先拆掉舊的。
 *
 * Unity 對照：像一個通用的 Modal Dialog Prefab，執行期用程式組出來，外面餵內容與回呼。
 */
import { Button, Color, Graphics, Label, Node, UITransform } from 'cc';

export const OUTING_PANEL_NAME = 'outingPanel';
const PANEL_WIDTH = 640;
const BODY_HEIGHT = 300;
const ROW_HEIGHT = 64;
const ROW_GAP = 10;
/** 關閉鈕點擊區高度：166 設計單位（直屏 1080 寬約 60px） */
const CLOSE_BUTTON_SIZE = 166;
const CLOSE_LABEL = '關閉';
const TITLE_HEIGHT = 72;
const FILL = new Color(24, 30, 44, 240);
const BORDER = new Color(200, 170, 110, 255);
const ROW_FILL = new Color(44, 54, 74, 255);
const ROW_BOOST = new Color(86, 70, 30, 255);
const TEXT = new Color(245, 238, 220, 255);

export interface OutingPanelButton { label: string; highlight?: boolean; onClick: () => void }

export class OutingPanel {
    private _panel: Node | null = null;

    constructor(private readonly _host: Node) {}

    public get isOpen(): boolean { return !!this._panel?.isValid && this._panel.active; }

    public show(title: string, body: string, buttons: readonly OutingPanelButton[]): void {
        this.hide();
        const rowH = (b: OutingPanelButton): number => (b.label === CLOSE_LABEL ? CLOSE_BUTTON_SIZE : ROW_HEIGHT);
        const rowsTotal = buttons.reduce((sum, b) => sum + rowH(b) + ROW_GAP, 0);
        const height = TITLE_HEIGHT + BODY_HEIGHT + rowsTotal + ROW_GAP * 2;
        const panel = this._box(OUTING_PANEL_NAME, 0, 0, PANEL_WIDTH, height, FILL, this._host);
        this._text(panel, 'outingTitle', title, 0, height / 2 - TITLE_HEIGHT / 2, PANEL_WIDTH - 40, TITLE_HEIGHT, 34);
        this._text(panel, 'outingBody', body, 0, height / 2 - TITLE_HEIGHT - BODY_HEIGHT / 2, PANEL_WIDTH - 60, BODY_HEIGHT, 26, Label.HorizontalAlign.LEFT);
        let cursor = height / 2 - TITLE_HEIGHT - BODY_HEIGHT - ROW_GAP;
        buttons.forEach((b, i) => {
            const h = rowH(b);
            const y = cursor - h / 2;
            cursor -= h + ROW_GAP;
            const node = this._box(`outingBtn${i}`, 0, y, PANEL_WIDTH - 60, h, b.highlight ? ROW_BOOST : ROW_FILL, panel);
            this._text(node, 'label', b.label, 0, 0, PANEL_WIDTH - 80, h, 26);
            node.addComponent(Button).node.on(Button.EventType.CLICK, () => b.onClick(), this);
        });
        this._panel = panel;
    }

    public hide(): void {
        if (this._panel?.isValid) this._panel.destroy();
        this._panel = null;
    }

    private _box(name: string, x: number, y: number, w: number, h: number, fill: Color, parent: Node): Node {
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

    private _text(parent: Node, name: string, text: string, x: number, y: number, w: number, h: number, size: number,
        align: number = Label.HorizontalAlign.CENTER): void {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.setPosition(x, y, 0);
        node.addComponent(UITransform).setContentSize(w, h);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = size;
        label.lineHeight = size + 8;
        label.color = TEXT;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = align;
        label.verticalAlign = Label.VerticalAlign.CENTER;
    }
}
