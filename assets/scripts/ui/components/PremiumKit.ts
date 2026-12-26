// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumKit — shared loading and node helpers of the premium UI kit (royal-blue glass and gold).
 * Skin data goes through UISkinResolver; the config is loaded once and frames are cached.
 */
import { Color, Graphics, JsonAsset, Label, Node, Rect, resources, Size, Sprite, SpriteFrame, Texture2D, UITransform, Vec2 } from 'cc';
import { DEV } from 'cc/env';
import { services } from '../../core/managers/ServiceLoader';
import { LogCategory, UCUFLogger } from '../../core/utils/UCUFLogger';
import { ResolvedButtonSkin, UISkinResolver } from '../core/UISkinResolver';
import {
    glassStateAlphaScale, isPremiumKitManifest, PREMIUM_KIT_SKIN_PATH, PremiumButtonState, PremiumGlassPlateSpec, PremiumKitManifest,
    premiumGlassPlateInput, premiumPlaceholderInput, renderGlassPlate, renderPremiumPlaceholder,
} from '../core/PremiumKitLogic';
import { MaterialKind, MaterialSpec, MaterialState } from '../core/MaterialPlateLogic';
import { DEFAULT_PREMIUM_SHEEN } from '../core/PremiumSheenLogic';
import { PremiumSheen, PremiumSheenAssets } from './PremiumSheen';

const warnedSkins = new Set<string>();

/** Dev builds name the missing art once, so a fallback to colour blocks is never silent. */
export function warnSkinFallback(missing: string): void {
    if (!DEV || warnedSkins.has(missing)) return;
    warnedSkins.add(missing);
    console.warn(`[skin] missing art, using fallback: ${missing}`);
}

export class PremiumKit {
    private static _request: Promise<PremiumKit | null> | null = null;
    private static readonly _icons = new Map<string, Promise<SpriteFrame | null>>();
    private readonly _buttons = new Map<string, Promise<ResolvedButtonSkin | null>>();
    private readonly _placeholders = new Map<string, SpriteFrame>();
    private readonly _glass = new Map<string, SpriteFrame>();
    private readonly _materialFrames = new Map<string, SpriteFrame>();

    private constructor(readonly manifest: PremiumKitManifest, readonly resolver: UISkinResolver) {}

    /** Resolves to null (with a warning) when the config is missing or malformed; a later call retries. */
    static load(): Promise<PremiumKit | null> {
        if (PremiumKit._request) return PremiumKit._request;
        const request = new Promise<PremiumKit | null>((resolve) => {
            resources.load(PREMIUM_KIT_SKIN_PATH, JsonAsset, (err, asset) => {
                const json: unknown = asset?.json;
                if (err || !isPremiumKitManifest(json)) {
                    UCUFLogger.warn(LogCategory.UI, `[PremiumKit] cannot load ${PREMIUM_KIT_SKIN_PATH}`);
                    PremiumKit._request = null;
                    resolve(null);
                    return;
                }
                const resolver = new UISkinResolver();
                resolver.setManifest(json);
                resolve(new PremiumKit(json, resolver));
            });
        });
        PremiumKit._request = request;
        return request;
    }

    /** Icon sprite frames from resources, cached per path; null when the path cannot be loaded. */
    static loadIcon(path: string): Promise<SpriteFrame | null> {
        let icon = PremiumKit._icons.get(path);
        if (!icon) {
            icon = new Promise<SpriteFrame | null>((resolve) => {
                resources.load(path, SpriteFrame, (err, frame) => {
                    if (err || !frame) {
                        UCUFLogger.warn(LogCategory.UI, `[PremiumKit] cannot load icon ${path}`);
                        resolve(null);
                        return;
                    }
                    resolve(frame);
                });
            });
            PremiumKit._icons.set(path, icon);
        }
        return icon;
    }

    material(id: string): MaterialSpec | null {
        return this.manifest.kit.materials?.[id] ?? null;
    }

    /** Plate art of a material; null (with a dev warning) when it cannot be loaded, so the caller keeps its look. */
    async materialFrame(id: string, kind: MaterialKind, state: MaterialState): Promise<SpriteFrame | null> {
        const spec = this.material(id);
        const region = spec?.regions?.[kind];
        const slot = region ? undefined : spec?.slots?.[kind];
        if (slot) {
            const frame = this.manifest.slots[slot]?.kind === 'button-skin'
                ? (await this.resolver.getButtonSkin(slot))?.[state] ?? null
                : await this.resolver.getSpriteFrame(slot);
            if (frame) this._applyBorder(slot, frame);
            else warnSkinFallback(`${id}/${slot}`);
            return frame;
        }
        const path = region?.atlas ?? spec?.atlas;
        if (!path || !region) {
            warnSkinFallback(`${id}/${kind} (not in premium-kit materials)`);
            return null;
        }
        const key = `${id}|${kind}|${state}`;
        const cached = this._materialFrames.get(key);
        if (cached) return cached;
        const atlas = await PremiumKit.loadIcon(path);
        if (!atlas) {
            warnSkinFallback(path);
            return null;
        }
        const [x, y, width, height] = region.states[state];
        const frame = new SpriteFrame();
        frame.reset({
            texture: atlas.texture, rect: new Rect(x, y, width, height), originalSize: new Size(width, height),
            offset: new Vec2(0, 0), isRotate: false, borderTop: region.borderV?.[0] ?? 0, borderBottom: region.borderV?.[1] ?? 0,
            borderLeft: region.border[0], borderRight: region.border[1],
        });
        this._materialFrames.set(key, frame);
        return frame;
    }

    /** null = no sheen (disabled in config or the material failed to load). */
    sheen(): Promise<PremiumSheenAssets | null> {
        const { sharedMaterial, sheen } = this.manifest.kit;
        return PremiumSheen.load(sharedMaterial, { ...DEFAULT_PREMIUM_SHEEN, ...sheen });
    }

    border(slotId: string): [number, number, number, number] {
        const slot = this.manifest.slots[slotId];
        if (slot && (slot.kind === 'sprite-frame' || slot.kind === 'button-skin') && slot.border) return slot.border;
        return [0, 0, 0, 0];
    }

    /** The config border overrides the .meta one, so a texture swap only needs a config change. */
    private _applyBorder(slotId: string, frame: SpriteFrame | null): void {
        if (!frame) return;
        const [top, right, bottom, left] = this.border(slotId);
        frame.insetTop = top;
        frame.insetRight = right;
        frame.insetBottom = bottom;
        frame.insetLeft = left;
    }

    /** size = the config texture size; used only for slots with no path (code placeholder). */
    buttonSkin(slotId: string, size: [number, number]): Promise<ResolvedButtonSkin | null> {
        let skin = this._buttons.get(slotId);
        if (!skin) {
            skin = this.resolver.getButtonSkin(slotId).then((s) => {
                const got: ResolvedButtonSkin = s ?? { normal: null, pressed: null, hover: null, disabled: null, selected: null };
                const pick = (frame: SpriteFrame | null, state: PremiumButtonState) => frame ?? this._placeholderFrame(slotId, size, state);
                const resolved: ResolvedButtonSkin = {
                    normal: pick(got.normal, 'normal'),
                    pressed: pick(got.pressed, 'pressed'),
                    hover: got.hover,
                    disabled: pick(got.disabled, 'disabled'),
                    selected: pick(got.selected, 'selected'),
                    border: got.border,
                };
                if (!s && !resolved.normal) return null;
                [resolved.normal, resolved.pressed, resolved.disabled, resolved.selected].forEach((f) => this._applyBorder(slotId, f));
                return resolved;
            });
            this._buttons.set(slotId, skin);
        }
        return skin;
    }

    /** size = the config texture size; used only when the slot has no path (code placeholder). */
    async frame(slotId: string, size: [number, number]): Promise<SpriteFrame | null> {
        const loaded = await this.resolver.getSpriteFrame(slotId);
        const frame = loaded ?? this._placeholderFrame(slotId, size, 'normal');
        this._applyBorder(slotId, frame);
        return frame;
    }

    /**
     * Code placeholder: a flat token-colored plate (or a thin metal ring) generated at the config size.
     * Cached per slot and state; returns null when the config has no placeholder for the slot.
     */
    private _placeholderFrame(slotId: string, size: [number, number], state: PremiumButtonState): SpriteFrame | null {
        const spec = this.manifest.kit.placeholders[slotId];
        if (!spec) return null;
        warnSkinFallback(`${slotId} (texture missing, code placeholder)`);
        const key = `${slotId}|${state}`;
        const cached = this._placeholders.get(key);
        if (cached) return cached;
        const input = premiumPlaceholderInput(spec, size, state);
        const texture = new Texture2D();
        texture.reset({ width: input.width, height: input.height, format: Texture2D.PixelFormat.RGBA8888 });
        texture.uploadData(renderPremiumPlaceholder(input));
        const frame = new SpriteFrame();
        frame.texture = texture;
        this._placeholders.set(key, frame);
        return frame;
    }

    /**
     * Code-painted translucent plate for the 'glass' style (no texture file). Cached per plate and state;
     * the border comes from the glass config, so the look is tuned in the json only.
     */
    glassFrame(plate: 'panel' | 'secondary', state: PremiumButtonState): SpriteFrame {
        const glass = this.manifest.kit.glass;
        const spec: PremiumGlassPlateSpec = glass[plate];
        const key = `${plate}|${state}`;
        const cached = this._glass.get(key);
        if (cached) return cached;
        const input = premiumGlassPlateInput(spec, spec.texture, glassStateAlphaScale(glass, state));
        const texture = new Texture2D();
        texture.reset({ width: input.width, height: input.height, format: Texture2D.PixelFormat.RGBA8888 });
        texture.uploadData(renderGlassPlate(input));
        const frame = new SpriteFrame();
        frame.texture = texture;
        const [top, right, bottom, left] = spec.border;
        frame.insetTop = top;
        frame.insetRight = right;
        frame.insetBottom = bottom;
        frame.insetLeft = left;
        this._glass.set(key, frame);
        return frame;
    }

    /** Applies color, weight and outline of a label-style slot and returns its font size in css px. */
    styleLabel(label: Label, slotId: string): number {
        const style = this.resolver.getLabelStyle(slotId);
        if (!style) return 0;
        label.color = style.color;
        label.isBold = style.isBold;
        label.enableOutline = !!style.outlineColor && !!style.outlineWidth;
        if (style.outlineColor && style.outlineWidth) {
            label.outlineColor = style.outlineColor;
            label.outlineWidth = style.outlineWidth;
        }
        return style.fontSize;
    }
}

export function premiumChild(parent: Node, name: string): Node {
    const existing = parent.getChildByName(name);
    if (existing) return existing;
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform);
    return node;
}

export function premiumSprite(parent: Node, name: string): Sprite {
    const node = premiumChild(parent, name);
    const existing = node.getComponent(Sprite);
    if (existing) return existing;
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.trim = false;
    sprite.color = Color.WHITE;
    return sprite;
}

export function premiumLabel(parent: Node, name: string): Label {
    const node = premiumChild(parent, name);
    const existing = node.getComponent(Label);
    if (existing) return existing;
    const label = node.addComponent(Label);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    return label;
}

/** Text is always a translation key plus placeholders; zhTW is the fallback while a key is untranslated. */
export interface PremiumText {
    key: string;
    zhTW: string;
    args?: string[];
}

export function premiumString(text: PremiumText): string {
    return services().i18n.tr(text.key, text.zhTW, ...(text.args ?? []));
}

/** Follow the language font, which changes on a locale switch. */
export function refreshPremiumFont(label: Label): void {
    const font = services().i18n.getFont('body');
    label.useSystemFont = !font;
    if (font) label.font = font;
}

/** Titanium tone for the code-drawn edge lines of the gold frame (the frame art has corners only). */
export const PREMIUM_TITANIUM_EDGE = new Color(196, 204, 214, 255);

/** Draws thin straight lines on a child 'Edges' node; segments are centered on the parent anchor. */
export function premiumFrameEdges(parent: Node, segments: Array<[number, number, number, number]>, color: Color, thickness: number): void {
    const node = premiumChild(parent, 'Edges');
    node.setPosition(0, 0, 0);
    const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
    g.clear();
    if (segments.length === 0) return;
    g.strokeColor = color;
    g.lineWidth = thickness;
    for (const [x1, y1, x2, y2] of segments) {
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
    }
    g.stroke();
}
