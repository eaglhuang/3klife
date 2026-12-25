// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603)；配色 2026-12-25 使用者定案「丙」
/**
 * MarblePanelSkin — 胡桃木框＋白大理石面板（九宮格圖），墊在任何節點的最底層。只管外觀。
 *
 * Unity 對照：Image（Sliced）底圖 Prefab。
 */
import { Node, Sprite, SpriteFrame, UITransform, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { hidePremiumBackground } from './PremiumPageSkin';
import { currentScreenCssScale } from './ReadableText';

const PANEL_ART = 'ui/premium/panel_marble_walnut';
/** 圖是每 1 CSS 點 3 像素；圓角（含木框）14 點 */
const ART_PX_PER_CSS = 3;
const ART_CORNER_PX = 42;
const HOLDER = 'MarblePanel';

let art: Promise<SpriteFrame | null> | null = null;

function panelFrame(): Promise<SpriteFrame | null> {
    art ??= services().resource.loadSpriteFrame(PANEL_ART).then((frame: SpriteFrame) => {
        frame.insetLeft = frame.insetRight = frame.insetTop = frame.insetBottom = ART_CORNER_PX;
        return frame;
    }).catch(() => null);
    return art;
}

/** 圖載不到就保留節點原本的底色 */
export async function dressMarblePanel(node: Node | null | undefined): Promise<void> {
    const frame = await panelFrame();
    if (!frame || !node?.isValid) return;
    node.getComponent(Widget)?.updateAlignment();
    const size = node.getComponent(UITransform);
    if (!size) return;
    hidePremiumBackground(node);
    let holder = node.getChildByName(HOLDER);
    if (!holder) {
        holder = new Node(HOLDER);
        holder.layer = node.layer;
        holder.parent = node;
        holder.addComponent(UITransform);
        holder.addComponent(Sprite);
    }
    holder.setSiblingIndex(0);
    const sprite = holder.getComponent(Sprite)!;
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.type = Sprite.Type.SLICED;
    sprite.spriteFrame = frame;
    const scale = 1 / (ART_PX_PER_CSS * currentScreenCssScale());
    holder.getComponent(UITransform)!.setContentSize(size.width / scale, size.height / scale);
    holder.setScale(scale, scale, 1);
}
