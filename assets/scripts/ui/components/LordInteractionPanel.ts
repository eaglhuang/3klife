import { _decorator, BlockInputEvents, Color, Component, Graphics, Label, Node, Sprite, UITransform, Vec3, tween } from 'cc';
import type { SpriteFrame } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { loadLordPortrait } from '../core/LordInteractionController';
import type { FloatLine, InteractionView } from '../core/LordInteractionController';

const { ccclass, property } = _decorator;

/**
 * 程式建立面板用的版面：寬、標題與君主名、開場、內文、三個選項、飄字位置。
 * 面板置中（設計解析度 1920x1080），上下不得碰到首年目標「前往」（上方）與底部「出征」（測試 LordInteractionGate 守住）。
 */
export const LORD_PANEL_SIZE = { width: 640, height: 420 };
const OPTION_COUNT = 3;
const PANEL_FILL = new Color(24, 18, 12, 240);
const PANEL_BORDER = new Color(214, 170, 92, 255);
const OPTION_FILL = new Color(122, 26, 22, 255);
const OPTION_BORDER = new Color(214, 170, 92, 255);

/** 圓角底框（程式畫，不佔圖集）；沒有底框時面板看不見卻會吃點擊（PROG-2-11641）。 */
function drawBox(node: Node, width: number, height: number, fill: Color, border: Color, radius: number): void {
    const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
    g.clear();
    g.fillColor = fill;
    g.strokeColor = border;
    g.lineWidth = 2;
    g.roundRect(-width / 2, -height / 2, width, height, radius);
    g.fill();
    g.stroke();
}

function makeLabelNode(parent: Node, name: string, x: number, y: number, width: number, fontSize: number): Label {
    const node = new Node(name);
    // 子節點一律跟父節點同一層（UI 層），否則 UI 相機看不到（PROG-2-11641）
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(width, fontSize + 12);
    node.setPosition(x, y, 0);
    parent.addChild(node);
    const label = node.addComponent(Label);
    label.fontSize = fontSize;
    label.lineHeight = fontSize + 6;
    return label;
}

/** 頭像節點：與姓氏備援同一位置（左上），預設隱藏；載到圖才顯示並蓋住姓氏。 */
export const LORD_PORTRAIT_LAYOUT = { x: -250, y: 115, size: 80 };

function makePortraitSprite(parent: Node): Sprite {
    const node = new Node('Portrait');
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(LORD_PORTRAIT_LAYOUT.size, LORD_PORTRAIT_LAYOUT.size);
    node.setPosition(LORD_PORTRAIT_LAYOUT.x, LORD_PORTRAIT_LAYOUT.y, 0);
    node.active = false;
    parent.addChild(node);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    return sprite;
}

/**
 * 不靠編輯器：在 parent 底下程式建立面板（標題、君主名、開場、內文、選項按鈕、飄字樣板），回傳綁好的面板元件。
 * 版面座標是暫定值；頭像節點（Portrait + Sprite）已建並綁 portraitSprite；底圖未接，沒圖或載入失敗時用姓氏字。實機版面待截圖驗收。
 */
export function mountLordInteractionPanelRuntime(parent: Node): LordInteractionPanel {
    const root = new Node('LordInteractionPanelRuntime');
    root.layer = parent.layer;
    root.addComponent(UITransform).setContentSize(LORD_PANEL_SIZE.width, LORD_PANEL_SIZE.height);
    parent.addChild(root);
    drawBox(root, LORD_PANEL_SIZE.width, LORD_PANEL_SIZE.height, PANEL_FILL, PANEL_BORDER, 12);
    // 只擋面板本身範圍；面板收起（root 非啟用）時不擋任何點擊
    root.addComponent(BlockInputEvents);
    const panel = root.addComponent(LordInteractionPanel);
    panel.titleLabel = makeLabelNode(root, 'Title', 0, 170, 600, 28);
    panel.lordNameLabel = makeLabelNode(root, 'LordName', 0, 130, 600, 22);
    panel.surnameLabel = makeLabelNode(root, 'Surname', LORD_PORTRAIT_LAYOUT.x, LORD_PORTRAIT_LAYOUT.y, 120, 40);
    panel.portraitSprite = makePortraitSprite(root);
    panel.openingLabel = makeLabelNode(root, 'Opening', 0, 80, 600, 20);
    panel.bodyLabel = makeLabelNode(root, 'Body', 0, 30, 600, 20);
    panel.optionNodes = [];
    for (let i = 0; i < OPTION_COUNT; i++) {
        const option = new Node(`Option${i}`);
        option.layer = root.layer;
        option.addComponent(UITransform).setContentSize(560, 48);
        drawBox(option, 560, 48, OPTION_FILL, OPTION_BORDER, 6);
        option.setPosition(0, -40 - i * 60, 0);
        option.active = false;
        root.addChild(option);
        const text = makeLabelNode(option, 'Label', 0, 0, 540, 22);
        text.node.name = 'OptionLabel';
        panel.optionNodes.push(option);
    }
    const template = new Node('FloatTemplate');
    template.layer = root.layer;
    template.setPosition(0, -240, 0);
    template.active = false;
    root.addChild(template);
    panel.floatTextTemplate = template;
    return panel;
}

/**
 * 諸侯來訪互動面板（天下大勢季度演出後彈出）。
 * - 只負責顯示 InteractionView 與轉發選項點擊；效果與排隊在 LordInteractionController。
 * - 頭像：有 portraitSprite 就顯示；沒有時用勢力色塊加姓氏字（portraitFallback）。
 * - 選項按鈕最多 3 個，多餘的按鈕節點隱藏。
 * - 彈窗走 LobbyPopupLayer 的 popup 層（LobbyPopupLayer.ts 的 LOBBY_POPUP_HOST_ORDER）。
 */
@ccclass('LordInteractionPanel')
export class LordInteractionPanel extends Component {
    @property(Label)
    public titleLabel: Label | null = null;

    @property(Label)
    public lordNameLabel: Label | null = null;

    @property(Label)
    public openingLabel: Label | null = null;

    @property(Label)
    public bodyLabel: Label | null = null;

    @property(Sprite)
    public portraitSprite: Sprite | null = null;

    @property(Node)
    public portraitFallback: Node | null = null;

    @property(Label)
    public surnameLabel: Label | null = null;

    @property([Node])
    public optionNodes: Node[] = [];

    /** 飄字的節點，每條一個 Label，依序往上飄淡出。 */
    @property(Node)
    public floatTextTemplate: Node | null = null;

    private _onChoose: ((choiceId: string) => void) | null = null;
    private _optionIds: string[] = [];

    public bindChoose(handler: (choiceId: string) => void): void {
        this._onChoose = handler;
        this.optionNodes.forEach((node, index) => {
            node.on(Node.EventType.TOUCH_END, () => {
                const id = this._optionIds[index];
                if (id !== undefined && this._onChoose) this._onChoose(id);
            }, this);
        });
    }

    public render(view: InteractionView): void {
        if (this.titleLabel) this.titleLabel.string = view.title;
        if (this.lordNameLabel) this.lordNameLabel.string = view.lordName;
        if (this.openingLabel) this.openingLabel.string = view.opening;
        if (this.bodyLabel) this.bodyLabel.string = view.body;
        this.renderPortrait(view);
        this._optionIds = view.options.map((o) => o.id);
        this.optionNodes.forEach((node, index) => {
            const option = view.options[index];
            node.active = option !== undefined;
            if (option) {
                const label = node.getComponentInChildren(Label);
                if (label) label.string = option.label;
            }
        });
    }

    /** 選完後顯示諸侯的反應台詞（沿用開場台詞欄）；沒有台詞就不動。 */
    public showReaction(text: string | null): void {
        if (this.openingLabel && text) this.openingLabel.string = text;
    }

    /** 選完後把飄字依序往上飄出；lines 為空就不動作。 */
    public showFloatLines(lines: readonly FloatLine[]): void {
        const template = this.floatTextTemplate;
        if (!template || lines.length === 0) return;
        lines.forEach((line, index) => {
            const node = this.node.getChildByName(`float_${index}`) ?? new Node(`float_${index}`);
            if (!node.parent) {
                node.layer = this.node.layer;
                this.node.addChild(node);
                node.setPosition(template.position);
                node.addComponent(Label);
            }
            const label = node.getComponent(Label);
            if (label) {
                label.string = line.text;
                label.color = line.positive ? Color.GREEN : Color.RED;
            }
            node.active = true;
            node.setPosition(template.position.x, template.position.y - index * 32, 0);
            tween(node)
                .by(0.9, { position: new Vec3(0, 60, 0) })
                .call(() => { node.active = false; })
                .start();
        });
    }

    private _portraitToken = 0;

    private renderPortrait(view: InteractionView): void {
        const token = ++this._portraitToken;
        const portrait = view.portrait;
        if (portrait.kind === 'avatar') {
            // 先顯示姓氏備援（沒有 Sprite 也一樣），有 Sprite 才載圖；載到圖才換成頭像，失敗維持備援。
            this.showFallback(portrait.color, portrait.surname);
            if (!this.portraitSprite) return;
            void loadLordPortrait<SpriteFrame>(portrait.path, (p) => services().resource.loadSpriteFrame(p)).then((frame) => {
                if (token !== this._portraitToken || !frame || !this.portraitSprite) return;
                this.portraitSprite.spriteFrame = frame;
                this.portraitSprite.node.active = true;
                if (this.portraitFallback) this.portraitFallback.active = false;
                if (this.surnameLabel) this.surnameLabel.node.active = false;
            });
            return;
        }
        if (this.portraitSprite) this.portraitSprite.node.active = false;
        if (portrait.kind === 'color') this.showFallback(portrait.color, portrait.surname);
    }

    private showFallback(color: string, surname: string): void {
        if (this.portraitSprite) this.portraitSprite.node.active = false;
        if (this.portraitFallback) {
            this.portraitFallback.active = true;
            const sprite = this.portraitFallback.getComponent(Sprite);
            if (sprite) sprite.color = new Color(color);
        }
        if (this.surnameLabel) {
            this.surnameLabel.node.active = true;
            this.surnameLabel.string = surname;
        }
    }
}
