// @spec-source → 見 docs/cross-reference-index.md
/**
 * MaterialPlate — dresses an existing node (button, chip, panel) in the material of the screen it is on.
 * The node keeps its size, position and touch handlers. Text stays in Labels (engraved by a shadow).
 * Until the art is loaded, or when it is missing, the node keeps its old look.
 * Usage: setMaterialScope(screenRoot, 'porcelain'); MaterialPlate.attach(node, { kind: 'main' });
 */
import { _decorator, Button, Color, Component, Label, Layout, Node, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';
import {
    layoutMaterialSprite, MaterialKind, MaterialState, materialInk, resolveMaterialScope,
} from '../core/MaterialPlateLogic';
import { hidePremiumBackground } from '../core/PremiumPageSkin';
import { currentScreenCssScale } from '../core/ReadableText';
import { PremiumKit, premiumSprite } from './PremiumKit';

const { ccclass } = _decorator;

export const MATERIAL_PLATE_NODE = 'MaterialPlate';

export interface MaterialPlateOptions {
    kind: MaterialKind;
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
        const spec = tonedMaterial(kit?.material(id), this._opts);
        if (!kit || !spec || !this.node?.isValid) return;
        const state = this.state;
        const frame = await kit.materialFrame(id, this._opts.kind, state);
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

        const ink = materialInk(spec, this._opts.kind, state);
        this._engrave(this.node, hexColor(ink.color), hexColor(ink.shadow), ink.shadowY);
    }

    protected onDestroy(): void {
        this._seq++;
    }

    private _layout(): void {
        const plate = this.node.getChildByName(MATERIAL_PLATE_NODE);
        const transform = this.node.getComponent(UITransform);
        if (!plate || !transform) return;
        const width = this._opts.width ?? transform.width;
        const height = this._opts.height ?? transform.height;
        const id = this._opts.material ?? resolveMaterialScope(this.node);
        if (!id || width <= 0 || height <= 0) return;
        void PremiumKit.load().then((kit) => {
            if (!kit || !plate.isValid) return;
            const region = kit.material(id)?.regions?.[this._opts.kind];
            // Design units per texture pixel for corners that must not stretch.
            const unit = 1 / (kit.manifest.kit.texturePxPerCssPx * (this._opts.cssScale ?? currentScreenCssScale()));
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

    /** Hides the old skin: own sprite/graphics, skin layers without text, the detached CSS shadow. */
    private _strip(node: Node): void {
        const layout = node.getComponent(Layout);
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
            if (child.name === MATERIAL_PLATE_NODE || this._opts.keep?.includes(child.name)) continue;
            if (this._opts.ink?.includes(child.name)) continue;
            if (hasLabel(child)) this._strip(child);
            else child.active = false;
        }
    }

    private _engrave(node: Node, color: Color, shadow: Color, shadowY: number): void {
        const label = node.getComponent(Label);
        if (label) {
            const mode = Label.CacheMode;
            if (mode && label.cacheMode === mode.CHAR) label.cacheMode = mode.NONE;
            label.color = color;
            label.isBold = true;
            label.enableOutline = false;
            label.enableShadow = true;
            label.shadowColor = shadow;
            label.shadowOffset = new Vec2(0, shadowY);
            label.shadowBlur = 0;
        }
        if (this._opts.ink?.includes(node.name)) tint(node, color);
        for (const child of node.children) {
            if (child.name !== MATERIAL_PLATE_NODE && !this._opts.keep?.includes(child.name)) {
                this._engrave(child, color, shadow, shadowY);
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
