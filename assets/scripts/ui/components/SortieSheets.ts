// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §10 候選
/**
 * SortieSheets — 出征編制頁的兩張彈出面板：換將頭像列、更多選單。
 * 只負責畫面與觸碰；資料與規則由 SortieSetupController 給，選人結果交回呼叫端。
 */
import { BlockInputEvents, Button, Color, Graphics, Label, Mask, Node, Sprite, UIOpacity, UITransform } from 'cc';
import { MaterialPlate } from './MaterialPlate';
import { dressMarblePanel } from '../core/MarblePanelSkin';
import { dressPremiumPlate } from '../core/PremiumPageSkin';
import { SortieRosterStrip } from '../core/SortieRosterStrip';
import { sortieMenuLayout, sortiePickSheetLayout, type SheetRect } from '../core/SortieSheetLayout';
import type { SortieMenuId, SortieMenuItem, SortiePickStripCell } from '../core/SortieSetupController';

const TITLE = new Color(122, 77, 16, 255);
const INK = new Color(44, 38, 34, 255);
const META = new Color(94, 85, 74, 255);
const DIM = new Color(8, 10, 16, 160);
const LINE = new Color(200, 186, 160, 255);
/** 暗幕要蓋滿卡片以外的邊 */
const DIM_SIZE = 6000;

export interface SortiePickSheetView { title: string; hint: string; sortLabel: string; clearLabel: string; doneLabel: string; canClear: boolean; cells: readonly SortiePickStripCell[] }
export interface SortiePickSheetEvents { onPick(id: string): void; onInfo(cell: SortiePickStripCell): void; onSort(): void; onClear(): void; onDone(): void }

export class SortieSheet {
    readonly node: Node;
    protected readonly width: number;
    protected readonly height: number;

    constructor(card: Node, name: string, onOutside: () => void) {
        card.getChildByName(name)?.destroy();
        const size = card.getComponent(UITransform)!;
        this.width = size.width;
        this.height = size.height;
        this.node = new Node(name);
        this.node.layer = card.layer;
        this.node.parent = card;
        this.node.addComponent(UITransform).setContentSize(size.width, size.height);
        const dim = this.child(this.node, 'Dim', { x: (size.width - DIM_SIZE) / 2, y: (size.height - DIM_SIZE) / 2, w: DIM_SIZE, h: DIM_SIZE });
        const g = dim.addComponent(Graphics);
        g.fillColor = DIM;
        g.rect(-DIM_SIZE / 2, -DIM_SIZE / 2, DIM_SIZE, DIM_SIZE);
        g.fill();
        dim.addComponent(BlockInputEvents);
        dim.on(Node.EventType.TOUCH_END, onOutside);
        this.node.active = false;
    }

    get isOpen(): boolean { return this.node.isValid && this.node.active; }

    close(): void { if (this.node.isValid) this.node.active = false; }

    protected front(): void {
        this.node.active = true;
        this.node.setSiblingIndex(this.node.parent!.children.length - 1);
    }

    protected child(parent: Node, name: string, r: SheetRect): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform).setContentSize(r.w, r.h);
        node.setPosition(r.x + r.w / 2 - this.width / 2, this.height / 2 - r.y - r.h / 2, 0);
        return node;
    }

    protected label(parent: Node, name: string, r: SheetRect, font: number, color: Color, align = Label.HorizontalAlign.LEFT): Label {
        const label = this.child(parent, name, r).addComponent(Label);
        label.fontSize = font;
        label.lineHeight = Math.round(font * 1.25);
        label.color = color;
        label.isBold = font >= 40;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = align;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.string = '';
        return label;
    }

    protected button(name: string, r: SheetRect, font: number, onClick: () => void): Label {
        const node = this.child(this.node, name, r);
        node.addComponent(Button);
        node.on(Button.EventType.CLICK, onClick);
        const text = new Node('Text');
        text.layer = node.layer;
        text.parent = node;
        text.addComponent(UITransform).setContentSize(r.w * 0.88, r.h * 0.8);
        const label = text.addComponent(Label);
        label.fontSize = font;
        label.lineHeight = Math.round(font * 1.25);
        label.color = INK;
        label.isBold = true;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        return label;
    }

    protected panel(r: SheetRect): Node {
        const node = this.child(this.node, 'Panel', r);
        node.addComponent(Sprite);
        node.addComponent(BlockInputEvents);
        void dressMarblePanel(node);
        return node;
    }
}

/** 換將：底部一排可左右滑的頭像，下面只有「清空」與「完成」 */
export class SortiePickSheet extends SortieSheet {
    private readonly _strip: SortieRosterStrip;
    private readonly _labels: Record<'title' | 'hint' | 'sort' | 'clear' | 'done', Label>;

    constructor(card: Node, events: SortiePickSheetEvents) {
        super(card, 'SortiePickSheet', () => events.onDone());
        const box = sortiePickSheetLayout(this.width, this.height);
        this.panel(box.panel);
        const view = this.child(this.node, 'Strip', box.strip);
        view.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        this._strip = new SortieRosterStrip(view, (cell) => { if (cell.pickable) events.onPick(cell.id); else events.onInfo(cell); }, (cell) => events.onInfo(cell));
        this._labels = {
            title: this.label(this.node, 'Title', box.title, 52, TITLE),
            hint: this.label(this.node, 'Hint', box.hint, 38, META),
            sort: this.button('BtnPickSort', box.sort, 40, () => events.onSort()),
            clear: this.button('BtnPickClear', box.clear, 48, () => events.onClear()),
            done: this.button('BtnPickDone', box.done, 52, () => events.onDone()),
        };
    }

    show(view: SortiePickSheetView): void {
        const l = this._labels;
        l.title.string = view.title;
        l.hint.string = view.hint;
        l.sort.string = view.sortLabel;
        l.clear.string = view.clearLabel;
        l.done.string = view.doneLabel;
        this.front();
        const clear = l.clear.node.parent!;
        clear.getComponent(Button)!.interactable = view.canClear;
        MaterialPlate.attach(clear, { kind: 'sub', material: 'porcelain', disabled: !view.canClear });
        MaterialPlate.attach(l.sort.node.parent!, { kind: 'sub', material: 'porcelain' });
        void dressPremiumPlate(l.done.node.parent, 'secondary');
        this._strip.setCells(view.cells);
    }

    override close(): void {
        super.close();
        this._strip.releaseAvatars();
    }
}

/** 更多：不常用的功能一行一項 */
export class SortieMoreMenu extends SortieSheet {
    constructor(card: Node, items: readonly SortieMenuItem[], onSelect: (id: SortieMenuId) => void, onBlocked: (item: SortieMenuItem) => void) {
        super(card, 'SortieMoreMenu', () => this.close());
        const box = sortieMenuLayout(this.width, this.height, items.length);
        this.panel(box.panel);
        items.forEach((item, i) => {
            const r = box.rows[i];
            const label = this.button(`BtnMenu_${item.id}`, r, 44, () => {
                this.close();
                if (item.enabled) onSelect(item.id); else onBlocked(item);
            });
            label.string = item.label;
            label.horizontalAlign = Label.HorizontalAlign.LEFT;
            const row = label.node.parent!;
            if (!item.enabled) row.addComponent(UIOpacity).opacity = 110;
            if (i === items.length - 1) return;
            const g = row.addComponent(Graphics);
            g.strokeColor = LINE;
            g.lineWidth = 2;
            g.moveTo(-r.w / 2, -r.h / 2);
            g.lineTo(r.w / 2, -r.h / 2);
            g.stroke();
        });
        this.front();
    }
}
