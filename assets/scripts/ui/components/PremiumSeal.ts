// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumSeal — decorative round seal (emblem or badge) of the premium kit.
 * It never fires clicks: it only blocks input underneath it, so a tap on it cannot hit a control behind.
 */
import { _decorator, BlockInputEvents, Component, Label, Node, Sprite, UITransform } from 'cc';
import { currentScreenCssScale } from '../core/ReadableText';
import { layoutPremiumSeal } from '../core/PremiumKitLogic';
import { PremiumKit, premiumLabel, premiumSprite, premiumString, PremiumText, refreshPremiumFont } from './PremiumKit';

const { ccclass } = _decorator;

export interface PremiumSealOptions {
    /** Optional short glyph drawn in the middle. */
    text?: PremiumText;
}

@ccclass('PremiumSeal')
export class PremiumSeal extends Component {
    private _opts: PremiumSealOptions = {};
    private _renderSeq = 0;

    static attach(node: Node, options: PremiumSealOptions = {}): PremiumSeal {
        const seal = node.getComponent(PremiumSeal) ?? node.addComponent(PremiumSeal);
        seal.setup(options);
        return seal;
    }

    setup(options: PremiumSealOptions): void {
        this._opts = { ...options };
        void this.refresh();
    }

    setText(text: PremiumText | undefined): void {
        this._opts = { ...this._opts, text };
        void this.refresh();
    }

    /** Also call after a screen resize: sizes depend on the css scale. */
    async refresh(): Promise<void> {
        const seq = ++this._renderSeq;
        const kit = await PremiumKit.load();
        if (!kit || !this.isValid) return;
        const spec = kit.manifest.kit.seal;
        const frame = await kit.frame(spec.skin, spec.texture);
        if (!this.isValid || seq !== this._renderSeq) return;

        const cssScale = currentScreenCssScale();
        const layout = layoutPremiumSeal(spec, cssScale);
        (this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform))
            .setContentSize(layout.width, layout.height);
        if (layout.blocksTouch && !this.node.getComponent(BlockInputEvents)) this.node.addComponent(BlockInputEvents);

        const plate = premiumSprite(this.node, 'Plate');
        plate.type = Sprite.Type.SIMPLE;
        plate.spriteFrame = frame;
        plate.node.getComponent(UITransform)!.setContentSize(spec.texture[0], spec.texture[1]);
        plate.node.setScale(layout.width / spec.texture[0], layout.height / spec.texture[1], 1);

        const label = premiumLabel(this.node, 'Caption');
        if (!this._opts.text) {
            label.node.active = false;
            return;
        }
        label.node.active = true;
        refreshPremiumFont(label);
        const fontCss = kit.styleLabel(label, spec.label);
        label.fontSize = Math.ceil(Math.max(fontCss, kit.manifest.kit.minFontCssPx) / cssScale);
        label.lineHeight = Math.ceil(label.fontSize * 1.15);
        label.enableWrapText = false;
        label.overflow = Label.Overflow.SHRINK;
        label.string = premiumString(this._opts.text);
        label.node.getComponent(UITransform)!.setContentSize(layout.width, layout.height);
        label.node.setPosition(0, 0, 0);
    }

    protected onDestroy(): void {
        this._renderSeq++;
    }
}
