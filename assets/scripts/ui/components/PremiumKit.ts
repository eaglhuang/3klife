// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumKit — shared loading and node helpers of the premium UI kit (royal-blue glass and gold).
 * Skin data goes through UISkinResolver; the config is loaded once and frames are cached.
 */
import { Color, JsonAsset, Label, Node, resources, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { LogCategory, UCUFLogger } from '../../core/utils/UCUFLogger';
import { ResolvedButtonSkin, UISkinResolver } from '../core/UISkinResolver';
import { isPremiumKitManifest, PREMIUM_KIT_SKIN_PATH, PremiumKitManifest } from '../core/PremiumKitLogic';

export class PremiumKit {
    private static _request: Promise<PremiumKit | null> | null = null;
    private readonly _buttons = new Map<string, Promise<ResolvedButtonSkin | null>>();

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

    buttonSkin(slotId: string): Promise<ResolvedButtonSkin | null> {
        let skin = this._buttons.get(slotId);
        if (!skin) {
            skin = this.resolver.getButtonSkin(slotId).then((s) => {
                if (s) [s.normal, s.pressed, s.disabled, s.selected].forEach((f) => this._applyBorder(slotId, f));
                return s;
            });
            this._buttons.set(slotId, skin);
        }
        return skin;
    }

    async frame(slotId: string): Promise<SpriteFrame | null> {
        const frame = await this.resolver.getSpriteFrame(slotId);
        this._applyBorder(slotId, frame);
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
