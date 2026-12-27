// @spec-source → 見 docs/cross-reference-index.md
/** PremiumFrame — hollow gold nine-slice frame laid over a node of any size. */
import { _decorator, Component, Node, Sprite, UITransform } from 'cc';
import { currentScreenCssScale } from '../core/ReadableText';
import { frameEdgeSegments } from '../core/PremiumKitLogic';
import { PREMIUM_TITANIUM_EDGE, PremiumKit, premiumFrameEdges, premiumSprite } from './PremiumKit';
import { PremiumSheen } from './PremiumSheen';

const { ccclass } = _decorator;

@ccclass('PremiumFrame')
export class PremiumFrame extends Component {
    private _style = 'gold';
    private _renderSeq = 0;

    /** The node keeps its current size unless width/height (design units) are given. */
    static attach(node: Node, options: { width?: number; height?: number; style?: string } = {}): PremiumFrame {
        const frame = node.getComponent(PremiumFrame) ?? node.addComponent(PremiumFrame);
        const transform = node.getComponent(UITransform) ?? node.addComponent(UITransform);
        transform.setContentSize(options.width ?? transform.width, options.height ?? transform.height);
        frame._style = options.style ?? 'gold';
        void frame.refresh();
        return frame;
    }

    /** Also call after the host node is resized. */
    async refresh(): Promise<void> {
        const seq = ++this._renderSeq;
        const kit = await PremiumKit.load();
        const spec = kit?.manifest.kit.frames[this._style];
        if (!kit || !spec || !this.isValid) return;
        const spriteFrame = await kit.frame(spec.skin, spec.texture);
        if (!this.isValid || seq !== this._renderSeq) return;
        const host = this.node.getComponent(UITransform)!;
        const scale = 1 / (kit.manifest.kit.texturePxPerCssPx * currentScreenCssScale());
        const sprite = premiumSprite(this.node, 'Frame');
        sprite.type = Sprite.Type.SLICED;
        sprite.spriteFrame = spriteFrame;
        sprite.node.getComponent(UITransform)!.setContentSize(host.width / scale, host.height / scale);
        sprite.node.setScale(scale, scale, 1);
        const sheen = await kit.sheen();
        if (!this.isValid) return;
        if (sheen && sprite.isValid) PremiumSheen.apply(sprite, sheen.material, 'frame');
        // The gold frame art only paints the corners; draw thin titanium lines along the straight sides.
        // Corner border is in texture px; the sprite is scaled by 'scale', so the inset is scaled the same way.
        const cornerInset = Math.max(...kit.border(spec.skin)) * scale;
        const segments = frameEdgeSegments(host.width, host.height, cornerInset, 2);
        premiumFrameEdges(this.node, segments, PREMIUM_TITANIUM_EDGE, 2);
    }
}
