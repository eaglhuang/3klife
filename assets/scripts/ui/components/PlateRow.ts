// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292)
/**
 * PlateRow — one continuous plate behind a row of nodes (the dock, the resource chips), with thin
 * dividers between neighbours. The plate is a sibling behind the row, so the row's Layout ignores it.
 * Usage: PlateRow.attach(row, { kind: 'plate', solid: ['Sortie'] }).
 */
import { _decorator, Color, Component, Graphics, Layout, Node, UITransform } from 'cc';
import { guardPlateLayout } from '../core/PlateSafeLayout';
import { plateRowLayout, type PlateRowItem } from '../core/MaterialPlateLogic';
import { currentScreenCssScale } from '../core/ReadableText';
import { MATERIAL_BOARD_NODE, MATERIAL_PLATE_NODE, MaterialPlate, type PlateKind } from './MaterialPlate';

const { ccclass } = _decorator;

const DIVIDERS = 'Dividers';
/** Node.EventType.TRANSFORM_CHANGED; the test stand-in has no such entry */
const MOVED = 'transform-changed';
const DIVIDER = new Color(201, 163, 90, 190);

export interface PlateRowOptions {
    kind: PlateKind;
    /** Child names that already look like a button: no divider next to them. */
    solid?: readonly string[];
    /** Space around the items, css px. */
    padX?: number;
    padY?: number;
}

@ccclass('PlateRow')
export class PlateRow extends Component {
    private _opts: PlateRowOptions = { kind: 'plate' };
    private _plate: Node | null = null;
    private _watched = new Set<Node>();
    private _queued = false;

    static attach(row: Node | null | undefined, options: PlateRowOptions): PlateRow | null {
        if (!row) return null;
        const plate = row.getComponent(PlateRow) ?? row.addComponent(PlateRow);
        if (!plate) return null;
        plate._opts = { ...options };
        plate.refresh();
        return plate;
    }

    protected onEnable(): void {
        this.node.on(MOVED, this._queue, this);
        this.node.on(Node.EventType.SIZE_CHANGED, this._queue, this);
        this._queue();
    }

    protected onDisable(): void {
        this.node.off(MOVED, this._queue, this);
        this.node.off(Node.EventType.SIZE_CHANGED, this._queue, this);
        if (this._plate?.isValid) this._plate.active = false;
    }

    protected onDestroy(): void {
        for (const item of this._watched) if (item.isValid) item.off(MOVED, this._queue, this);
        this._watched.clear();
        if (this._plate?.isValid) this._plate.destroy();
    }

    /** The row's own Layout moves its items later in the frame: measure on the next one. */
    private _queue(): void {
        if (this._queued) return;
        this._queued = true;
        this.scheduleOnce(() => { this._queued = false; this.refresh(); }, 0);
    }

    refresh(): void {
        const row = this.node;
        const parent = row.parent;
        if (!parent || !row.isValid) return;
        const items: PlateRowItem[] = [];
        for (const child of row.children) {
            const size = child.getComponent(UITransform);
            if (!size || child.name === MATERIAL_PLATE_NODE || child.name === MATERIAL_BOARD_NODE) continue;
            if (!this._watched.has(child)) {
                this._watched.add(child);
                child.on(MOVED, this._queue, this);
                child.on(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, this._queue, this);
            }
            if (!child.active || size.width <= 0) continue;
            items.push({
                x: child.position.x + (0.5 - size.anchorX) * size.width, y: child.position.y + (0.5 - size.anchorY) * size.height,
                w: size.width, h: size.height, solid: !!this._opts.solid?.includes(child.name),
            });
        }
        const css = 1 / Math.max(0.01, currentScreenCssScale());
        const layout = plateRowLayout(items, (this._opts.padX ?? 4) * css, (this._opts.padY ?? 3) * css);
        if (!layout) {
            if (this._plate?.isValid) this._plate.active = false;
            return;
        }
        const plate = this._ensurePlate(parent);
        plate.active = row.active;
        plate.getComponent(UITransform)?.setContentSize(layout.w, layout.h);
        plate.setPosition(row.position.x + layout.x * row.scale.x, row.position.y + layout.y * row.scale.y, 0);
        plate.setScale(row.scale.x, row.scale.y, 1);
        const at = row.getSiblingIndex();
        const now = plate.getSiblingIndex();
        if (now > at) plate.setSiblingIndex(at);
        else if (now < at - 1) plate.setSiblingIndex(at - 1);
        MaterialPlate.attach(plate, { kind: this._opts.kind, keep: [DIVIDERS] });

        const g = plate.getChildByName(DIVIDERS)?.getComponent(Graphics);
        if (!g) return;
        g.clear();
        g.strokeColor = DIVIDER;
        g.lineWidth = css;
        const half = layout.h * 0.29;
        for (const x of layout.dividers) {
            g.moveTo(x, -half);
            g.lineTo(x, half);
        }
        g.stroke();
    }

    private _ensurePlate(parent: Node): Node {
        if (this._plate?.isValid) return this._plate;
        // 底板掛在父節點上：讓父版面自己略過它；包不了才照沒有底板的樣子排好再停用
        const host = parent.getComponent(Layout);
        if (!guardPlateLayout(host) && host?.enabled) {
            host.updateLayout();
            host.enabled = false;
        }
        const plate = new Node(`${this.node.name}_PlateRow`);
        plate.layer = this.node.layer;
        plate.addComponent(UITransform);
        parent.addChild(plate);
        const dividers = new Node(DIVIDERS);
        dividers.layer = this.node.layer;
        dividers.addComponent(UITransform);
        dividers.addComponent(Graphics);
        plate.addChild(dividers);
        this._plate = plate;
        return plate;
    }
}
