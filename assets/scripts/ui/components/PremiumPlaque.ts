// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumPlaque — marble title plate of the premium kit.
 * Text is a translation key; it shrinks to the css minimum (14 css px), then wraps. Display only: no touch handling.
 */
import { _decorator, Component, Label, Node, Sprite, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { currentScreenCssScale } from '../core/ReadableText';
import { layoutPremiumPlaque } from '../core/PremiumKitLogic';
import { MaterialPlate } from './MaterialPlate';
import { PremiumKit, premiumLabel, premiumSprite, premiumString, PremiumText, refreshPremiumFont } from './PremiumKit';

const { ccclass } = _decorator;

export interface PremiumPlaqueOptions {
    text: PremiumText;
    /** Design units; omitted = the config css width. */
    width?: number;
    /** Wear this material's plate instead of the marble art. */
    material?: string;
    /** Caption size in css px before any node scale; omitted = the skin's size. */
    fontCssPx?: number;
    /** Side inset in texture px; omitted = the marble art's ornaments. */
    sideInset?: number;
}

@ccclass('PremiumPlaque')
export class PremiumPlaque extends Component {
    private _opts: PremiumPlaqueOptions | null = null;
    private _unsubLocale: (() => void) | null = null;
    private _renderSeq = 0;

    static attach(node: Node, options: PremiumPlaqueOptions): PremiumPlaque {
        const plaque = node.getComponent(PremiumPlaque) ?? node.addComponent(PremiumPlaque);
        plaque.setup(options);
        return plaque;
    }

    setup(options: PremiumPlaqueOptions): void {
        this._opts = { ...options };
        if (!this._unsubLocale) this._unsubLocale = services().i18n.onLocaleChanged(() => { void this.refresh(); });
        void this.refresh();
    }

    setText(text: PremiumText): void {
        if (!this._opts) return;
        this._opts = { ...this._opts, text };
        void this.refresh();
    }

    /** Also call after a screen resize: sizes depend on the css scale. */
    async refresh(): Promise<void> {
        const seq = ++this._renderSeq;
        const kit = await PremiumKit.load();
        if (!kit || !this.isValid || !this._opts) return;
        const base = kit.manifest.kit.plaque;
        const side = this._opts.sideInset;
        const spec = side === undefined ? base : { ...base, textInset: [side, base.textInset[1], side, base.textInset[3]] as typeof base.textInset };
        const frame = await kit.frame(spec.skin, spec.texture);
        if (!this.isValid || !this._opts || seq !== this._renderSeq) return;

        const cssScale = currentScreenCssScale();
        const text = premiumString(this._opts.text);
        const fontCss = this._opts.fontCssPx ?? kit.resolver.getLabelStyle(spec.label)?.fontSize ?? spec.minFontCssPx;
        const layout = layoutPremiumPlaque(spec, cssScale, text, fontCss, this._opts.width);
        (this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform))
            .setContentSize(layout.width, layout.height);

        const material = this._opts.material;
        if (!material) {
            const plate = premiumSprite(this.node, 'Plate');
            plate.type = Sprite.Type.SLICED;
            plate.spriteFrame = frame;
            plate.node.getComponent(UITransform)!.setContentSize(layout.width / layout.scale, spec.texture[1]);
            plate.node.setScale(layout.scale, layout.scale, 1);
        }

        const label = premiumLabel(this.node, 'Caption');
        refreshPremiumFont(label);
        kit.styleLabel(label, spec.label);
        label.fontSize = layout.fontSize;
        label.lineHeight = Math.ceil(layout.fontSize * 1.15);
        label.enableWrapText = layout.wrap;
        label.overflow = layout.wrap ? Label.Overflow.CLAMP : Label.Overflow.SHRINK;
        label.string = text;
        const [left, top, right, bottom] = spec.textInset;
        label.node.getComponent(UITransform)!.setContentSize(layout.textWidth, layout.wrap ? layout.height : layout.textHeight);
        label.node.setPosition((left - right) * layout.scale / 2, (bottom - top) * layout.scale / 2, 0);
        // After the caption exists, so the plate inks it.
        if (material) MaterialPlate.attach(this.node, { kind: 'plate', material });
    }

    protected onDestroy(): void {
        this._renderSeq++;
        this._unsubLocale?.();
        this._unsubLocale = null;
    }
}
