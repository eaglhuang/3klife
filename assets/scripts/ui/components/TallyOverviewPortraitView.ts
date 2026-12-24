// @spec-source → 虎符卡面UI佈局與部隊卡圖備援渲染規格書.md（doc_spec_0355）；直屏虎符總覽
/**
 * TallyOverviewPortraitView — full-page portrait list of the tally cards.
 * Tap a card for its detail page, hold it for the quick view, ✕ (top right) goes back one level.
 */
import { BlockInputEvents, Color, Label, Node, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { CARD_LONG_PRESS_SEC, TallyCardPressController, type CardPressAction } from '../../core/systems/TallyCardPress';
import type { TallyPeekContent } from '../../core/systems/TallyCardPeek';
import type { TallyCardFaceB } from '../../core/systems/TallyCardStyle';
import { layoutTallyOverview, type TallyOverviewCell, type TallyOverviewGrid } from '../../core/systems/TallyOverviewLayout';
import type { TallyCardData } from '../../shared/TallyCardContract';
import { paintPortraitBackdrop, paintPortraitBox, portraitSafeInsets, showContainedArt } from '../core/PortraitPageKit';
import { dressPremiumPlate } from '../core/PremiumPageSkin';
import { spiritTallyDetailOfTally } from '../core/SpiritTallyDetailView';

export interface TallyOverviewEntry {
    data: TallyCardData;
    face: TallyCardFaceB;
    accent: Color;
    /** Shortfall badge text; empty when the card can be deployed. */
    shortText: string;
    peek: () => TallyPeekContent;
}

const WHITE = new Color(255, 255, 255, 255);
const GOLD = new Color(255, 232, 166, 255);
const SOFT = new Color(206, 220, 250, 255);
const WARN = new Color(255, 140, 128, 255);
/** 39 design units = 14 css px on a 390-wide phone. */
const MIN_FONT = 39;
const ART_FALLBACK = 'ui/tiger-tally/card-art/troops/spriteFrame';

function box(parent: Node, name: string, cell: TallyOverviewCell): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(cell.width, cell.height);
    node.setPosition(cell.x, cell.y, 0);
    parent.addChild(node);
    return node;
}

function text(parent: Node, value: string, y: number, width: number, height: number, size: number, color: Color = WHITE, x = 0): Label {
    const node = box(parent, 'Text', { x, y, width, height });
    const label = node.addComponent(Label);
    label.fontSize = Math.max(MIN_FONT, size);
    label.lineHeight = Math.ceil(label.fontSize * 1.2);
    label.color = color;
    label.isBold = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.enableWrapText = true;
    label.overflow = Label.Overflow.SHRINK;
    label.string = value;
    return label;
}

function art(host: Node, data: TallyCardData): void {
    const load = async (): Promise<void> => {
        const res = services().resource;
        const own = data.artResource ? await res.loadSpriteFrame(data.artResource, { preferTextureFallback: true }).catch(() => null) : null;
        const frame = own ?? await res.loadSpriteFrame(ART_FALLBACK).catch(() => null);
        if (host.isValid) showContainedArt(host, frame);
    };
    void load();
}

export class TallyOverviewPortraitView {
    private readonly _root: Node;
    private readonly _grid: Node;
    private readonly _layout: TallyOverviewGrid;
    private readonly _width: number;
    private readonly _height: number;
    private readonly _press: TallyCardPressController;
    private _peek: Node | null = null;
    private _detail: Node | null = null;
    private _timer: ReturnType<typeof setTimeout> | null = null;

    constructor(canvas: Node, entries: readonly TallyOverviewEntry[], private readonly _onClosed: () => void) {
        const size = canvas.getComponent(UITransform)!;
        this._width = size.width;
        this._height = size.height;
        const safe = portraitSafeInsets();
        this._layout = layoutTallyOverview({ width: size.width, height: size.height, safeTop: safe.top, safeBottom: safe.bottom, count: entries.length });
        this._press = new TallyCardPressController(entries.length);

        this._root = box(canvas, 'TallyOverviewPortrait', { x: 0, y: 0, width: size.width, height: size.height });
        this._root.addComponent(BlockInputEvents);
        paintPortraitBackdrop(this._root);
        const t = (key: string, zhTW: string): string => services().i18n.tr(key, zhTW);
        text(this._root, t('ui.tally.overview.title', '虎符總覽'), this._layout.titleY, size.width - 380, 120, 80, GOLD);
        text(this._root, t('ui.tally.overview.hint', '點卡看詳情・長按快覽'), this._layout.hintY, size.width - 100, 60, MIN_FONT, SOFT);
        this._grid = box(this._root, 'Grid', { x: 0, y: 0, width: size.width, height: size.height });
        entries.forEach((entry, i) => this._buildCard(entry, i, this._layout.cells[i]));

        const back = box(this._root, 'BtnBack', { x: size.width / 2 - 96, y: this._layout.titleY, width: 132, height: 132 });
        text(back, '✕', 0, 132, 100, 64);
        back.on(Node.EventType.TOUCH_END, () => this._back(), this);
        void dressPremiumPlate(back, 'secondary');
    }

    get isOpen(): boolean { return this._root.isValid; }

    close(): void {
        this._clearTimer();
        if (!this._root.isValid) return;
        this._root.destroy();
        this._onClosed();
    }

    private _back(): void {
        if (!this._detail) {
            this.close();
            return;
        }
        this._detail.destroy();
        this._detail = null;
        this._grid.active = true;
    }

    private _buildCard(entry: TallyOverviewEntry, index: number, cell: TallyOverviewCell): void {
        const { face, data } = entry;
        const card = box(this._grid, `OverviewCard${index + 1}`, cell);
        paintPortraitBox(card);
        const artHeight = cell.height * 0.45;
        const artHost = box(card, 'Art', { x: 0, y: cell.height / 2 - 12 - artHeight / 2, width: cell.width - 24, height: artHeight });
        art(artHost, data);
        const line = (cell.height - artHeight - 36) / 4;
        const top = cell.height / 2 - 24 - artHeight;
        const inner = cell.width - 24;
        text(card, face.name, top - line * 0.5, inner, line, 52, entry.accent);
        text(card, face.ownerLine, top - line * 1.5, inner, line, MIN_FONT, SOFT);
        text(card, face.starsText, top - line * 2.5, inner, line, MIN_FONT, GOLD);
        text(card, [face.grainText, face.resonanceText].filter(Boolean).join('　'), top - line * 3.5, inner, line, MIN_FONT);
        const chipY = cell.height / 2 - 44;
        text(card, face.tier, chipY, 130, 56, 44, entry.accent, cell.width / 2 - 80);
        const flag = face.pendingText || face.deployedText;
        const lowY = top + 40;
        if (flag) text(card, flag, lowY, 220, 56, MIN_FONT, GOLD, cell.width / 2 - 124);
        if (face.infuseBadge) text(card, face.infuseText, lowY, 180, 56, MIN_FONT, GOLD, -cell.width / 2 + 104);
        if (entry.shortText) text(card, entry.shortText, chipY - artHeight / 2, 240, 64, 46, WARN);
        this._bindPress(card, entry, index);
    }

    private _bindPress(card: Node, entry: TallyOverviewEntry, index: number): void {
        const run = (actions: CardPressAction[]): void => {
            for (const action of actions) {
                if (action === 'show-peek') this._showPeek(entry.peek());
                else if (action === 'hide-peek') this._hidePeek();
            }
        };
        card.on(Node.EventType.TOUCH_START, (ev: { getUILocation(): { x: number; y: number } }) => {
            const p = ev.getUILocation();
            this._press.down(index, p.x, p.y);
            this._clearTimer();
            this._timer = setTimeout(() => {
                if (card.isValid) run(this._press.hold(index));
            }, CARD_LONG_PRESS_SEC * 1000);
        }, this);
        card.on(Node.EventType.TOUCH_MOVE, (ev: { getUILocation(): { x: number; y: number } }) => {
            const p = ev.getUILocation();
            const actions = this._press.move(index, p.x, p.y);
            if (actions.length > 0) this._clearTimer();
            run(actions);
        }, this);
        card.on(Node.EventType.TOUCH_END, () => {
            this._clearTimer();
            const done = this._press.up(index);
            run(done.actions);
            if (done.release === 'tap') this._showDetail(entry);
        }, this);
        card.on(Node.EventType.TOUCH_CANCEL, () => {
            this._clearTimer();
            run(this._press.cancel(index));
        }, this);
    }

    private _clearTimer(): void {
        if (this._timer !== null) clearTimeout(this._timer);
        this._timer = null;
    }

    private _showPeek(content: TallyPeekContent): void {
        this._hidePeek();
        const cell = this._layout.peek;
        const panel = box(this._root, 'Peek', cell);
        paintPortraitBox(panel);
        text(panel, content.title, cell.height / 2 - 50, cell.width - 40, 70, 52, GOLD);
        text(panel, content.lines.join('\n'), -36, cell.width - 40, cell.height - 100, MIN_FONT);
        this._peek = panel;
    }

    private _hidePeek(): void {
        this._peek?.destroy();
        this._peek = null;
    }

    private _showDetail(entry: TallyOverviewEntry): void {
        if (this._detail) return;
        this._hidePeek();
        this._grid.active = false;
        const texts = spiritTallyDetailOfTally(entry.data).texts;
        const width = this._width - 80;
        const bodyTop = this._layout.titleY - 170;
        const bodyHeight = bodyTop + this._height / 2 - portraitSafeInsets().bottom - 40;
        const page = box(this._root, 'Detail', { x: 0, y: bodyTop - bodyHeight / 2, width, height: bodyHeight });
        paintPortraitBox(page);
        const half = bodyHeight / 2;
        art(box(page, 'Art', { x: 0, y: half - bodyHeight * 0.2 - 20, width: width - 40, height: bodyHeight * 0.4 }), entry.data);
        let y = half - bodyHeight * 0.4 - 40;
        const row = (value: string, height: number, size: number, color: Color = WHITE): void => {
            if (value) text(page, value, y - height / 2, width - 60, height, size, color);
            y -= height;
        };
        row(entry.face.name, 90, 64, entry.accent);
        row([entry.face.tier, entry.face.starsText, entry.face.ownerLine].filter(Boolean).join('　'), 70, 44, GOLD);
        const rest = y + half - 20;
        row(texts.SummaryText ?? '', rest * 0.5, 42);
        row(texts.LoreBody ?? '', rest * 0.5, 40, SOFT);
        this._detail = page;
    }
}
