/**
 * EventModalView — the shared event modal (thin View).
 *
 * A parchment card: general's bust, one line, two big buttons with icon, cost and benefit.
 * Layout comes from EventModalLayout (css px). Buttons use the skin slot EVENT_MODAL_BUTTON_SKIN_SLOT
 * and fall back to a painted plate. No game logic: a tap only returns 0 or 1.
 */
import { BlockInputEvents, Button, Color, director, Director, Graphics, Label, Node, screen, Sprite, SpriteFrame, UITransform, view } from 'cc';
import { fitTextToBox } from '../../core/systems/EventModalQueue';
import { borrowGeneralAvatar, borrowGeneralBust } from '../core/GeneralAvatarLoader';
import { borrowInto } from '../core/AvatarBorrows';
import { eventModalLayout, OPTION_BENEFIT_VALIGN, type EventModalLayout, type ModalBox } from '../core/EventModalLayout';
import type { EventModalModel, EventModalOption } from '../core/SeasonEventModalModel';
import type { UISkinResolver } from '../core/UISkinResolver';
import { loadIcon } from '../mission/MissionScreenBase';

/** Skin slot of the option buttons; registering it in a skin JSON replaces the painted plate */
export const EVENT_MODAL_BUTTON_SKIN_SLOT = 'event-modal-button';

const HEADING_PX = 20;
const LINE_PX = 18;
const TITLE_PX = 19;
const BODY_PX = 16;
const TEXT_BUTTON_H = 72;

const PAPER = new Color(246, 236, 210, 255);
const PAPER_EDGE = new Color(120, 86, 44, 255);
const INK = new Color(48, 34, 20, 255);
const RED_INK = new Color(140, 36, 20, 255);
const PLATE = new Color(224, 184, 112, 255);
const PLATE_EDGE = new Color(110, 72, 30, 255);
const SHADE = new Color(0, 0, 0, 150);

export interface EventModalViewOptions {
    /** Node name of the modal root (lobby gates and playtest scripts look it up) */
    readonly rootName: string;
    readonly optionNames: readonly [string, string];
    readonly skins: UISkinResolver;
    /** Put the freshly opened root above the lobby */
    raise(root: Node): void;
}

interface Texts {
    readonly heading: Label;
    readonly line: Label;
    readonly options: ReadonlyArray<{ readonly title: Label; readonly cost: Label; readonly benefit: Label }>;
}

export class EventModalView {
    private _root: Node | null = null;
    private _host: Node | null = null;
    private _texts: Texts | null = null;
    private _layout!: EventModalLayout;
    private _model: EventModalModel | null = null;
    private _resolve: ((index: 0 | 1 | null) => void) | null = null;
    private _buildQueued = false;

    constructor(private readonly _hostOf: () => Node | null, private readonly _options: EventModalViewOptions) {}

    get active(): boolean {
        return this._resolve !== null && !!this._root?.isValid && this._root.activeInHierarchy;
    }

    show(model: EventModalModel): Promise<0 | 1 | null> {
        this.dismiss();
        const host = this._hostOf();
        if (!host?.isValid) return Promise.resolve(null);
        const pending = new Promise<0 | 1 | null>((resolve) => { this._resolve = resolve; });
        this._host = host;
        this._model = model;
        this._build();
        host.on(Node.EventType.SIZE_CHANGED, this._queueBuild, this);
        return pending;
    }

    /** New texts on an open modal (language switch or the next event) */
    refresh(model: EventModalModel): void {
        const rebuild = this._model?.generalId !== model.generalId || this._model?.standInName !== model.standInName || this._model?.textOnly !== model.textOnly;
        this._model = model;
        if (!this._resolve) return;
        if (rebuild) this._queueBuild();
        else this._applyTexts(model);
    }

    dismiss(): void {
        this._close(null);
    }

    private _close(index: 0 | 1 | null): void {
        if (this._host?.isValid) this._host.off(Node.EventType.SIZE_CHANGED, this._queueBuild, this);
        this._cancelQueuedBuild();
        this._drop();
        const resolve = this._resolve;
        this._resolve = null;
        resolve?.(index);
    }

    /**
     * Rebuild at most once, on the next frame. A rotation changes width and height separately (two SIZE_CHANGED
     * in one frame); destroying a root built in the same frame makes the engine sort a destroyed node
     * (_updateSiblingIndex on null) every frame and the screen freezes.
     */
    private _queueBuild(): void {
        if (this._buildQueued) return;
        this._buildQueued = true;
        director.once(Director.EVENT_BEFORE_UPDATE, this._runQueuedBuild, this);
    }

    private _runQueuedBuild(): void {
        this._buildQueued = false;
        this._build();
    }

    private _cancelQueuedBuild(): void {
        if (!this._buildQueued) return;
        this._buildQueued = false;
        director.off(Director.EVENT_BEFORE_UPDATE, this._runQueuedBuild, this);
    }

    private _drop(): void {
        if (this._root?.isValid) {
            this._root.active = false;
            this._root.destroy();
        }
        this._root = null;
        this._texts = null;
    }

    private _build(): void {
        const host = this._host;
        const model = this._model;
        if (!host?.isValid || !model) return;
        this._drop();
        const size = host.getComponent(UITransform)?.contentSize;
        const w = size?.width || 1920;
        const h = size?.height || 1080;
        const layout = this._layout = eventModalLayout(w, h, view.getScaleX() / (screen.devicePixelRatio || 1));

        const root = this._node(host, this._options.rootName, { x: 0, y: 0, w, h });
        root.addComponent(BlockInputEvents);
        const shade = this._node(root, 'Shade', { x: 0, y: 0, w, h }).addComponent(Graphics);
        shade.fillColor = SHADE;
        shade.rect(-w / 2, -h / 2, w, h);
        shade.fill();

        const card = this._node(root, 'Card', layout.card);
        card.setScale(layout.scale, layout.scale, 1);
        this._plate(card, layout.card.w, layout.card.h, 20, PAPER, PAPER_EDGE);

        // 暫代像先畫、立繪後畫蓋在上面：沒有立繪、載入中、載入失敗都留著暫代像；載到圖才隱藏它
        let stand: Node | null = null;
        if (model.standInName) {
            stand = this._node(card, 'PortraitStandIn', layout.portrait);
            this._plate(stand, layout.portrait.w, layout.portrait.h, 16, PLATE, PLATE_EDGE);
            const name = this._label(stand, 'Name', { x: 0, y: 0, w: layout.portrait.w, h: layout.portrait.h }, INK, true);
            this._write(name, model.standInName, { x: 0, y: 0, w: layout.portrait.w, h: layout.portrait.h }, HEADING_PX);
        }
        if (model.generalId) {
            const portrait = this._node(card, 'Portrait', layout.portrait);
            const generalId = model.generalId;
            const under = stand;
            this._picture(portrait, layout.portrait,
                borrowInto(portrait, async () => (await borrowGeneralBust(generalId)) ?? borrowGeneralAvatar(generalId)),
                () => { if (under?.isValid) under.active = false; });
        }
        const heading = this._label(card, 'Heading', layout.heading, RED_INK, true);
        const textOnly = model.textOnly;
        // 劇情小卡：按鈕矮一截放在底部，省下的高度給內文
        const bottom = layout.buttons[0].y - layout.buttons[0].h / 2;
        const lineTop = layout.line.y + layout.line.h / 2;
        const lineBox = textOnly
            ? { ...layout.line, y: (lineTop + bottom + TEXT_BUTTON_H + 8) / 2, h: lineTop - bottom - TEXT_BUTTON_H - 8 }
            : layout.line;
        const line = this._label(card, 'Line', lineBox, INK, false);

        const options = (textOnly === 1 ? [0] as const : [0, 1] as const).map((index) => {
            const base = layout.buttons[index];
            const r = textOnly ? { x: textOnly === 1 ? 0 : base.x, y: bottom + TEXT_BUTTON_H / 2, w: base.w, h: TEXT_BUTTON_H } : base;
            const node = this._node(card, this._options.optionNames[index], r);
            const plate = this._node(node, 'Plate', { x: 0, y: 0, w: r.w, h: r.h });
            this._plate(plate, r.w, r.h, 16, PLATE, PLATE_EDGE);
            const button = node.addComponent(Button);
            button.transition = Button.Transition.SCALE;
            button.zoomScale = 0.96;
            // A queued rebuild means the card still shows the previous event: a tap now would answer the new one
            node.on(Node.EventType.TOUCH_END, () => { if (!this._buildQueued) this._close(index); });
            void this._applySkin(node, plate, r);
            if (!textOnly) this._picture(this._node(node, 'Icon', layout.icon), layout.icon, loadIcon(model.options[index].icon));
            const benefit = this._label(node, 'Benefit', layout.benefit, INK, false);
            if (OPTION_BENEFIT_VALIGN === 'top') benefit.verticalAlign = Label.VerticalAlign.TOP;
            return {
                title: this._label(node, 'Title', textOnly ? { ...layout.title, y: 0 } : layout.title, INK, true),
                cost: this._label(node, 'Cost', layout.cost, RED_INK, true),
                benefit,
            };
        });
        this._root = root;
        this._texts = { heading, line, options };
        this._applyTexts(model);
        this._options.raise(root);
    }

    private _applyTexts(model: EventModalModel): void {
        const texts = this._texts;
        if (!texts) return;
        const L = this._layout;
        this._write(texts.heading, model.heading, L.heading, HEADING_PX);
        this._write(texts.line, model.line, L.line, LINE_PX);
        texts.options.forEach((labels, i) => {
            const option: EventModalOption = model.options[i];
            this._write(labels.title, option.title, L.title, TITLE_PX);
            this._write(labels.cost, option.cost, L.cost, BODY_PX);
            this._write(labels.benefit, option.benefit, L.benefit, BODY_PX);
        });
    }

    private _write(label: Label, text: string, r: ModalBox, desiredPx: number): void {
        const px = fitTextToBox(text, r.w, desiredPx).fontPx;
        label.fontSize = px;
        label.lineHeight = px + 4;
        label.string = text;
    }

    private _node(parent: Node, name: string, r: ModalBox): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform).setContentSize(r.w, r.h);
        node.setPosition(r.x, r.y, 0);
        parent.addChild(node);
        return node;
    }

    private _plate(node: Node, w: number, h: number, radius: number, fill: Color, edge: Color): void {
        const g = node.addComponent(Graphics);
        g.fillColor = fill;
        g.strokeColor = edge;
        g.lineWidth = 4;
        g.roundRect(-w / 2, -h / 2, w, h, radius);
        g.fill();
        g.stroke();
    }

    private _label(parent: Node, name: string, r: ModalBox, color: Color, bold: boolean): Label {
        const label = this._node(parent, name, r).addComponent(Label);
        label.color = color;
        label.isBold = bold;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.CLAMP;
        label.enableWrapText = true;
        return label;
    }

    /** Fits the frame into the box keeping its aspect; a missing or failed picture leaves the stand-in under it; onLoaded hides the stand-in */
    private _picture(node: Node, r: ModalBox, frame: Promise<SpriteFrame | null>, onLoaded?: () => void): void {
        void frame.then((loaded) => {
            if (!loaded || !node.isValid) return;
            const sprite = node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = loaded;
            const source = loaded.originalSize;
            const scale = Math.min(r.w / (source.width || r.w), r.h / (source.height || r.h));
            node.getComponent(UITransform)!.setContentSize((source.width || r.w) * scale, (source.height || r.h) * scale);
            onLoaded?.();
        }).catch(() => undefined);
    }

    private async _applySkin(node: Node, plate: Node, r: ModalBox): Promise<void> {
        const skin = await this._options.skins.getButtonSkin(EVENT_MODAL_BUTTON_SKIN_SLOT);
        if (!skin?.normal || !node.isValid || !plate.isValid) return;
        const art = this._node(node, 'Art', { x: 0, y: 0, w: r.w, h: r.h });
        art.setSiblingIndex(0);
        const sprite = art.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.type = Sprite.Type.SLICED;
        sprite.spriteFrame = skin.normal;
        plate.active = false;
    }
}
