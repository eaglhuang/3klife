// @spec-source → 見 docs/cross-reference-index.md
/**
 * MaterialPlate — dresses an existing node (button, chip, panel) in the material of the screen it is on.
 * The node keeps its size, position and touch handlers. Text stays in Labels (engraved by a shadow).
 * Until the art is loaded, or when it is missing, the node keeps its old look.
 * Usage: setMaterialScope(screenRoot, 'porcelain'); MaterialPlate.attach(node, { kind: 'main' });
 */
import { guardPlateLayout } from '../core/PlateSafeLayout';
import { _decorator, Button, Color, Component, Graphics, Label, Layout, Node, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';
import {
    isBoardKind, layoutMaterialSprite, MaterialBoardKind, materialBoardSkin, MaterialKind, MaterialState, materialInk, materialRim, resolveMaterialScope,
} from '../core/MaterialPlateLogic';
import { hidePremiumBackground } from '../core/PremiumPageSkin';
import { currentScreenCssScale } from '../core/ReadableText';
import { PremiumKit, premiumSprite } from './PremiumKit';

const { ccclass } = _decorator;

/** Design units, about 1 css px */
const RIM_WIDTH = 3;

export const MATERIAL_PLATE_NODE = 'MaterialPlate';
/** Drawn plates (info, bubble, bare) live in their own node. */
export const MATERIAL_BOARD_NODE = 'MaterialBoard';

export type PlateKind = MaterialKind | MaterialBoardKind;
/** Speech bubble tail on the left edge; y from the centre, design units. */
export interface BoardTail { y: number; size: number }

export interface MaterialPlateOptions {
    kind: PlateKind;
    tail?: BoardTail;
    /** Overrides the material of the screen scope. */
    material?: string;
    /** Multiplies the art with this colour and replaces the ink (a red confirm button on the same art). */
    tint?: { plate: string; ink: string; shadow: string };
    /** Visual size in design units when it differs from the node (a bigger touch area). */
    width?: number;
    height?: number;
    /** Child names that stay as they are (dots, badges, icons). */
    keep?: readonly string[];
    /** Child names whose sprites are tinted with the ink colour (drawn glyphs). */
    ink?: readonly string[];
    disabled?: boolean;
    /** css px per local unit, when an ancestor is scaled (UxPage painters). Defaults to the screen scale. */
    cssScale?: number;
}

@ccclass('MaterialPlate')
export class MaterialPlate extends Component {
    private _opts: MaterialPlateOptions = { kind: 'sub' };
    private _pressed = false;
    private _listening = false;
    private _seq = 0;
    private _tinted = false;

    static attach(node: Node, options: MaterialPlateOptions): MaterialPlate | null {
        const plate = node.getComponent(MaterialPlate) ?? node.addComponent(MaterialPlate);
        if (!plate) return null;
        plate.setup(options);
        return plate;
    }

    setup(options: MaterialPlateOptions): void {
        this._opts = { ...options };
        this._listen();
        void this.refresh();
    }

    setDisabled(disabled: boolean): void {
        this._opts = { ...this._opts, disabled };
        this._pressed = false;
        void this.refresh();
    }

    /** 底板種類（黃字依最近底板決定字色用） */
    get plateKind(): PlateKind { return this._opts.kind; }

    get state(): MaterialState {
        if (this._opts.disabled) return 'disabled';
        return this._pressed ? 'pressed' : 'normal';
    }

    /** Also call after the screen re-applies its own skin. */
    async refresh(): Promise<void> {
        const id = this._opts.material ?? resolveMaterialScope(this.node);
        if (!id) return;
        const seq = ++this._seq;
        const kit = await PremiumKit.load();
        // The engine nulls the fields of a destroyed component: check before reading any of them.
        if (!kit || !this.node?.isValid) return;
        const spec = tonedMaterial(kit.material(id), this._opts);
        if (!spec) return;
        const state = this.state;
        const kind = this._opts.kind;
        if (isBoardKind(kind)) {
            this._strip(this.node);
            this._layout();
            const flat = materialInk(spec, 'plate', state);
            this._engrave(this.node, hexColor(flat.color), hexColor(flat.shadow), flat.shadowY);
            return;
        }
        const frame = await kit.materialFrame(id, kind, state);
        if (!frame || seq !== this._seq || !this.node?.isValid) return;

        this._strip(this.node);
        const sprite = premiumSprite(this.node, MATERIAL_PLATE_NODE);
        sprite.node.setSiblingIndex(0);
        sprite.type = Sprite.Type.SLICED;
        sprite.spriteFrame = frame;
        const tone = this._opts.tint;
        // Pooled nodes are reused: put the colour back once the tint is gone.
        if (tone || this._tinted) sprite.color = hexColor(tone?.plate ?? '#ffffff');
        this._tinted = !!tone;
        this._layout();

        const ink = materialInk(spec, kind, state);
        const rim = materialRim(ink, kind);
        this._engrave(this.node, hexColor(ink.color), hexColor(ink.shadow), ink.shadowY, rim ? hexColor(rim) : null);
    }

    /** A skin component on a node that was never active adds its Graphics only now: hide it again. */
    protected onEnable(): void {
        if (this._seq > 0) void this.refresh();
    }

    protected onDestroy(): void {
        this._seq++;
    }

    private _layout(): void {
        const transform = this.node.getComponent(UITransform);
        if (!transform) return;
        const kind = this._opts.kind;
        const board = this.node.getChildByName(MATERIAL_BOARD_NODE);
        const plate = this.node.getChildByName(MATERIAL_PLATE_NODE);
        if (board) board.active = isBoardKind(kind);
        if (plate) plate.active = !isBoardKind(kind);
        const width = this._opts.width ?? transform.width;
        const height = this._opts.height ?? transform.height;
        const id = this._opts.material ?? resolveMaterialScope(this.node);
        if (!id || width <= 0 || height <= 0) return;
        if (isBoardKind(kind)) { this._drawBoard(kind, id, transform, width, height); return; }
        if (!plate) return;
        const cssScale = this._opts.cssScale;
        void PremiumKit.load().then((kit) => {
            if (!kit || !plate.isValid) return;
            const region = kit.material(id)?.regions?.[kind];
            // Design units per texture pixel for corners that must not stretch.
            const unit = 1 / (kit.manifest.kit.texturePxPerCssPx * (cssScale ?? currentScreenCssScale()));
            const layout = region
                ? layoutMaterialSprite(region, width, height, unit)
                : slotLayout(plate.getComponent(Sprite)?.spriteFrame ?? null, width, height, unit);
            plate.getComponent(UITransform)!.setContentSize(layout.width, layout.height);
            plate.setScale(layout.scale, layout.scale, 1);
            plate.setPosition(
                (0.5 - transform.anchorX) * transform.width + layout.x,
                (0.5 - transform.anchorY) * transform.height + layout.y, 0);
        });
    }

    private _drawBoard(kind: MaterialBoardKind, material: string, transform: UITransform, width: number, height: number): void {
        let board = this.node.getChildByName(MATERIAL_BOARD_NODE);
        if (!board) {
            board = new Node(MATERIAL_BOARD_NODE);
            board.layer = this.node.layer;
            board.addComponent(UITransform);
            board.addComponent(Graphics);
            this.node.addChild(board);
        }
        board.setSiblingIndex(0);
        board.setPosition((0.5 - transform.anchorX) * transform.width, (0.5 - transform.anchorY) * transform.height, 0);
        const g = board.getComponent(Graphics);
        if (g) drawMaterialBoard(g, { kind, material, state: this.state, width, height, cssScale: this._opts.cssScale, tail: this._opts.tail });
    }

    /** Hides the old skin: own sprite/graphics, skin layers without text, the detached CSS shadow. */
    private _strip(node: Node): void {
        const layout = node.getComponent(Layout);
        // 停用的版面之後可能被重新啟用或直接呼叫 updateLayout：先讓它自己略過底板
        guardPlateLayout(layout);
        if (layout?.enabled) {
            // The plate must not take part in a layout; the content is already placed.
            layout.updateLayout();
            layout.enabled = false;
        }
        if (!node.getComponent(Label)) hidePremiumBackground(node);
        if (node === this.node) {
            const shadow = node.parent?.getChildByName(`${node.name}_CssShadow`);
            if (shadow) shadow.active = false;
        }
        for (const child of node.children) {
            if (child.name === MATERIAL_PLATE_NODE || child.name === MATERIAL_BOARD_NODE || this._opts.keep?.includes(child.name)) continue;
            if (this._opts.ink?.includes(child.name)) continue;
            if (hasLabel(child)) this._strip(child);
            else child.active = false;
        }
    }

    private _engrave(node: Node, color: Color, shadow: Color, shadowY: number, rim: Color | null = null): void {
        const label = node.getComponent(Label);
        if (label) {
            const mode = Label.CacheMode;
            if (mode && label.cacheMode === mode.CHAR) label.cacheMode = mode.NONE;
            label.color = color;
            label.isBold = true;
            label.enableOutline = rim !== null;
            if (rim) { label.outlineColor = rim; label.outlineWidth = RIM_WIDTH; }
            label.enableShadow = true;
            label.shadowColor = shadow;
            label.shadowOffset = new Vec2(0, shadowY);
            label.shadowBlur = 0;
        }
        if (this._opts.ink?.includes(node.name)) tint(node, color);
        for (const child of node.children) {
            if (child.name !== MATERIAL_PLATE_NODE && child.name !== MATERIAL_BOARD_NODE && !this._opts.keep?.includes(child.name)) {
                this._engrave(child, color, shadow, shadowY, rim);
            }
        }
    }

    private _listen(): void {
        if (this._listening) return;
        this._listening = true;
        this.node.on(Node.EventType.SIZE_CHANGED, this._layout, this);
        // Only nodes that already take touches: a new touch listener would start swallowing them.
        if (!this.node.getComponent(Button) && !this.node.hasEventListener?.(Node.EventType.TOUCH_END)) return;
        this.node.on(Node.EventType.TOUCH_START, this._onStart, this);
        this.node.on(Node.EventType.TOUCH_END, this._onRelease, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this._onRelease, this);
    }

    private _onStart(): void { this._press(true); }

    private _onRelease(): void { this._press(false); }

    private _press(pressed: boolean): void {
        if (this._opts.disabled || this._pressed === pressed) return;
        this._pressed = pressed;
        void this.refresh();
    }
}

export interface MaterialBoardDraw {
    kind: MaterialBoardKind; material: string; state: MaterialState; width: number; height: number; cssScale?: number; tail?: BoardTail;
}

/** One closed path, tail included: overlapping shapes would show darker where the fill is translucent. */
export function drawMaterialBoard(g: Graphics, o: MaterialBoardDraw): void {
    const skin = materialBoardSkin(o.material, o.kind, o.state);
    const css = 1 / Math.max(0.01, o.cssScale ?? currentScreenCssScale());
    // 並排的資訊板節點常常貼在一起，各縮一點才分得開
    const [x, y] = [o.width / 2 - (o.kind === 'info' ? 2 * css : 0), o.height / 2];
    const r = Math.min(skin.radius * css, x, y);
    g.clear();
    if (!skin.fill) return;
    g.moveTo(-x + r, y);
    g.lineTo(x - r, y);
    g.quadraticCurveTo(x, y, x, y - r);
    g.lineTo(x, -y + r);
    g.quadraticCurveTo(x, -y, x - r, -y);
    g.lineTo(-x + r, -y);
    g.quadraticCurveTo(-x, -y, -x, -y + r);
    if (o.tail) {
        const half = o.tail.size * 0.7;
        const at = Math.max(-y + r + half, Math.min(y - r - half, o.tail.y));
        g.lineTo(-x, at - half);
        g.lineTo(-x - o.tail.size, at);
        g.lineTo(-x, at + half);
    }
    g.lineTo(-x, y - r);
    g.quadraticCurveTo(-x, y, -x + r, y);
    g.close();
    g.fillColor = new Color(...skin.fill);
    g.fill();
    if (!skin.line) return;
    g.strokeColor = new Color(...skin.line);
    g.lineWidth = css;
    g.stroke();
}

/** Premium-kit slot art has no shadow margin: three-slice art scales by height, nine-slice keeps its corners. */
function slotLayout(frame: SpriteFrame | null, width: number, height: number, unit: number) {
    const threeSlice = !!frame && frame.insetTop === 0 && frame.insetBottom === 0;
    const scale = threeSlice ? height / Math.max(1, frame.originalSize.height) : unit;
    return { scale, width: width / scale, height: height / scale, x: 0, y: 0 };
}

function hasLabel(node: Node): boolean {
    return !!node.getComponent(Label) || node.children.some(hasLabel);
}

function tint(node: Node, color: Color): void {
    const sprite = node.getComponent(Sprite);
    if (sprite) sprite.color = color;
    for (const child of node.children) tint(child, color);
}

function hexColor(hex: string): Color {
    const channel = (at: number): number => parseInt(hex.slice(at, at + 2), 16);
    return new Color(channel(1), channel(3), channel(5), 255);
}

/** The material with the ink of the tinted plate; unchanged without a tint. */
function tonedMaterial<T extends { inks: Record<string, { color: string; shadow: string }> } | null | undefined>(spec: T, opts: MaterialPlateOptions): T {
    const tone = opts.tint;
    if (!spec || !tone) return spec;
    return { ...spec, inks: { ...spec.inks, [opts.kind]: { ...spec.inks[opts.kind], color: tone.ink, shadow: tone.shadow } } };
}
