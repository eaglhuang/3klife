// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumGlassPanel — translucent blue backing of the 'glass' style. Pass `bare: true` for a row
 * (for example an officer list) that keeps its box but draws no backing plate.
 */
import { _decorator, Component, Node, Sprite, UITransform } from 'cc';
import { layoutGlassPanel } from '../core/PremiumKitLogic';
import { PremiumKit, premiumSprite } from './PremiumKit';

const { ccclass } = _decorator;

export interface PremiumGlassPanelOptions {
    /** Design units; omitted = the node keeps its current size. */
    width?: number;
    height?: number;
    /** true = bare row: no backing plate, only the box. Defaults to false. */
    bare?: boolean;
}

@ccclass('PremiumGlassPanel')
export class PremiumGlassPanel extends Component {
    private _bare = false;
    private _renderSeq = 0;

    static attach(node: Node, options: PremiumGlassPanelOptions = {}): PremiumGlassPanel {
        const panel = node.getComponent(PremiumGlassPanel) ?? node.addComponent(PremiumGlassPanel);
        panel.setup(options);
        return panel;
    }

    setup(options: PremiumGlassPanelOptions): void {
        const transform = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
        transform.setContentSize(options.width ?? transform.width, options.height ?? transform.height);
        this._bare = !!options.bare;
        void this.refresh();
    }

    /** Also call after the host node is resized. */
    async refresh(): Promise<void> {
        const seq = ++this._renderSeq;
        const kit = await PremiumKit.load();
        if (!kit || !this.isValid || seq !== this._renderSeq) return;
        const host = this.node.getComponent(UITransform)!;
        const layout = layoutGlassPanel(host.width, host.height, this._bare);
        if (!layout.backed) {
            const existing = this.node.getChildByName('Plate');
            if (existing) existing.active = false;
            return;
        }
        const plate = premiumSprite(this.node, 'Plate');
        plate.node.active = true;
        plate.type = Sprite.Type.SLICED;
        plate.spriteFrame = kit.glassFrame('panel', 'normal');
        plate.node.getComponent(UITransform)!.setContentSize(layout.width, layout.height);
        plate.node.setScale(1, 1, 1);
    }
}
