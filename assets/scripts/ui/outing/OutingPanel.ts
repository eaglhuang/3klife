// @spec-source → 出巡卡局（混合版定案 1220）；文字版面板，暖亮生活模擬風（12/24 美術方向 v2）
/**
 * OutingPanel — 出巡卡局的畫面面板（cc 端，執行期建立）。
 *
 * 只負責畫「標題＋內文＋按鈕」；每一步（任務板／選人／事件卡／結果）由 OutingFlow 決定畫什麼。
 * 版面：大按鈕直排；主要行動（highlight）靠右下；返回／關閉（corner）固定在右上角小圓鈕。
 * 配色：暖白底、綠色主色，不用棕金、不用橘色。
 * 面板節點名稱固定，重複 show 會先拆掉舊的。
 *
 * Unity 對照：像一個通用的 Modal Dialog Prefab，執行期用程式組出來，外面餵內容與回呼。
 */
import { Button, Color, Graphics, Label, Node, UITransform } from 'cc';

export const OUTING_PANEL_NAME = 'outingPanel';
const PANEL_WIDTH = 640;
const BODY_HEIGHT = 300;
const ROW_HEIGHT = 88;
const ROW_GAP = 14;
const PRIMARY_WIDTH = 360;
const CORNER_SIZE = 76;
/** 關閉鈕點擊區：166 設計單位（直屏 1080 寬約 60px，不低於 44px） */
const CORNER_HIT_SIZE = 166;
const TITLE_HEIGHT = 72;
const FILL = new Color(255, 249, 236, 246);
const BORDER = new Color(120, 200, 165, 255);
const ROW_FILL = new Color(236, 250, 243, 255);
const PRIMARY_FILL = new Color(46, 168, 124, 255);
const CORNER_FILL = new Color(255, 255, 255, 255);
const TEXT = new Color(52, 58, 62, 255);
const TEXT_ON_PRIMARY = new Color(255, 255, 255, 255);
/** 隊伍區：預留三個頭像位（第一版單人，空位畫空框） */
export const TEAM_SLOTS = 3;
const TEAM_HEIGHT = 120;
const SLOT_SIZE = 96;
const SLOT_GAP = 24;

export interface OutingPanelButton {
    label: string;
    highlight?: boolean;
    /** 返回／關閉：固定放右上角小圓鈕 */
    corner?: boolean;
    onClick: () => void;
}

export class OutingPanel {
    private _panel: Node | null = null;

    constructor(private readonly _host: Node) {}

    public get isOpen(): boolean { return !!this._panel?.isValid && this._panel.active; }

    public show(title: string, body: string, buttons: readonly OutingPanelButton[]): void {
        this.hide();
        const corners = buttons.filter((b) => b.corner);
        const rows = buttons.filter((b) => !b.corner);
        const height = TITLE_HEIGHT + BODY_HEIGHT + TEAM_HEIGHT + rows.length * (ROW_HEIGHT + ROW_GAP) + ROW_GAP * 2;
        const panel = this._box(OUTING_PANEL_NAME, 0, 0, PANEL_WIDTH, height, FILL, this._host);
        this._text(panel, 'outingTitle', title, -CORNER_SIZE / 2 - 8, height / 2 - TITLE_HEIGHT / 2, PANEL_WIDTH - CORNER_SIZE * 2 - 24, TITLE_HEIGHT, 34);
        this._text(panel, 'outingBody', body, 0, height / 2 - TITLE_HEIGHT - BODY_HEIGHT / 2, PANEL_WIDTH - 60, BODY_HEIGHT, 28, Label.HorizontalAlign.LEFT);
        this._team(panel, height / 2 - TITLE_HEIGHT - BODY_HEIGHT - TEAM_HEIGHT / 2);
        rows.forEach((b, i) => {
            const y = height / 2 - TITLE_HEIGHT - BODY_HEIGHT - TEAM_HEIGHT - ROW_HEIGHT / 2 - i * (ROW_HEIGHT + ROW_GAP) - ROW_GAP;
            // 主要行動靠右下；一般列滿寬
            const w = b.highlight ? PRIMARY_WIDTH : PANEL_WIDTH - 60;
            const x = b.highlight ? PANEL_WIDTH / 2 - 30 - PRIMARY_WIDTH / 2 : 0;
            this._button(panel, `outingBtn${i}`, b.label, x, y, w, ROW_HEIGHT, b.highlight === true, b.onClick);
        });
        corners.slice(0, 1).forEach((b) => {
            const x = PANEL_WIDTH / 2 - CORNER_SIZE / 2 - 12;
            const y = height / 2 - CORNER_SIZE / 2 - 12;
            this._button(panel, 'outingCorner', b.label, x, y, CORNER_SIZE, CORNER_SIZE, false, b.onClick, 22);
            // 點擊區加大到 166 設計單位（直屏約 60px），圖示大小不變；透明、只收點擊
            const corner = panel.getChildByName('outingCorner');
            if (corner) {
                const hit = new Node('outingCornerHit');
                hit.layer = corner.layer;
                hit.parent = corner;
                hit.addComponent(UITransform).setContentSize(CORNER_HIT_SIZE, CORNER_HIT_SIZE);
                hit.addComponent(Button).node.on(Button.EventType.CLICK, () => b.onClick(), this);
            }
        });
        this._panel = panel;
    }

    /** 隊伍區的空頭像框；之後接上武將頭像時改這裡 */
    private _team(parent: Node, y: number): void {
        const total = TEAM_SLOTS * SLOT_SIZE + (TEAM_SLOTS - 1) * SLOT_GAP;
        for (let i = 0; i < TEAM_SLOTS; i++) {
            const x = -total / 2 + SLOT_SIZE / 2 + i * (SLOT_SIZE + SLOT_GAP);
            this._box(`outingTeamSlot${i}`, x, y, SLOT_SIZE, SLOT_SIZE, ROW_FILL, parent);
        }
    }

    public hide(): void {
        if (this._panel?.isValid) this._panel.destroy();
        this._panel = null;
    }

    private _button(parent: Node, name: string, label: string, x: number, y: number, w: number, h: number,
        primary: boolean, onClick: () => void, size = 30): void {
        const node = this._box(name, x, y, w, h, primary ? PRIMARY_FILL : ROW_FILL, parent);
        this._text(node, 'label', label, 0, 0, w - 20, h, size, Label.HorizontalAlign.CENTER, primary ? TEXT_ON_PRIMARY : TEXT);
        node.addComponent(Button).node.on(Button.EventType.CLICK, () => onClick(), this);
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
        const r = Math.min(w, h) / 2 < 12 ? Math.min(w, h) / 2 : 14;
        g.roundRect(-w / 2, -h / 2, w, h, r);
        g.fill();
        g.stroke();
        return node;
    }

    private _text(parent: Node, name: string, text: string, x: number, y: number, w: number, h: number, size: number,
        align: number = Label.HorizontalAlign.CENTER, color: Color = TEXT): void {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.setPosition(x, y, 0);
        node.addComponent(UITransform).setContentSize(w, h);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = size;
        label.lineHeight = size + 8;
        label.color = color;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = align;
        label.verticalAlign = Label.VerticalAlign.CENTER;
    }
}
