// @spec-source → 內政新畫面設計（PROG-2-12384）
/**
 * GeneralPickerSheet — 共用「下方選人列」：從畫面下方滑出，左右滑大頭挑人，上方看比較與他說的話。
 *
 * 只管顯示與點擊：排序、能不能派、台詞、按鈕做什麼都由呼叫端決定，文字也由呼叫端先翻譯好。
 * 名額已滿要「換誰下來」時，呼叫端把 rows 換成現任的人再呼叫 show() 即可。
 * 頭像列用固定數量的格子輪流使用，只載入看得到的加左右各 2 位。
 *
 * Unity 對照：底部彈出的 Panel 加 ScrollRect＋物件池。
 */
import { BlockInputEvents, Color, EventTouch, Graphics, Label, Mask, Node, ScrollView, Tween, tween, UITransform, Vec2, Vec3 } from 'cc';
import type { GeneralPickerHandlers, GeneralPickerRow, GeneralPickerView } from '../core/GeneralPickerLayout';
import {
    PickerLayout, PickerRect, pickerButtonRects, pickerContentWidth, pickerLayout, pickerPoolSize, pickerRevealOffset, pickerVisibleRange,
} from '../core/GeneralPickerLayout';
import { services } from '../../core/managers/ServiceLoader';
import { GeneralRingAvatar } from './GeneralRingAvatar';
import { AvatarFrame } from './AvatarFrame';
import { isAvatarFramePickerEnabled, pickerCellAvatarKind, pickerCellFrameView, PickerCellAvatarKind } from '../core/AvatarFrameModel';

interface Cell {
    node: Node;
    bg: Graphics;
    /** 旗標關閉時使用；開啟時為 null */
    avatar: GeneralRingAvatar | null;
    /** 旗標開啟時使用 AvatarFrame；關閉時為 null */
    frame: AvatarFrame | null;
    name: Label;
    status: Label;
    index: number;
}

interface ButtonNode { node: Node; bg: Graphics; label: Label; id: string; disabled: boolean }

const SLIDE_SECONDS = 0.2;
const C = {
    shade: '#000000a6', sheet: '#2f1e15', edge: '#c8963c', title: '#f6e7c4', sub: '#c9ae80', after: '#ffe9a8',
    better: '#7fe08a', side: '#2f7a3c', worse: '#ff9a86', bubble: '#f8ebcb', ink: '#33200e', rank: '#8a5a24',
    gold: '#e2b44e', goldEdge: '#ffe9a8', dark: '#4a2f22', darkEdge: '#a9854a', off: '#5a524c', offText: '#b5aca2',
    cell: '#3c2a21', cellOn: '#5b4527', cellEdge: '#ffe08a', busy: '#f0a07a',
};
const hex = (value: string): Color => new Color().fromHEX(value);

/** 清掉格子上的頭像（兩種元件只會有一個存在） */
const clearCellAvatar = (cell: Cell): void => {
    cell.avatar?.clear();
    cell.frame?.clear();
};

export class GeneralPickerSheet {
    public readonly node: Node;
    private readonly _parent: Node;
    private readonly _shade: Graphics;
    private readonly _sheet: Node;
    private readonly _sheetBg: Graphics;
    private readonly _title: Label;
    private readonly _now: Label;
    private readonly _before: Label;
    private readonly _after: Label;
    private readonly _diff: Label;
    private readonly _speaker: GeneralRingAvatar;
    /** 名單格子用哪種頭像元件；建構時讀一次，預設關（沿用 GeneralRingAvatar） */
    private readonly _cellKind: PickerCellAvatarKind = pickerCellAvatarKind(isAvatarFramePickerEnabled());
    private readonly _bubble: Graphics;
    private readonly _speakerName: Label;
    private readonly _speakerRank: Label;
    private readonly _speakerSide: Label;
    private readonly _line: Label;
    private readonly _buttons: ButtonNode[] = [];
    private readonly _scroll: ScrollView;
    private readonly _content: Node;
    private readonly _cells: Cell[] = [];
    private _layout: PickerLayout = pickerLayout(1920, 886);
    private _view: GeneralPickerView | null = null;
    private _handlers: GeneralPickerHandlers | null = null;

    constructor(parent: Node) {
        this._parent = parent;
        this.node = this._child('GeneralPickerSheet', parent);
        this.node.addComponent(BlockInputEvents);
        this._shade = this._child('Shade', this.node).addComponent(Graphics);
        this._shade.node.on(Node.EventType.TOUCH_END, () => this._handlers?.onClose());
        this._sheet = this._child('Sheet', this.node);
        this._sheet.addComponent(BlockInputEvents);
        this._sheetBg = this._child('Bg', this._sheet).addComponent(Graphics);
        this._title = this._label('Title', this._sheet, 42, C.title, 'left', true);
        this._now = this._label('Now', this._sheet, 26, C.sub, 'left');
        this._before = this._label('Before', this._sheet, 32, C.title, 'left');
        this._after = this._label('After', this._sheet, 48, C.after, 'left', true);
        this._diff = this._label('Diff', this._sheet, 32, C.better, 'left', true);
        for (const label of [this._before, this._after, this._diff]) label.overflow = Label.Overflow.NONE;
        this._bubble = this._child('Bubble', this._sheet).addComponent(Graphics);
        this._bubble.node.on(Node.EventType.TOUCH_END, () => {
            const id = this._view?.speech?.recommendId;
            if (id) { this._handlers?.onSelect(id); return; }
            services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.domestic.pick.noBetter', '目前沒有更擅長的人選'), duration: 2 });
        });
        this._speakerName = this._label('Name', this._bubble.node, 32, C.ink, 'left', true);
        this._speakerRank = this._label('Rank', this._bubble.node, 26, C.rank, 'left');
        this._speakerSide = this._label('Side', this._bubble.node, 28, C.side, 'left', true);
        for (const label of [this._speakerName, this._speakerRank, this._speakerSide]) label.overflow = Label.Overflow.NONE;
        this._line = this._label('Line', this._bubble.node, 32, C.ink, 'left');
        this._line.enableWrapText = true;
        this._speaker = new GeneralRingAvatar(this._sheet, 170, 'Speaker');

        const list = this._child('List', this._sheet);
        const viewport = this._child('Viewport', list);
        viewport.addComponent(Mask);
        this._content = this._child('Content', viewport);
        this._content.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
        this._scroll = list.addComponent(ScrollView);
        this._scroll.content = this._content;
        this._scroll.horizontal = true;
        this._scroll.vertical = false;
        this._scroll.inertia = true;
        this._scroll.elastic = true;
        list.on(ScrollView.EventType.SCROLLING, () => this._refreshCells(false));
        parent.on(Node.EventType.SIZE_CHANGED, this._onResize, this);
        this.node.active = false;
    }

    public get isOpen(): boolean {
        return this.node.active;
    }

    /** 開啟或更新內容；已開著時保留捲動位置，換選另一位時捲到看得見 */
    public show(view: GeneralPickerView, handlers: GeneralPickerHandlers): void {
        const opening = !this.node.active;
        const keep = opening ? 0 : this._offset();
        const moved = opening || view.selectedId !== this._view?.selectedId;
        this._view = view;
        this._handlers = handlers;
        this.node.active = true;
        if (opening) this.node.setSiblingIndex(this._parent.children.length - 1);
        this._render(keep, moved);
        if (opening) this._slideIn();
    }

    public close(): void {
        // A destroyed node keeps active=true but its components are gone
        if (this.node.isValid === false || !this.node.active) return;
        Tween.stopAllByTarget(this._sheet);
        this._scroll.stopAutoScroll();
        this._speaker.clear();
        for (const cell of this._cells) {
            cell.index = -1;
            clearCellAvatar(cell);
        }
        this._view = null;
        this._handlers = null;
        this.node.active = false;
    }

    public destroy(): void {
        this.close();
        if (this._parent.isValid) this._parent.off(Node.EventType.SIZE_CHANGED, this._onResize, this);
        if (this.node.isValid !== false) this.node.destroy();
    }

    private _onResize(): void {
        if (this._view) this._render(0, true);
    }

    private _render(offset: number, reveal: boolean): void {
        const view = this._view!;
        const size = this._parent.getComponent(UITransform)!.contentSize;
        const L = this._layout = pickerLayout(size.width, size.height);
        this.node.getComponent(UITransform)!.setContentSize(size.width, size.height);
        this._shade.node.getComponent(UITransform)!.setContentSize(size.width, size.height);
        this._box(this._shade, size.width, size.height, 0, C.shade);
        Tween.stopAllByTarget(this._sheet);
        this._sheet.setScale(L.scale, L.scale, 1);
        this._sheet.getComponent(UITransform)!.setContentSize(L.w, L.h);
        this._sheet.setPosition(0, (L.h * L.scale - size.height) / 2, 0);
        // 下緣多畫一截藏住下方圓角
        this._sheetBg.clear();
        this._sheetBg.fillColor = hex(C.sheet);
        this._sheetBg.strokeColor = hex(C.edge);
        this._sheetBg.lineWidth = 4;
        this._sheetBg.roundRect(-L.w / 2 - 4, -L.h / 2 - 48, L.w + 8, L.h + 48, 36);
        this._sheetBg.fill();
        this._sheetBg.stroke();

        this._title.string = view.title;
        this._place(this._title.node, L.title);
        this._now.string = view.now;
        // 沒有比較數字時，小字借用那塊位置：橫式可折成兩行，直式移到標題右邊
        const free = !view.compare;
        this._now.enableWrapText = free && !L.portrait;
        this._place(this._now.node, !free ? L.now : L.portrait ? { ...L.compare, y: L.title.y, h: L.title.h } : { ...L.now, h: L.compare.y + L.compare.h - L.now.y });
        this._renderCompare();
        this._renderSpeech();
        this._renderButtons();

        const list = this._scroll.node;
        this._place(list, L.list);
        this._content.parent!.getComponent(UITransform)!.setContentSize(L.list.w, L.list.h);
        const count = view.rows.length;
        this._content.getComponent(UITransform)!.setContentSize(pickerContentWidth(L, count), L.list.h);
        const index = view.rows.findIndex((row) => row.id === view.selectedId);
        this._scroll.stopAutoScroll();
        const max = pickerContentWidth(L, count) - L.list.w;
        this._setOffset(reveal && index >= 0 ? pickerRevealOffset(L, count, offset, index) : Math.max(0, Math.min(max, offset)));
        this._refreshCells(true);
    }

    private _renderCompare(): void {
        const { compare } = this._view!;
        const area = this._layout.compare;
        const labels = [this._before, this._after, this._diff];
        for (const label of labels) label.node.active = !!compare;
        if (!compare) return;
        [compare.before, compare.after, compare.diff].forEach((text, i) => { labels[i].string = text; });
        this._diff.color = hex(compare.worse ? C.worse : C.better);
        const widths = labels.map((label) => {
            label.updateRenderData(true);
            return label.node.getComponent(UITransform)!.width;
        });
        const gap = 10;
        const total = widths[0] + widths[1] + widths[2] + gap * 2;
        // 文字較長的語系整組縮小，不互相蓋住
        const fit = Math.min(1, area.w / total);
        let x = this._layout.portrait ? area.x + area.w - total * fit : area.x;
        labels.forEach((label, i) => {
            label.node.setScale(fit, fit, 1);
            label.node.setPosition(x - this._layout.w / 2 + widths[i] * fit / 2, this._layout.h / 2 - area.y - area.h / 2, 0);
            x += (widths[i] + gap) * fit;
        });
    }

    private _renderSpeech(): void {
        const view = this._view!;
        const L = this._layout;
        const row = view.rows.find((item) => item.id === view.selectedId);
        const on = !!row && !!view.speech;
        this._bubble.node.active = on;
        this._speaker.node.active = !!row;
        if (!row) {
            this._speaker.clear();
            return;
        }
        this._place(this._speaker.node, L.avatar);
        this._speaker.resize(L.avatar.w);
        this._speaker.render({ generalId: row.id, tier: row.tier, gain: row.gain, gainText: row.gainText, raising: row.raising });
        if (!on) return;
        const { w, h } = L.bubble;
        this._place(this._bubble.node, L.bubble);
        this._box(this._bubble, w, h, 24, C.bubble);
        this._bubble.moveTo(-w / 2 + 2, 18);
        this._bubble.lineTo(-w / 2 - 18, 0);
        this._bubble.lineTo(-w / 2 + 2, -18);
        this._bubble.close();
        this._bubble.fill();
        this._speakerName.string = row.name;
        this._speakerRank.string = view.speech!.rank;
        this._speakerName.updateRenderData(true);
        this._speakerRank.updateRenderData(true);
        const nameW = this._speakerName.node.getComponent(UITransform)!.width;
        const rankW = this._speakerRank.node.getComponent(UITransform)!.width;
        this._speakerName.node.setPosition(-w / 2 + 26 + nameW / 2, h / 2 - 38, 0);
        this._speakerRank.node.setPosition(-w / 2 + 40 + nameW + rankW / 2, h / 2 - 39, 0);
        this._speakerSide.string = view.speech!.side ?? '';
        this._speakerSide.updateRenderData(true);
        this._speakerSide.node.setPosition(w / 2 - 26 - this._speakerSide.node.getComponent(UITransform)!.width / 2, h / 2 - 38, 0);
        this._line.string = view.speech!.line;
        this._line.node.getComponent(UITransform)!.setContentSize(w - 52, h - 72);
        this._line.node.setPosition(0, -28, 0);
    }

    private _renderButtons(): void {
        const L = this._layout;
        const list = this._view!.buttons.slice(0, 3);
        while (this._buttons.length < list.length) this._buttons.push(this._makeButton());
        const rects = pickerButtonRects(L.buttons, L.buttonGap, list.length);
        this._buttons.forEach((button, i) => {
            const data = list[i];
            button.node.active = !!data;
            if (!data) return;
            button.id = data.id;
            button.disabled = !!data.disabled;
            const { w, h } = rects[i];
            this._place(button.node, rects[i]);
            this._box(button.bg, w, h, 20, data.disabled ? C.off : data.primary ? C.gold : C.dark, data.disabled ? C.offText : data.primary ? C.goldEdge : C.darkEdge);
            button.label.string = data.label;
            button.label.color = hex(data.disabled ? C.offText : data.primary ? C.ink : C.title);
            button.label.node.getComponent(UITransform)!.setContentSize(w - 24, h - 12);
        });
    }

    private _makeButton(): ButtonNode {
        const node = this._child('Button', this._sheet);
        const bg = this._child('Bg', node).addComponent(Graphics);
        const label = this._label('Label', node, 32, C.title, 'center', true);
        label.enableWrapText = true;
        const button: ButtonNode = { node, bg, label, id: '', disabled: false };
        const press = (on: boolean): void => node.setScale(on ? 0.97 : 1, on ? 0.97 : 1, 1);
        node.on(Node.EventType.TOUCH_START, () => { if (!button.disabled) press(true); });
        node.on(Node.EventType.TOUCH_CANCEL, () => press(false));
        node.on(Node.EventType.TOUCH_END, () => {
            press(false);
            if (!button.disabled) this._handlers?.onButton(button.id);
        });
        return button;
    }

    /** 每格固定負責「編號 % 池大小」，捲動時只有換到新編號的格子要重畫 */
    private _refreshCells(force: boolean): void {
        const view = this._view;
        if (!view) return;
        const L = this._layout;
        const count = view.rows.length;
        const pool = pickerPoolSize(L, count);
        while (this._cells.length < pool) this._cells.push(this._makeCell());
        const { first, last } = pickerVisibleRange(L, count, this._offset());
        const used = new Set<Cell>();
        for (let i = first; i <= last; i++) {
            const cell = this._cells[i % pool];
            used.add(cell);
            if (force || cell.index !== i) this._renderCell(cell, i);
        }
        for (const cell of this._cells) {
            if (used.has(cell) || cell.index < 0) continue;
            cell.index = -1;
            cell.node.active = false;
            clearCellAvatar(cell);
        }
    }

    private _renderCell(cell: Cell, index: number): void {
        const { cell: S, listPad } = this._layout;
        const row = this._view!.rows[index];
        const on = row.id === this._view!.selectedId;
        cell.index = index;
        cell.node.active = true;
        cell.node.getComponent(UITransform)!.setContentSize(S.w, S.h);
        cell.node.setPosition(listPad + index * S.pitch + S.w / 2, 0, 0);
        this._box(cell.bg, S.w, S.h, 22, on ? C.cellOn : C.cell, on ? C.cellEdge : undefined);
        if (cell.frame) {
            // 名單格子改用 AvatarFrame：等級數字取將階（與圈數同為 0–5），名字由格子自己的 Label 顯示
            cell.frame.resize(S.avatar);
            cell.frame.node.setPosition(0, S.h / 2 - S.avatarY, 0);
            cell.frame.render(pickerCellFrameView(row));
        } else {
            const avatar = cell.avatar!;
            avatar.resize(S.avatar);
            avatar.node.setPosition(0, S.h / 2 - S.avatarY, 0);
            avatar.render({ generalId: row.id, tier: row.tier, gain: row.gain, gainText: row.gainText, raising: row.raising });
            avatar.setDim(!!row.dim);
        }
        cell.name.string = row.name;
        cell.name.color = hex(row.dim ? C.offText : C.title);
        cell.name.node.setPosition(0, S.h / 2 - S.nameY, 0);
        cell.name.node.getComponent(UITransform)!.setContentSize(S.w - 12, 38);
        cell.status.string = row.status;
        cell.status.color = hex(row.tone === 'busy' ? C.busy : row.tone === 'current' ? C.better : C.sub);
        cell.status.node.setPosition(0, S.h / 2 - S.statusY, 0);
        cell.status.node.getComponent(UITransform)!.setContentSize(S.w - 12, 32);
    }

    private _makeCell(): Cell {
        const node = this._child('Cell', this._content);
        const bg = this._child('Bg', node).addComponent(Graphics);
        const cell: Cell = {
            node, bg,
            avatar: this._cellKind === 'ring' ? new GeneralRingAvatar(node, 134) : null,
            frame: this._cellKind === 'frame' ? new AvatarFrame(node, 134) : null,
            name: this._label('Name', node, 30, C.title, 'center', true),
            status: this._label('Status', node, 25, C.sub, 'center'),
            index: -1,
        };
        node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
            // 滑動中放開不算點選
            if (Vec2.distance(event.getUILocation(), event.getUIStartLocation()) > 12) return;
            const row = this._view?.rows[cell.index];
            if (row) this._handlers?.onSelect(row.id);
        });
        cell.node.active = false; // 備用格輪到才顯示，不然左緣會露出預設文字
        return cell;
    }

    private _offset(): number {
        return -this._content.position.x - this._layout.list.w / 2;
    }

    private _setOffset(offset: number): void {
        this._content.setPosition(-offset - this._layout.list.w / 2, 0, 0);
    }

    private _slideIn(): void {
        const end = this._sheet.position.clone();
        this._sheet.setPosition(end.x, end.y - this._layout.h * this._layout.scale, 0);
        tween(this._sheet).to(SLIDE_SECONDS, { position: new Vec3(end.x, end.y, 0) }, { easing: 'quadOut' }).start();
    }

    private _place(node: Node, rect: Readonly<PickerRect>): void {
        node.getComponent(UITransform)!.setContentSize(rect.w, rect.h);
        node.setPosition(rect.x + rect.w / 2 - this._layout.w / 2, this._layout.h / 2 - rect.y - rect.h / 2, 0);
    }

    private _box(g: Graphics, w: number, h: number, radius: number, fill: string, stroke?: string): void {
        g.clear();
        g.fillColor = hex(fill);
        if (radius > 0) g.roundRect(-w / 2, -h / 2, w, h, radius);
        else g.rect(-w / 2, -h / 2, w, h);
        g.fill();
        if (!stroke) return;
        g.strokeColor = hex(stroke);
        g.lineWidth = 3;
        g.stroke();
    }

    private _label(name: string, parent: Node, size: number, color: string, align: 'left' | 'center', bold = false): Label {
        const label = this._child(name, parent).addComponent(Label);
        label.fontSize = size;
        label.lineHeight = Math.round(size * 1.3);
        label.isBold = bold;
        label.color = hex(color);
        label.horizontalAlign = align === 'left' ? Label.HorizontalAlign.LEFT : Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = false;
        return label;
    }

    private _child(name: string, parent: Node): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }
}
