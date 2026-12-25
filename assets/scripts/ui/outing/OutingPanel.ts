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
import { BlockInputEvents, Button, Color, Graphics, Label, Node, Rect, Size, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { AvatarFrame } from '../components/AvatarFrame';
import { applyAvatarKeepRatio } from '../components/AvatarContain';
import { MISSION_ICON_SHEET_PATH, missionIconRect, type MissionIcon } from '../mission/MissionIconModel';
import { services } from '../../core/managers/ServiceLoader';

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
const REWARD_SIZE = 26;
const TEAM_SIZE = 72;
const TEAM_HEIGHT = 112;
/** 路線圖（總結頁）：節點列＋每站文字 */
const ROUTE_HEIGHT = 130;
const ROUTE_DOT = 12;

const TITLE_SIZE = 26;
const BODY_SIZE = 18;
const LABEL_SIZE = 18;
const SUB_SIZE = 16;

/** 出巡面板的色票（由 UIPalette 的生活模擬 D 風格取得；沒有色票時用白底墨字的中性色） */
export interface OutingPanelColors {
    panelFill: Color; panelBorder: Color; rowFill: Color; rowBorder: Color;
    primaryFill: Color; primaryBorder: Color; ink: Color; inkMuted: Color; inkOnPrimary: Color;
    cornerFill: Color; imageBack: Color;
}

const WHITE = new Color(255, 255, 255, 255);
const INK_DEFAULT = new Color(29, 68, 87, 255);
const NEUTRAL_COLORS: OutingPanelColors = {
    panelFill: WHITE, panelBorder: new Color(217, 170, 106, 255), rowFill: WHITE, rowBorder: new Color(63, 182, 230, 255),
    primaryFill: new Color(47, 184, 154, 255), primaryBorder: INK_DEFAULT, ink: INK_DEFAULT, inkMuted: INK_DEFAULT,
    inkOnPrimary: WHITE, cornerFill: WHITE, imageBack: INK_DEFAULT,
};

/** 由生活模擬風格（UIPalette 的 D 套）轉成面板色；欄位缺或不是 #RRGGBB 就退回中性色 */
export function outingColorsOf(style: { 主色?: string[]; 輔色?: string[]; 底色墨?: string } | null | undefined): OutingPanelColors {
    if (!style) return NEUTRAL_COLORS;
    const hex = (raw: string | undefined, fallback: Color): Color => {
        const m = /#([0-9a-fA-F]{6})/.exec(raw ?? '');
        if (!m) return fallback;
        const n = parseInt(m[1], 16);
        return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, 255);
    };
    const main = style.主色 ?? [];
    const sub = style.輔色 ?? [];
    const ink = hex(style.底色墨, INK_DEFAULT);
    const sky = hex(main[0], NEUTRAL_COLORS.rowBorder);
    const mint = hex(main[1], NEUTRAL_COLORS.primaryFill);
    const wood = hex(sub[2], NEUTRAL_COLORS.panelBorder);
    return {
        panelFill: WHITE, panelBorder: wood, rowFill: WHITE, rowBorder: sky,
        primaryFill: mint, primaryBorder: ink, ink, inkMuted: ink, inkOnPrimary: WHITE,
        cornerFill: WHITE, imageBack: ink,
    };
}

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
    /** 獎勵圖示（統一領獎畫面同款圖集格）；沒給就不畫 */
    rewards?: readonly MissionIcon[];
    onClick: () => void;
}

export interface OutingPanelView {
    /** 上圖（resources 路徑，不含 /spriteFrame）；沒給就不畫 */
    image?: string;
    /** 出戰武將（只畫有人的格，不畫空框） */
    team?: ReadonlyArray<{ id: string; name: string }>;
    /** 路線圖（總結頁）：依序連線的節點；success 決定節點顏色 */
    route?: ReadonlyArray<{ text: string; success: boolean }>;
    /** 開獎面板：蓋一層吃點擊的遮罩，點擊不穿到後面的按鈕（隨面板拆掉） */
    blockInput?: boolean;
}

/** 內文高度（粗估：每行字數＝寬度／字級，含換行） */
export function estimateBodyHeight(body: string, panelWidth: number): number {
    const perLine = Math.max(8, Math.floor((panelWidth - BODY_PAD * 2) / BODY_SIZE));
    const lines = body.split('\n').reduce((n, seg) => n + Math.max(1, Math.ceil(seg.length / perLine)), 0);
    return lines * BODY_LINE + BODY_PAD;
}


/** 統一領獎同款圖集：一次載入整張，每種圖示切一格（快取） */
const rewardFrames = new Map<MissionIcon, SpriteFrame>();
function rewardFrame(icon: MissionIcon): Promise<SpriteFrame | null> {
    const hit = rewardFrames.get(icon);
    if (hit) return Promise.resolve(hit);
    return services().resource.loadSpriteFrame(MISSION_ICON_SHEET_PATH).then((source) => {
        const r = missionIconRect(icon);
        const frame = new SpriteFrame();
        frame.texture = source.texture as Texture2D;
        frame.rect = new Rect(r.x, r.y, r.width, r.height);
        frame.originalSize = new Size(r.width, r.height);
        rewardFrames.set(icon, frame);
        return frame;
    }).catch(() => null);
}

export class OutingPanel {
    private _panel: Node | null = null;
    private C: OutingPanelColors = NEUTRAL_COLORS;

    /** 換色票（OutingFlow 開啟時呼叫；之後的 show 生效） */
    public setColors(colors: OutingPanelColors): void { this.C = colors; }

    constructor(private readonly _host: Node) {}

    public get isOpen(): boolean { return !!this._panel?.isValid && this._panel.active; }

    public show(title: string, body: string, buttons: readonly OutingPanelButton[], view: OutingPanelView = {}): void {
        this.hide();
        if (view.blockInput) this._mask = this._addBlocker();
        const hostW = this._host.getComponent(UITransform)?.width ?? MAX_WIDTH;
        const W = Math.min(MAX_WIDTH, Math.max(280, hostW - SIDE_MARGIN * 2));
        const corners = buttons.filter((b) => b.corner);
        const rows = buttons.filter((b) => !b.corner);
        const bodyH = estimateBodyHeight(body, W);
        const imageH = view.image ? IMAGE_HEIGHT : 0;
        const teamH = view.team && view.team.length > 0 ? TEAM_HEIGHT : 0;
        const routeH = view.route && view.route.length > 0 ? ROUTE_HEIGHT : 0;
        const rowsH = rows.reduce((sum, b) => sum + (b.sub ? ROW_SUB : ROW_MIN) + ROW_GAP, 0);
        const height = TITLE_HEIGHT + imageH + bodyH + teamH + routeH + rowsH + ROW_GAP;

        const panel = this._box(OUTING_PANEL_NAME, 0, 0, W, height, this.C.panelFill, this.C.panelBorder, this._host, 18);
        let top = height / 2;

        // 標題列（右上留給關閉鈕）
        this._text(panel, 'outingTitle', title, -CORNER_SIZE / 2 - 4, top - TITLE_HEIGHT / 2,
            W - CORNER_SIZE * 2 - 16, TITLE_HEIGHT, TITLE_SIZE, Label.HorizontalAlign.CENTER, this.C.ink);
        top -= TITLE_HEIGHT;

        if (view.image) {
            this._image(panel, view.image, 0, top - IMAGE_HEIGHT / 2, W, IMAGE_HEIGHT, 'outingImage');
            top -= IMAGE_HEIGHT;
        }

        this._text(panel, 'outingBody', body, 0, top - bodyH / 2, W - BODY_PAD * 2, bodyH - BODY_PAD, BODY_SIZE,
            Label.HorizontalAlign.LEFT, this.C.ink, BODY_LINE);
        top -= bodyH;

        if (view.team && view.team.length > 0) {
            this._team(panel, view.team, top - TEAM_HEIGHT / 2);
            top -= TEAM_HEIGHT;
        }

        if (view.route && view.route.length > 0) {
            this._route(panel, view.route, top - ROUTE_HEIGHT / 2, W);
            top -= ROUTE_HEIGHT;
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
        if (this._mask?.isValid) this._mask.destroy();
        this._panel = null;
        this._mask = null;
    }

    private _mask: Node | null = null;

    /** 全寬遮罩：只吃點擊，不畫東西；加在面板之前，所以面板上的按鈕仍可點 */
    private _addBlocker(): Node {
        const node = new Node('outingBlocker');
        node.layer = this._host.layer;
        node.parent = this._host;
        const size = this._host.getComponent(UITransform);
        node.addComponent(UITransform).setContentSize(size?.width ?? MAX_WIDTH, size?.height ?? MAX_WIDTH * 2);
        node.addComponent(BlockInputEvents);
        return node;
    }

    /** 一列選項：左頭像／縮圖、中間文字（主字＋副字）、右屬性圖示；整列可點 */
    private _row(parent: Node, name: string, b: OutingPanelButton, y: number, w: number, h: number): void {
        const fill = b.highlight ? this.C.primaryFill : this.C.rowFill;
        const border = b.highlight ? this.C.primaryBorder : this.C.rowBorder;
        const node = this._box(name, 0, y, w, h, fill, border, parent, 14);
        const textColor = b.highlight ? this.C.inkOnPrimary : this.C.ink;
        const subColor = b.highlight ? this.C.inkOnPrimary : this.C.inkMuted;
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
        const rewardW = (b.rewards?.length ?? 0) * (REWARD_SIZE + 4);
        const right = (b.icon ? w / 2 - ROW_PAD - ICON - 8 : w / 2 - ROW_PAD) - rewardW;
        b.rewards?.forEach((ic, i) => {
            const rx = right + 4 + REWARD_SIZE / 2 + i * (REWARD_SIZE + 4);
            this._reward(node, ic, rx, 0, REWARD_SIZE);
        });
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
            this._text(parent, 'teamName', m.name, x, y - 40, slot, 24, SUB_SIZE, Label.HorizontalAlign.CENTER, this.C.inkMuted);
        });
    }

    /** 路線圖：節點依序用線連起來（Graphics 不做 save/rotate，直接畫直線）；每站下方寫一行字 */
    private _route(parent: Node, pts: ReadonlyArray<{ text: string; success: boolean }>, y: number, W: number): void {
        const pad = 48;
        const span = W - pad * 2;
        const n = pts.length;
        const xs = pts.map((_, i) => (n > 1 ? -span / 2 + (span * i) / (n - 1) : 0));
        const slot = n > 1 ? span / (n - 1) : span;
        const line = this._box('outingRoute', 0, y, W, ROUTE_HEIGHT, this.C.panelFill, null, parent, 0);
        const g = line.addComponent(Graphics);
        g.strokeColor = this.C.inkMuted;
        g.lineWidth = 3;
        xs.forEach((x, i) => {
            const py = 18;
            if (i === 0) g.moveTo(x, py); else g.lineTo(x, py);
        });
        g.stroke();
        pts.forEach((p, i) => {
            const dot = new Node('routeDot');
            dot.layer = parent.layer;
            dot.parent = line;
            dot.setPosition(xs[i], 18, 0);
            dot.addComponent(UITransform).setContentSize(ROUTE_DOT * 2, ROUTE_DOT * 2);
            const dg = dot.addComponent(Graphics);
            dg.fillColor = p.success ? this.C.primaryFill : this.C.inkMuted;
            dg.circle(0, 0, ROUTE_DOT);
            dg.fill();
            this._text(line, 'routeText', p.text, xs[i], -ROUTE_HEIGHT / 2 + 28, Math.max(60, slot - 6), 64, SUB_SIZE,
                Label.HorizontalAlign.CENTER, this.C.ink, SUB_SIZE + 6);
        });
    }

    private _reward(parent: Node, icon: MissionIcon, x: number, y: number, size: number): void {
        const node = this._box('rewardIcon', x, y, size, size, this.C.inkOnPrimary, null, parent, 0);
        const sprite = this._spriteOn(node, size, size);
        void rewardFrame(icon).then((frame) => {
            if (!frame || !node.isValid) return;
            applyAvatarKeepRatio(sprite, frame, { w: size, h: size });
        });
    }

    private _image(parent: Node, path: string, x: number, y: number, w: number, h: number, name: string): void {
        const node = this._box(name, x, y, w, h, this.C.imageBack, null, parent, 0);
        const sprite = this._spriteOn(node, w, h);
        // 走統一資源層（與統一領獎同款）：會補 texture 路徑，單純 /spriteFrame 讀不到時不留空框
        services().resource.loadSpriteFrame(path).then((frame) => {
            if (!node.isValid) return;
            applyAvatarKeepRatio(sprite, frame, { w, h });
        }).catch(() => {
            if (node.isValid) node.active = false;
        });
    }

    /** 圖要掛在子節點：一個節點只畫得出一個渲染元件，跟底色 Graphics 同節點時圖不會出現 */
    private _spriteOn(box: Node, w: number, h: number): Sprite {
        const node = new Node('art');
        node.layer = box.layer;
        node.parent = box;
        node.addComponent(UITransform).setContentSize(w, h);
        return node.addComponent(Sprite);
    }

    private _button(parent: Node, name: string, x: number, y: number, w: number, h: number,
        onClick: () => void, label: string): void {
        const node = this._box(name, x, y, w, h, this.C.cornerFill, this.C.panelBorder, parent, Math.min(w, h) / 2);
        this._text(node, 'label', label, 0, 0, w - 8, h - 8, LABEL_SIZE, Label.HorizontalAlign.CENTER, this.C.ink);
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
        align: number = Label.HorizontalAlign.CENTER, color: Color = this.C.ink, lineHeight = size + 8): void {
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
