// @spec-source → 出巡卡局（混合版定案 1220）；直屏手機版面，生活模擬風暖紙色
/**
 * OutingPanel — 出巡卡局的畫面面板（cc 端，執行期建立）。
 *
 * 只負責畫「標題＋上圖＋內文＋出戰頭像＋選項列」；每一步由 OutingFlow 決定畫什麼。
 * 版面：寬度跟著畫面（直屏幾乎滿寬）；上圖在最上方；選項列每列至少 56 高，
 * 左邊可放頭像或縮圖、右邊可放屬性圖示；返回／關閉固定右上角。
 * 字級：標題 26、內文 18、選項 18、副字 16，最小 16。
 * 配色集中在下方常數（取自生活打工面板的紙色與墨色）；不用橘色做進度或跳字。
 * 面板節點名稱固定，重複 show 會先拆掉舊的。
 */
import { Button, Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform, resources } from 'cc';
import { AvatarFrame } from '../components/AvatarFrame';
import { applyAvatarKeepRatio } from '../components/AvatarContain';

export const OUTING_PANEL_NAME = 'outingPanel';

const MAX_WIDTH = 640;
const SIDE_MARGIN = 14;
const TITLE_HEIGHT = 64;
const CORNER_SIZE = 56;
/** 關閉鈕點擊區：166 設計單位（直屏 1080 寬約 60px，不低於 44px） */
const CORNER_HIT_SIZE = 166;
const IMAGE_HEIGHT = 180;
const BODY_LINE = 26;
const BODY_PAD = 18;
const ROW_MIN = 56;
const ROW_SUB = 76;
const ROW_GAP = 10;
const ROW_PAD = 12;
const THUMB = 52;
const ICON = 30;
const TEAM_SIZE = 72;
const TEAM_HEIGHT = 112;

const TITLE_SIZE = 26;
const BODY_SIZE = 18;
const LABEL_SIZE = 18;
const SUB_SIZE = 16;

// 色票（生活模擬風：暖紙底、墨色字、綠色主行動；沒有橘色）
const PANEL_FILL = new Color(255, 248, 231, 250);
const PANEL_BORDER = new Color(176, 146, 98, 255);
const ROW_FILL = new Color(243, 234, 211, 255);
const ROW_BORDER = new Color(200, 178, 135, 255);
const PRIMARY_FILL = new Color(63, 143, 107, 255);
const PRIMARY_BORDER = new Color(38, 102, 74, 255);
const CORNER_FILL = new Color(255, 255, 255, 255);
const INK = new Color(58, 46, 31, 255);
const INK_MUTED = new Color(110, 92, 66, 255);
const INK_ON_PRIMARY = new Color(255, 255, 255, 255);
const IMAGE_BACK = new Color(40, 34, 26, 255);

export interface OutingPanelButton {
    label: string;
    /** 第二行小字（例如屬性數值、成功率）；有就列高 76 */
    sub?: string;
    highlight?: boolean;
    /** 返回／關閉：固定放右上角小圓鈕 */
    corner?: boolean;
    /** 左側頭像（武將 id）；沒給就不畫 */
    generalId?: string | null;
    /** 左側縮圖（resources 路徑，不含 /spriteFrame）；沒給就不畫 */
    thumb?: string;
    /** 右側屬性圖示（resources 路徑，不含 /spriteFrame）；沒給就不畫 */
    icon?: string;
    onClick: () => void;
}

export interface OutingPanelView {
    /** 上圖（resources 路徑，不含 /spriteFrame）；沒給就不畫 */
    image?: string;
    /** 出戰武將（只畫有人的格，不畫空框） */
    team?: ReadonlyArray<{ id: string; name: string }>;
}

/** 內文高度（粗估：每行字數＝寬度／字級，含換行） */
export function estimateBodyHeight(body: string, panelWidth: number): number {
    const perLine = Math.max(8, Math.floor((panelWidth - BODY_PAD * 2) / BODY_SIZE));
    const lines = body.split('\n').reduce((n, seg) => n + Math.max(1, Math.ceil(seg.length / perLine)), 0);
    return lines * BODY_LINE + BODY_PAD;
}

export class OutingPanel {
    private _panel: Node | null = null;

    constructor(private readonly _host: Node) {}

    public get isOpen(): boolean { return !!this._panel?.isValid && this._panel.active; }

    public show(title: string, body: string, buttons: readonly OutingPanelButton[], view: OutingPanelView = {}): void {
        this.hide();
        const hostW = this._host.getComponent(UITransform)?.width ?? MAX_WIDTH;
        const W = Math.min(MAX_WIDTH, Math.max(280, hostW - SIDE_MARGIN * 2));
        const corners = buttons.filter((b) => b.corner);
        const rows = buttons.filter((b) => !b.corner);
        const bodyH = estimateBodyHeight(body, W);
        const imageH = view.image ? IMAGE_HEIGHT : 0;
        const teamH = view.team && view.team.length > 0 ? TEAM_HEIGHT : 0;
        const rowsH = rows.reduce((sum, b) => sum + (b.sub ? ROW_SUB : ROW_MIN) + ROW_GAP, 0);
        const height = TITLE_HEIGHT + imageH + bodyH + teamH + rowsH + ROW_GAP;

        const panel = this._box(OUTING_PANEL_NAME, 0, 0, W, height, PANEL_FILL, PANEL_BORDER, this._host, 18);
        let top = height / 2;

        // 標題列（右上留給關閉鈕）
        this._text(panel, 'outingTitle', title, -CORNER_SIZE / 2 - 4, top - TITLE_HEIGHT / 2,
            W - CORNER_SIZE * 2 - 16, TITLE_HEIGHT, TITLE_SIZE, Label.HorizontalAlign.CENTER, INK);
        top -= TITLE_HEIGHT;

        if (view.image) {
            this._image(panel, view.image, 0, top - IMAGE_HEIGHT / 2, W, IMAGE_HEIGHT, 'outingImage');
            top -= IMAGE_HEIGHT;
        }

        this._text(panel, 'outingBody', body, 0, top - bodyH / 2, W - BODY_PAD * 2, bodyH - BODY_PAD, BODY_SIZE,
            Label.HorizontalAlign.LEFT, INK, BODY_LINE);
        top -= bodyH;

        if (view.team && view.team.length > 0) {
            this._team(panel, view.team, top - TEAM_HEIGHT / 2);
            top -= TEAM_HEIGHT;
        }

        rows.forEach((b, i) => {
            const h = b.sub ? ROW_SUB : ROW_MIN;
            const y = top - ROW_GAP - h / 2;
            this._row(panel, `outingBtn${i}`, b, y, W - ROW_GAP * 2, h);
            top -= h + ROW_GAP;
        });

        corners.slice(0, 1).forEach((b) => {
            const x = W / 2 - CORNER_SIZE / 2 - 10;
            const y = height / 2 - CORNER_SIZE / 2 - 10;
            this._button(panel, 'outingCorner', x, y, CORNER_SIZE, CORNER_SIZE, b.onClick, b.label);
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

    public hide(): void {
        if (this._panel?.isValid) this._panel.destroy();
        this._panel = null;
    }

    /** 一列選項：左頭像／縮圖、中間文字（主字＋副字）、右屬性圖示；整列可點 */
    private _row(parent: Node, name: string, b: OutingPanelButton, y: number, w: number, h: number): void {
        const fill = b.highlight ? PRIMARY_FILL : ROW_FILL;
        const border = b.highlight ? PRIMARY_BORDER : ROW_BORDER;
        const node = this._box(name, 0, y, w, h, fill, border, parent, 14);
        const textColor = b.highlight ? INK_ON_PRIMARY : INK;
        const subColor = b.highlight ? INK_ON_PRIMARY : INK_MUTED;
        let left = -w / 2 + ROW_PAD;
        if (b.generalId || b.thumb) {
            const cx = left + THUMB / 2;
            if (b.generalId) {
                const frame = new AvatarFrame(node, THUMB, 'rowAvatar');
                frame.node.setPosition(cx, 0, 0);
                frame.render({ generalId: b.generalId, rarityTier: null, level: null, name: null, nameOverlay: false });
            } else if (b.thumb) {
                this._image(node, b.thumb, cx, 0, THUMB, THUMB, 'rowThumb');
            }
            left = cx + THUMB / 2 + 10;
        }
        const right = b.icon ? w / 2 - ROW_PAD - ICON - 8 : w / 2 - ROW_PAD;
        const textW = Math.max(60, right - left);
        const cx = (left + right) / 2;
        if (b.sub) {
            this._text(node, 'label', b.label, cx, h / 4, textW, h / 2 - 2, LABEL_SIZE, Label.HorizontalAlign.LEFT, textColor);
            this._text(node, 'sub', b.sub, cx, -h / 4, textW, h / 2 - 2, SUB_SIZE, Label.HorizontalAlign.LEFT, subColor);
        } else {
            this._text(node, 'label', b.label, cx, 0, textW, h - 6, LABEL_SIZE, Label.HorizontalAlign.LEFT, textColor);
        }
        if (b.icon) this._image(node, b.icon, w / 2 - ROW_PAD - ICON / 2, 0, ICON, ICON, 'rowIcon');
        node.addComponent(Button).node.on(Button.EventType.CLICK, () => b.onClick(), this);
    }

    /** 出戰武將：只畫有人的格，置中排列，下方寫名字 */
    private _team(parent: Node, team: ReadonlyArray<{ id: string; name: string }>, y: number): void {
        const slot = TEAM_SIZE + 110;
        const total = team.length * slot;
        team.forEach((m, i) => {
            const x = -total / 2 + slot / 2 + i * slot;
            const frame = new AvatarFrame(parent, TEAM_SIZE, 'teamSlot');
            frame.node.setPosition(x, y + 20, 0);
            frame.render({ generalId: m.id, rarityTier: null, level: null, name: null, nameOverlay: false });
            this._text(parent, 'teamName', m.name, x, y - 40, slot, 24, SUB_SIZE, Label.HorizontalAlign.CENTER, INK_MUTED);
        });
    }

    private _image(parent: Node, path: string, x: number, y: number, w: number, h: number, name: string): void {
        const node = this._box(name, x, y, w, h, IMAGE_BACK, null, parent, 0);
        const sprite = node.addComponent(Sprite);
        resources.load(`${path}/spriteFrame`, SpriteFrame, (err, frame) => {
            if (err || !frame || !node.isValid) return;
            applyAvatarKeepRatio(sprite, frame, { w, h });
        });
    }

    private _button(parent: Node, name: string, x: number, y: number, w: number, h: number,
        onClick: () => void, label: string): void {
        const node = this._box(name, x, y, w, h, CORNER_FILL, PANEL_BORDER, parent, Math.min(w, h) / 2);
        this._text(node, 'label', label, 0, 0, w - 8, h - 8, LABEL_SIZE, Label.HorizontalAlign.CENTER, INK);
        node.addComponent(Button).node.on(Button.EventType.CLICK, () => onClick(), this);
    }

    private _box(name: string, x: number, y: number, w: number, h: number, fill: Color, border: Color | null,
        parent: Node, radius: number): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.setPosition(x, y, 0);
        node.addComponent(UITransform).setContentSize(w, h);
        const g = node.addComponent(Graphics);
        g.fillColor = fill;
        if (border) { g.strokeColor = border; g.lineWidth = 2; }
        g.roundRect(-w / 2, -h / 2, w, h, Math.min(radius, Math.min(w, h) / 2));
        g.fill();
        if (border) g.stroke();
        return node;
    }

    private _text(parent: Node, name: string, text: string, x: number, y: number, w: number, h: number, size: number,
        align: number = Label.HorizontalAlign.CENTER, color: Color = INK, lineHeight = size + 8): void {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.setPosition(x, y, 0);
        node.addComponent(UITransform).setContentSize(w, h);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = size;
        label.lineHeight = lineHeight;
        label.color = color;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = align;
        label.verticalAlign = Label.VerticalAlign.CENTER;
    }
}
