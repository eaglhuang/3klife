// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §10 候選
/**
 * SortieDeckSheet — 編制頁選虎符的面板：可捲動、可依兵種篩選，卡面走戰場同一套 TallyCardPainter。
 * 只負責畫面與觸碰；誰推薦、為什麼由 SortieSetupController 給。
 */
import { Button, Color, Label, Mask, Node, ScrollView, UITransform, Vec3 } from 'cc';
import { sortieDeckSheetLayout } from '../core/SortieSheetLayout';
import type { SortieDeckCell } from '../core/SortieSetupController';
import { dressPremiumPlate } from '../core/PremiumPageSkin';
import { TroopTypeBadge } from '../shared/TroopTypeBadge';
import { MaterialPlate } from './MaterialPlate';
import { SortieSheet } from './SortieSheets';
import { TallyVerdictTag } from './TallyVerdictTag';

const TITLE = new Color(122, 77, 16, 255);
const INK = new Color(44, 38, 34, 255);
const TAG_FONT = 36;

export interface SortieDeckSheetView { title: string; hint: string; allLabel: string; doneLabel: string; filter: string | null; cells: readonly SortieDeckCell[]; verdictText(cell: SortieDeckCell): string }
export interface SortieDeckSheetEvents { onToggle(cell: SortieDeckCell): void; onReason(cell: SortieDeckCell): void; onFilter(unitType: string | null): void; onDone(): void; paint(host: Node, cell: SortieDeckCell): void }

export class SortieDeckSheet extends SortieSheet {
    private readonly _box: ReturnType<typeof sortieDeckSheetLayout>;
    private readonly _title: Label;
    private readonly _hint: Label;
    private readonly _done: Label;
    private readonly _filters: Label[];
    private readonly _content: Node;
    private readonly _scroll: ScrollView;
    private readonly _cells = new Map<string, Node>();
    private _view: SortieDeckSheetView | null = null;

    constructor(card: Node, private readonly _types: readonly string[], private readonly _events: SortieDeckSheetEvents) {
        super(card, 'SortieDeckSheet', () => _events.onDone());
        const box = this._box = sortieDeckSheetLayout(this.width, this.height, _types.length + 1);
        this.panel(box.panel);
        this._title = this.label(this.node, 'Title', box.title, 52, TITLE);
        this._hint = this.label(this.node, 'Hint', box.hint, 40, INK);
        this._hint.enableWrapText = true;
        this._done = this.button('BtnDeckDone', box.done, 52, () => _events.onDone());
        this._filters = box.filters.map((r, i) => this.button(`BtnDeckFilter${i}`, r, 42, () => _events.onFilter(i === 0 ? null : _types[i - 1])));
        _types.forEach((type, i) => {
            const host = this._filters[i + 1].node.parent!;
            const icon = new Node('TroopIcon');
            icon.layer = host.layer;
            icon.parent = host;
            icon.addComponent(UITransform).setContentSize(84, 84);
            TroopTypeBadge.mount(icon, { size: 84 }).setType(type);
        });
        const view = this.child(this.node, 'Grid', box.grid);
        view.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        this._content = new Node('Content');
        this._content.layer = view.layer;
        this._content.parent = view;
        this._content.addComponent(UITransform).setAnchorPoint(0.5, 1);
        this._scroll = view.addComponent(ScrollView);
        this._scroll.content = this._content;
        this._scroll.horizontal = false;
        this._scroll.vertical = true;
    }

    show(view: SortieDeckSheetView): void {
        const filterChanged = this._view?.filter !== view.filter || !this.isOpen;
        this._view = view;
        this._title.string = view.title;
        this._hint.string = view.hint;
        this._done.string = view.doneLabel;
        void dressPremiumPlate(this._done.node.parent, 'secondary');
        this._filters.forEach((label, i) => {
            label.string = i === 0 ? view.allLabel : '';
            const on = view.filter === (i === 0 ? null : this._types[i - 1]);
            const host = label.node.parent!;
            MaterialPlate.attach(host, { kind: 'sub', material: on ? 'titan' : 'porcelain', keep: ['TroopIcon'] });
            host.getChildByName('TroopIcon')?.setSiblingIndex(host.children.length - 1);
        });
        this._layoutCells(view);
        this.front();
        if (filterChanged) this._scroll.scrollToTop(0);
    }

    private _layoutCells(view: SortieDeckSheetView): void {
        const { cell, grid } = this._box;
        const rows = Math.ceil(view.cells.length / cell.columns);
        this._content.getComponent(UITransform)!.setContentSize(grid.w, Math.max(grid.h, rows * (cell.h + cell.gap) + cell.gap));
        if (!this.isOpen || this._content.position.y === 0) this._content.setPosition(new Vec3(0, grid.h / 2, 0));
        const shown = new Set(view.cells.map((c) => c.cardId));
        for (const [id, node] of this._cells) node.active = shown.has(id);
        view.cells.forEach((data, i) => {
            const node = this._cells.get(data.cardId) ?? this._createCell(data);
            node.setPosition(
                -grid.w / 2 + cell.w / 2 + (i % cell.columns) * (cell.w + cell.gap),
                -cell.gap - cell.h / 2 - Math.floor(i / cell.columns) * (cell.h + cell.gap), 0);
            TallyVerdictTag.show(node, data.verdict, view.verdictText(data), TAG_FONT, () => this._events.onReason(this._current(data.cardId)));
            TallyVerdictTag.pick(node, data.selected);
        });
    }

    private _current(cardId: string): SortieDeckCell {
        return this._view!.cells.find((c) => c.cardId === cardId)!;
    }

    private _createCell(data: SortieDeckCell): Node {
        const { cell } = this._box;
        const node = new Node(`Deck_${data.cardId}`);
        node.layer = this._content.layer;
        node.parent = this._content;
        node.addComponent(UITransform).setContentSize(cell.w, cell.h);
        const face = new Node('TallyCard');
        face.layer = node.layer;
        face.parent = node;
        face.addComponent(UITransform).setContentSize(cell.w, cell.h);
        node.addComponent(Button);
        node.on(Button.EventType.CLICK, () => this._events.onToggle(this._current(data.cardId)));
        this._events.paint(face, data);
        this._cells.set(data.cardId, node);
        return node;
    }
}
