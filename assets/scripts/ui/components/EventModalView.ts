/**
 * EventModalView — 全遊戲共用的事件彈窗（View 層，薄元件）。
 *
 * - 版面：直拿手機的羊皮紙卡片（不是黑底大紅長條）。上方武將大頭像（或半身圖），中間一句話，下方左右兩顆大按鈕。
 * - 每顆按鈕：圖示＋標題＋「代價」「好處」兩行，字級不小於 16 css px。
 * - 按鈕底圖走 UISkinResolver.getButtonSkin(EVENT_MODAL_BUTTON_SKIN_SLOT)；沒有 skin 時用色塊佔位。
 *   之後只要改 skin JSON 的圖路徑，這裡不用動。
 * - 文字全由宿主傳入（宿主已用翻譯鍵查好）；這裡只負責排版與按字寬縮字（fitTextToBox）。
 * - refresh(model) 可在開著時重呼叫，切語言當場更新。
 * - 不含任何效果邏輯：按下只回傳 0 或 1，效果與存檔由宿主決定。
 */
import { Button, Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { fitTextToBox } from '../../core/systems/EventModalQueue';
import type { UISkinResolver } from '../core/UISkinResolver';

/** 按鈕浮雕九宮格貼圖的 skin slot 名（skin JSON 內以此名登記，之後只換圖路徑） */
export const EVENT_MODAL_BUTTON_SKIN_SLOT = 'event-modal-button';

const CARD_W = 600;
const CARD_H = 800;
const PORTRAIT_SIZE = 240;
const PORTRAIT_Y = 200;
const LINE_Y = -40;
const LINE_W = 520;
const BUTTON_W = 270;
const BUTTON_H = 280;
const BUTTON_Y = -225;
const BUTTON_GAP_X = 147;
const ICON_SIZE = 60;
const TITLE_PX = 26;
const BODY_PX = 18;
const LINE_PX = 26;
const BUTTON_TEXT_W = 240;

const PAPER = new Color(246, 236, 210, 255);
const PAPER_EDGE = new Color(120, 86, 44, 255);
const INK = new Color(48, 34, 20, 255);
const BUTTON_FALLBACK = new Color(200, 150, 80, 255);
const BUTTON_FALLBACK_EDGE = new Color(110, 72, 30, 255);
const SHADE = new Color(0, 0, 0, 110);

/** 一顆按鈕的內容；cost 與 benefit 必須是宿主查好的譯文（不可在這裡串字） */
export interface EventModalOption {
    /** 圖示 sprite 路徑；空字串則不顯示圖示 */
    readonly iconPath: string;
    readonly title: string;
    readonly cost: string;
    readonly benefit: string;
}

export interface EventModalModel {
    /** 武將大頭像或半身圖的 sprite 路徑；空字串則用色塊佔位 */
    readonly portraitPath: string;
    /** 一句話 */
    readonly line: string;
    readonly optionA: EventModalOption;
    readonly optionB: EventModalOption;
}

interface OptionNodes {
    readonly button: Button;
    readonly buttonSprite: Sprite;
    readonly fallback: Graphics;
    readonly icon: Sprite;
    readonly title: Label;
    readonly cost: Label;
    readonly benefit: Label;
}

async function loadFrame(path: string): Promise<SpriteFrame | null> {
    if (!path) return null;
    try {
        const frame = await services().resource.loadSpriteFrame(path);
        return frame && frame.texture ? frame : null;
    } catch {
        return null;
    }
}

/** Create a named child, attach it to parent, and return it (Node.addChild returns void). */
function childOf(parent: Node, name: string): Node {
    const node = new Node(name);
    parent.addChild(node);
    return node;
}

function addLabel(parent: Node, name: string, width: number, height: number, y: number): Label {
    const node = new Node(name);
    node.addComponent(UITransform).setContentSize(width, height);
    node.setPosition(0, y, 0);
    parent.addChild(node);
    const label = node.addComponent(Label);
    label.color = INK;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.CLAMP;
    return label;
}

export class EventModalView {
    private _root: Node | null = null;
    private _card!: Node;
    private _portrait!: Sprite;
    private _portraitFallback!: Graphics;
    private _line!: Label;
    private _options: [OptionNodes, OptionNodes] | null = null;
    private _resolve: ((index: 0 | 1 | null) => void) | null = null;
    private _model: EventModalModel | null = null;
    /** 每次 show 遞增；非同步載圖回來時比對，避免舊圖蓋到新彈窗 */
    private _token = 0;

    constructor(private readonly _skins: UISkinResolver) {}

    get active(): boolean {
        return !!this._root?.isValid && this._root.active && this._resolve !== null;
    }

    /**
     * 開窗；掛在 host 最上層。按下選項回傳 0 或 1；被 dismiss() 收掉則回傳 null。
     * 同時只開一則：若前一則還開著，先以 null 結束它。
     */
    show(host: Node, model: EventModalModel): Promise<0 | 1 | null> {
        this.dismiss();
        const root = this._ensureBuilt(host);
        root.active = true;
        root.setSiblingIndex(host.children.length - 1);
        const pending = new Promise<0 | 1 | null>((resolve) => { this._resolve = resolve; });
        this.refresh(model);
        void this._loadImages(model, ++this._token);
        return pending;
    }

    /** 重新套用文字（含切語言）；開著時呼叫即時更新，不重建節點 */
    refresh(model: EventModalModel): void {
        this._model = model;
        if (!this._options) return;
        this._applyLine(model.line);
        this._applyOption(this._options[0], model.optionA);
        this._applyOption(this._options[1], model.optionB);
    }

    /** 收起；等待中的 show() 以 null 結束 */
    dismiss(): void {
        this._token++;
        if (this._root?.isValid) this._root.active = false;
        const resolve = this._resolve;
        this._resolve = null;
        resolve?.(null);
    }

    private _pick(index: 0 | 1): void {
        if (!this._resolve) return;
        const resolve = this._resolve;
        this._resolve = null;
        if (this._root?.isValid) this._root.active = false;
        resolve(index);
    }

    private _ensureBuilt(host: Node): Node {
        if (this._root?.isValid && this._root.parent === host) return this._root;
        this._root?.destroy();

        const size = host.getComponent(UITransform);
        const w = size?.width ?? 1920;
        const h = size?.height ?? 1080;

        // 全螢幕遮罩：吃掉點擊，避免穿透到下層；不另外給關閉鈕（必須二選一）
        const root = new Node('EventModal');
        root.addComponent(UITransform).setContentSize(w, h);
        const shade = childOf(root, "Shade");
        shade.addComponent(UITransform).setContentSize(w, h);
        const shadeGraphics = shade.addComponent(Graphics);
        shadeGraphics.fillColor = SHADE;
        shadeGraphics.rect(-w / 2, -h / 2, w, h);
        shadeGraphics.fill();
        shade.addComponent(Button).transition = Button.Transition.NONE;
        host.addChild(root);
        this._root = root;

        this._card = childOf(root, "Card");
        this._card.addComponent(UITransform).setContentSize(CARD_W, CARD_H);
        const paper = this._card.addComponent(Graphics);
        paper.fillColor = PAPER;
        paper.strokeColor = PAPER_EDGE;
        paper.lineWidth = 4;
        paper.roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 28);
        paper.fill();
        paper.stroke();

        const portraitNode = childOf(this._card, "Portrait");
        portraitNode.addComponent(UITransform).setContentSize(PORTRAIT_SIZE, PORTRAIT_SIZE);
        portraitNode.setPosition(0, PORTRAIT_Y, 0);
        this._portraitFallback = portraitNode.addComponent(Graphics);
        this._portraitFallback.fillColor = BUTTON_FALLBACK;
        this._portraitFallback.circle(0, 0, PORTRAIT_SIZE / 2);
        this._portraitFallback.fill();
        this._portrait = portraitNode.addComponent(Sprite);
        this._portrait.sizeMode = Sprite.SizeMode.CUSTOM;

        this._line = addLabel(this._card, 'Line', LINE_W, 120, LINE_Y);
        this._line.fontSize = LINE_PX;
        this._line.lineHeight = LINE_PX + 8;
        this._line.enableWrapText = true;

        const left = this._buildOption(this._card, 'OptionA', -BUTTON_GAP_X, () => this._pick(0));
        const right = this._buildOption(this._card, 'OptionB', BUTTON_GAP_X, () => this._pick(1));
        this._options = [left, right];
        void this._applySkins();
        return root;
    }

    private _buildOption(parent: Node, name: string, x: number, onPick: () => void): OptionNodes {
        const node = childOf(parent, name);
        node.addComponent(UITransform).setContentSize(BUTTON_W, BUTTON_H);
        node.setPosition(x, BUTTON_Y, 0);
        const fallback = node.addComponent(Graphics);
        fallback.fillColor = BUTTON_FALLBACK;
        fallback.strokeColor = BUTTON_FALLBACK_EDGE;
        fallback.lineWidth = 4;
        fallback.roundRect(-BUTTON_W / 2, -BUTTON_H / 2, BUTTON_W, BUTTON_H, 22);
        fallback.fill();
        fallback.stroke();
        const buttonSprite = node.addComponent(Sprite);
        buttonSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        const button = node.addComponent(Button);
        button.transition = Button.Transition.COLOR;
        node.on(Node.EventType.TOUCH_END, onPick, this);

        const iconNode = childOf(node, "Icon");
        iconNode.addComponent(UITransform).setContentSize(ICON_SIZE, ICON_SIZE);
        iconNode.setPosition(0, 84, 0);
        const icon = iconNode.addComponent(Sprite);
        icon.sizeMode = Sprite.SizeMode.CUSTOM;

        const title = addLabel(node, 'Title', BUTTON_TEXT_W, 36, 12);
        title.fontSize = TITLE_PX;
        title.isBold = true;
        const cost = addLabel(node, 'Cost', BUTTON_TEXT_W, 48, -60);
        cost.fontSize = BODY_PX;
        cost.enableWrapText = true;
        const benefit = addLabel(node, 'Benefit', BUTTON_TEXT_W, 48, -116);
        benefit.fontSize = BODY_PX;
        benefit.enableWrapText = true;

        return { button, buttonSprite, fallback, icon, title, cost, benefit };
    }

    /** 按鈕底圖：有 skin 就換成九宮格貼圖，沒有就維持色塊 */
    private async _applySkins(): Promise<void> {
        if (!this._options) return;
        const skin = await this._skins.getButtonSkin(EVENT_MODAL_BUTTON_SKIN_SLOT);
        if (!skin?.normal || !this._options) return;
        for (const option of this._options) {
            option.buttonSprite.type = Sprite.Type.SLICED;
            option.buttonSprite.spriteFrame = skin.normal;
            option.button.transition = Button.Transition.SPRITE;
            option.button.normalSprite = skin.normal;
            option.button.pressedSprite = skin.pressed ?? skin.normal;
            option.button.hoverSprite = skin.hover ?? skin.normal;
            option.button.disabledSprite = skin.disabled ?? skin.normal;
            option.fallback.node.active = false;
        }
    }

    private async _loadImages(model: EventModalModel, token: number): Promise<void> {
        const portrait = await loadFrame(model.portraitPath);
        if (token !== this._token || !this._options) return;
        if (portrait) {
            this._portrait.spriteFrame = portrait;
            this._portraitFallback.node.active = false;
        } else {
            this._portrait.spriteFrame = null;
            this._portraitFallback.node.active = true;
        }
        const icons = await Promise.all([loadFrame(model.optionA.iconPath), loadFrame(model.optionB.iconPath)]);
        if (token !== this._token || !this._options) return;
        this._options[0].icon.spriteFrame = icons[0];
        this._options[0].icon.node.active = icons[0] !== null;
        this._options[1].icon.spriteFrame = icons[1];
        this._options[1].icon.node.active = icons[1] !== null;
    }

    private _applyLine(text: string): void {
        const fit = fitTextToBox(text, LINE_W, LINE_PX);
        this._line.string = text;
        this._line.fontSize = fit.fontPx;
        this._line.lineHeight = fit.fontPx + 8;
        this._line.enableWrapText = true;
    }

    private _applyOption(nodes: OptionNodes, option: EventModalOption): void {
        nodes.title.string = option.title;
        nodes.title.fontSize = fitTextToBox(option.title, BUTTON_TEXT_W, TITLE_PX).fontPx;
        nodes.cost.string = option.cost;
        nodes.cost.fontSize = fitTextToBox(option.cost, BUTTON_TEXT_W, BODY_PX).fontPx;
        nodes.benefit.string = option.benefit;
        nodes.benefit.fontSize = fitTextToBox(option.benefit, BUTTON_TEXT_W, BODY_PX).fontPx;
    }
}
