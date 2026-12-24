// @spec-source → 見 docs/cross-reference-index.md
/** PremiumProgressBar — premium kit progress bar with an optional translated caption. */
import { _decorator, Component, Label, Node, Sprite, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { currentScreenCssScale } from '../core/ReadableText';
import { fitPremiumText, layoutPremiumBar } from '../core/PremiumKitLogic';
import { PremiumKit, premiumLabel, premiumSprite, premiumString, PremiumText, refreshPremiumFont } from './PremiumKit';

const { ccclass } = _decorator;

export interface PremiumProgressOptions {
    /** 0..1 */
    ratio: number;
    /** Key of kit.progress.tints in the config (gold / jade / violet). */
    fill?: string;
    /** Ability color as hex; wins over `fill`. */
    color?: string;
    text?: PremiumText;
    width?: number;
    height?: number;
}

@ccclass('PremiumProgressBar')
export class PremiumProgressBar extends Component {
    private _opts: PremiumProgressOptions = { ratio: 0 };
    private _unsubLocale: (() => void) | null = null;
    private _renderSeq = 0;

    static attach(node: Node, options: PremiumProgressOptions): PremiumProgressBar {
        const bar = node.getComponent(PremiumProgressBar) ?? node.addComponent(PremiumProgressBar);
        bar.setup(options);
        return bar;
    }

    setup(options: PremiumProgressOptions): void {
        this._opts = { ...options };
        if (!this._unsubLocale) this._unsubLocale = services().i18n.onLocaleChanged(() => { void this.refresh(); });
        void this.refresh();
    }

    setRatio(ratio: number, text: PremiumText | undefined = this._opts.text): void {
        this._opts = { ...this._opts, ratio, text };
        void this.refresh();
    }

    async refresh(): Promise<void> {
        const seq = ++this._renderSeq;
        const kit = await PremiumKit.load();
        if (!kit || !this.isValid) return;
        const spec = kit.manifest.kit.progress;
        const [trackFrame, fillFrame] = await Promise.all([
            kit.frame(spec.track, spec.texture),
            kit.frame(spec.fill, spec.fillTexture),
        ]);
        if (!this.isValid || seq !== this._renderSeq) return;

        const cssScale = currentScreenCssScale();
        const tint = this._opts.color ?? spec.tints[this._opts.fill ?? 'gold'] ?? spec.tints.gold;
        const layout = layoutPremiumBar(spec, kit.border(spec.fill), this._opts.ratio, cssScale, this._opts.width, this._opts.height);
        (this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform))
            .setContentSize(layout.width, layout.height);

        const track = premiumSprite(this.node, 'Track');
        track.type = Sprite.Type.SLICED;
        track.spriteFrame = trackFrame;
        track.node.getComponent(UITransform)!.setContentSize(layout.trackSpriteWidth, spec.texture[1]);
        track.node.setScale(layout.trackScale, layout.trackScale, 1);

        const fill = premiumSprite(this.node, 'Fill');
        fill.type = Sprite.Type.SLICED;
        fill.spriteFrame = fillFrame;
        fill.color = kit.resolver.resolveColor(tint);
        fill.node.active = layout.fillSpriteWidth > 0;
        const fillTransform = fill.node.getComponent(UITransform)!;
        fillTransform.setAnchorPoint(0, 0.5);
        fillTransform.setContentSize(layout.fillSpriteWidth, layout.fillSpriteHeight);
        fill.node.setScale(layout.fillScale, layout.fillScale, 1);
        fill.node.setPosition(layout.fillX, 0, 0);

        const label = premiumLabel(this.node, 'Caption');
        label.node.active = !!this._opts.text;
        if (!this._opts.text) return;
        refreshPremiumFont(label);
        const tuning = kit.manifest.kit;
        const fontCss = kit.styleLabel(label, spec.label);
        const text = premiumString(this._opts.text);
        const fit = fitPremiumText(text, layout.width, Math.ceil(fontCss / cssScale), Math.ceil(tuning.minFontCssPx / cssScale));
        label.fontSize = fit.fontSize;
        label.lineHeight = Math.ceil(fit.fontSize * 1.15);
        label.enableWrapText = false;
        label.overflow = Label.Overflow.NONE;
        label.string = text;
    }

    protected onDestroy(): void {
        this._unsubLocale?.();
        this._unsubLocale = null;
    }
}
