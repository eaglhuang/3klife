// @spec-source → 開局出身選擇規格書（doc_spec_1351）§5 UI；使用者 2026-12-09 裁定
/**
 * PlayerOriginPanel — 開局出身選擇面板，程式動態建立（不依賴場景預製件）。
 *
 * 每頁 4 張（2×2），共 3 頁；預設選中士族子弟；「就這個」回傳選定 id，「跳過」回傳 null（預設荊州）。
 * 卡片文字全走 i18n，數值與州名來自資料檔；畫面尺寸以父節點為準，沒有時用 1280×720。
 */
import { Color, Graphics, HorizontalTextAlignment, Label, Node, UITransform, VerticalTextAlignment } from 'cc';
import { originPickPages, PLAYER_ORIGIN_DEFS, resolvePlayerOriginPick, type PlayerOriginDef } from '../../core/systems/PlayerOriginPick';

const DEFAULT_SIZE = { width: 1280, height: 720 };
const DEFAULT_SELECTED_ID = 'gentry';
const CARD_GAP = 24;
const COLOR_PANEL = new Color(20, 16, 12, 235);
const COLOR_CARD = new Color(58, 46, 34, 255);
const COLOR_CARD_SELECTED = new Color(120, 84, 36, 255);
const COLOR_GOLD = new Color(232, 200, 120, 255);
const COLOR_TEXT = new Color(240, 230, 210, 255);

export class PlayerOriginPanel {
    readonly root: Node;
    private selectedId: string | null = DEFAULT_SELECTED_ID;
    private page = 0;
    private readonly pages = originPickPages(PLAYER_ORIGIN_DEFS, 4);
    private readonly cardNodes = new Map<string, Node>();
    private pageLabel: Label | null = null;
    private readonly size: { width: number; height: number };

    /**
     * @param parent 面板掛載的父節點
     * @param t i18n 查詢函式
     * @param onDone 選定或跳過時呼叫；參數為出身 id，跳過為 null。呼叫後面板自行移除。
     */
    constructor(parent: Node, private readonly t: (key: string) => string, private readonly onDone: (originId: string | null) => void) {
        const parentSize = parent.getComponent(UITransform)?.contentSize;
        this.size = parentSize && parentSize.width > 0 ? { width: parentSize.width, height: parentSize.height } : DEFAULT_SIZE;
        this.root = this.makeNode('OriginPickPanel', parent, this.size.width, this.size.height);
        this.drawRect(this.root, this.size.width, this.size.height, COLOR_PANEL);
        this.buildHeader();
        this.buildCards();
        this.buildFooter();
        this.refresh();
    }

    private makeNode(name: string, parent: Node, width: number, height: number): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform).setContentSize(width, height);
        return node;
    }

    private drawRect(node: Node, width: number, height: number, color: Color, stroke = false): void {
        const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
        g.clear();
        g.fillColor = color;
        g.roundRect(-width / 2, -height / 2, width, height, 12);
        g.fill();
        if (stroke) {
            g.strokeColor = COLOR_GOLD;
            g.lineWidth = 3;
            g.roundRect(-width / 2, -height / 2, width, height, 12);
            g.stroke();
        }
    }

    private makeLabel(parent: Node, text: string, fontSize: number, color: Color, width: number, height: number, y: number, x = 0, align = HorizontalTextAlignment.CENTER): Label {
        const node = this.makeNode('Label', parent, width, height);
        node.setPosition(x, y, 0);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 6;
        label.color = color;
        label.horizontalAlign = align;
        label.verticalAlign = VerticalTextAlignment.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        return label;
    }

    private buildHeader(): void {
        const top = this.size.height / 2 - 60;
        this.makeLabel(this.root, this.t('ui.origin.pick.title'), 36, COLOR_GOLD, this.size.width, 52, top);
        this.makeLabel(this.root, this.t('ui.origin.pick.hint'), 20, COLOR_TEXT, this.size.width * 0.8, 40, top - 46);
    }

    private buildCards(): void {
        const cardW = Math.min(300, (this.size.width * 0.8 - CARD_GAP) / 2);
        const cardH = Math.min(170, (this.size.height * 0.5 - CARD_GAP) / 2);
        const grid = this.makeNode('CardGrid', this.root, this.size.width, this.size.height);
        grid.setPosition(0, -20, 0);
        for (const page of this.pages) {
            page.forEach((def, i) => {
                const card = this.makeNode(`OriginCard_${def.id}`, grid, cardW, cardH);
                card.setPosition((i % 2 - 0.5) * (cardW + CARD_GAP), (0.5 - Math.floor(i / 2)) * (cardH + CARD_GAP), 0);
                this.cardNodes.set(def.id, card);
                this.buildCardBody(card, def, cardW, cardH);
            });
        }
    }

    private buildCardBody(card: Node, def: PlayerOriginDef, w: number, h: number): void {
        card.on(Node.EventType.TOUCH_END, () => { this.selectedId = def.id; this.refresh(); });
        this.makeLabel(card, this.t(def.nameKey), 26, COLOR_GOLD, w - 20, 36, h / 2 - 26);
        this.makeLabel(card, this.t('ui.origin.pick.cover').replace('{stars}', '★'.repeat(def.coverStars)), 18, COLOR_TEXT, w - 20, 26, h / 2 - 58);
        this.makeLabel(card, this.t(`ui.origin.seat.${def.seatId}`), 18, COLOR_TEXT, w - 20, 26, h / 2 - 84);
        this.makeLabel(card, this.t(def.descKey), 18, COLOR_TEXT, w - 36, 60, -h / 2 + 52);
    }

    private buildFooter(): void {
        const y = -this.size.height / 2 + 60;
        this.pageLabel = this.makeLabel(this.root, '', 22, COLOR_TEXT, 160, 36, y);
        this.makeButton(this.root, this.t('ui.origin.pick.prev'), -260, y, () => this.turn(-1));
        this.makeButton(this.root, this.t('ui.origin.pick.next'), -90, y, () => this.turn(1));
        this.makeButton(this.root, this.t('ui.origin.pick.skip'), 120, y, () => this.finish(null));
        this.makeButton(this.root, this.t('ui.origin.pick.confirm'), 330, y, () => this.finish(this.selectedId));
    }

    private makeButton(parent: Node, text: string, x: number, y: number, onClick: () => void): void {
        const w = 180, h = 52;
        const btn = this.makeNode('Button', parent, w, h);
        btn.setPosition(x, y, 0);
        this.drawRect(btn, w, h, COLOR_CARD, true);
        const body = this.makeNode('Text', btn, w, h);
        const label = body.addComponent(Label);
        label.string = text;
        label.fontSize = 22;
        label.lineHeight = 28;
        label.color = COLOR_TEXT;
        label.horizontalAlign = HorizontalTextAlignment.CENTER;
        label.verticalAlign = VerticalTextAlignment.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        btn.on(Node.EventType.TOUCH_END, onClick);
    }

    private turn(delta: number): void {
        this.page = Math.max(0, Math.min(this.pages.length - 1, this.page + delta));
        this.refresh();
    }

    /** 依目前頁與選中狀態重畫：只顯示本頁卡片，選中卡換底色。 */
    private refresh(): void {
        const onPage = new Set((this.pages[this.page] ?? []).map((d) => d.id));
        for (const [id, node] of this.cardNodes) {
            node.active = onPage.has(id);
            if (!node.active) continue;
            const tf = node.getComponent(UITransform);
            const selected = id === this.selectedId;
            this.drawRect(node, tf?.width ?? 0, tf?.height ?? 0, selected ? COLOR_CARD_SELECTED : COLOR_CARD, selected);
        }
        if (this.pageLabel) {
            this.pageLabel.string = this.t('ui.origin.pick.page').replace('{page}', String(this.page + 1)).replace('{total}', String(this.pages.length));
        }
    }

    private finish(originId: string | null): void {
        const result = resolvePlayerOriginPick(originId);
        this.root.destroy();
        this.onDone(result.playerOriginId);
    }
}
