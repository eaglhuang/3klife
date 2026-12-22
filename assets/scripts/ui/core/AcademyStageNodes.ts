// @spec-source → 學府訓練畫面重設計規格書.md (doc_spec_1547) §3 色碼（PROG-2-11272）
/**
 * AcademyStageNodes — 修業舞台與演出共用的節點小工具
 *
 * Unity 對照：像一個靜態 UI 工廠（建 Text／Image／Graphics），避免兩支元件各寫一份。
 */
import { Color, Graphics, ImageAsset, Label, Node, Sprite, SpriteFrame, Texture2D, UIOpacity, UITransform } from 'cc';
import { glowPixels, hueRgb, rainbowRingPixels, rayPixels, sparkPixels, type FxPixels } from './AcademyFxPixels';
import { ACADEMY_BOND_RING_CONFIG, type BondRingTier } from '../../core/systems/nurture/AcademyBondRing';

export const STAGE_COLORS = {
    panel: '#1A1E26',
    card: '#252B36',
    text: '#F2EDE4',
    dim: '#9AA3B2',
    gold: '#E8C677',
    bond: '#4EA8DE',
    friend: '#FF8C1A',
    danger: '#E63946',
    good: '#7BD88F',
    ink: '#0E1015',
} as const;

export function colorOf(hex: string, alpha = 255): Color {
    const n = parseInt(hex.slice(1), 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

export function hueColor(hue: number, alpha = 255): Color {
    const [r, g, b] = hueRgb(hue);
    return new Color(r, g, b, alpha);
}

/** 取同名子節點，沒有才建立（重進畫面不重複長節點） */
export function childNode(parent: Node, name: string, width = 0, height = 0): Node {
    let node = parent.getChildByName(name);
    if (!node) {
        node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
    }
    if (width > 0 || height > 0) node.getComponent(UITransform)!.setContentSize(width, height);
    return node;
}

/** outlineHex 為 null 時不加描邊（淺色底的深色字不用描邊） */
export function childLabel(parent: Node, name: string, size: number, hex: string, width = 0, bold = true, outlineHex: string | null = STAGE_COLORS.ink): Label {
    const node = childNode(parent, name);
    let label = node.getComponent(Label);
    if (!label) {
        label = node.addComponent(Label);
        label.fontSize = size;
        label.lineHeight = Math.round(size * 1.2);
        label.isBold = bold;
        if (outlineHex) {
            // Cocos 3.8.2 起描邊改用 Label 自身屬性（LabelOutline 已 deprecated）
            label.enableOutline = true;
            label.outlineColor = colorOf(outlineHex);
            label.outlineWidth = Math.max(2, Math.round(size / 14));
        }
        if (width > 0) {
            node.getComponent(UITransform)!.setContentSize(width, label.lineHeight);
            label.overflow = Label.Overflow.SHRINK;
        }
    }
    label.color = colorOf(hex);
    return label;
}

export function childGraphics(parent: Node, name: string): Graphics {
    const node = childNode(parent, name);
    return node.getComponent(Graphics) ?? node.addComponent(Graphics);
}

/**
 * 教官羈絆圈（頭像外側）：單圈銀灰、雙圈內深金外亮金、彩圈五色分段＋外側金框。
 * 色碼與門檻來自 academy-bond-rings.json（AcademyBondRing）；none 只清空不畫。
 */
export function paintBondRing(g: Graphics, r: number, tier: BondRingTier): void {
    g.clear();
    if (tier === 'none') return;
    const cfg = ACADEMY_BOND_RING_CONFIG;
    const width = Math.max(2, r * 0.07);
    const arc = (radius: number, hex: string, lineWidth: number, from: number, to: number): void => {
        g.strokeColor = colorOf(hex);
        g.lineWidth = lineWidth;
        g.arc(0, 0, radius, from, to, false);
        g.stroke();
    };
    const full = Math.PI * 2;
    if (tier === 'single') {
        arc(r * 1.1, cfg.single.color, width, 0, full);
        return;
    }
    if (tier === 'double') {
        arc(r * 1.1, cfg.double.inner, width, 0, full);
        arc(r * 1.2, cfg.double.outer, width, 0, full);
        return;
    }
    const colors = cfg.rainbow.colors;
    const seg = full / colors.length;
    colors.forEach((c, i) => arc(r * 1.13, c, width * 1.4, -Math.PI / 2 + i * seg, -Math.PI / 2 + (i + 1) * seg));
    arc(r * 1.24, cfg.double.outer, width, 0, full);
}

export function opacityOf(node: Node): UIOpacity {
    return node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
}

export type FxTextureKind = 'glow' | 'spark' | 'ray' | 'ring';

const PIXELS: Record<FxTextureKind, () => FxPixels> = {
    glow: () => glowPixels(), spark: () => sparkPixels(), ray: () => rayPixels(), ring: () => rainbowRingPixels(),
};
const frames: Partial<Record<FxTextureKind, SpriteFrame>> = {};

/** 程式產生的特效貼圖，整個執行期只做一次 */
export function fxFrame(kind: FxTextureKind): SpriteFrame {
    const cached = frames[kind];
    if (cached && cached.isValid) return cached;
    const px = PIXELS[kind]();
    const image = new ImageAsset({ _data: px.data, _compressed: false, width: px.width, height: px.height, format: Texture2D.PixelFormat.RGBA8888 });
    const texture = new Texture2D();
    texture.image = image;
    const frame = new SpriteFrame();
    frame.texture = texture;
    frame.packable = false;
    frames[kind] = frame;
    return frame;
}

export function childSprite(parent: Node, name: string, frame: SpriteFrame | null, width: number, height: number): Sprite {
    const node = childNode(parent, name);
    let sprite = node.getComponent(Sprite);
    if (!sprite) {
        sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.trim = false;
    }
    if (frame) sprite.spriteFrame = frame;
    node.getComponent(UITransform)!.setContentSize(width, height);
    return sprite;
}
