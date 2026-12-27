// @spec-source → PROG-2-10070 子嗣成長事件彈窗；使用者 12/22：手機上改成左右兩顆大按鈕＋示意圖＋頭像
/**
 * ChildGrowthPopupArt — 成長小事彈窗的頭像與示意圖
 *
 * 五維用學府的既有圖示；勾、叉、愛心、銀兩等用向量畫（不另加貼圖）。
 * 節點重用、換事件只重畫，不重建。
 */
import { Color, Graphics, Mask, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import type { ChildGrowthPopupView } from './ChildGrowthPopupController';
import type { GrowthIcon } from './ChildGrowthPopupIcons';
import { borrowGeneralAvatar } from './GeneralAvatarLoader';
import { borrowInto } from './AvatarBorrows';
import type { UITemplateBinder } from './UITemplateBinder';

const STAT_ICON: Partial<Record<GrowthIcon, string>> = {
    strength: 'strength', intelligence: 'intelligence', politics: 'politics', charisma: 'charisma',
};
const PAPER = new Color(255, 246, 220, 255);
const GOLD = new Color(232, 190, 96, 255);
const GREEN = new Color(46, 139, 87, 255);
const RED = new Color(178, 34, 34, 255);
const PINK = new Color(214, 72, 92, 255);
const SILVER = new Color(120, 132, 148, 255);
const BLUE = new Color(62, 112, 178, 255);
const ORANGE = new Color(214, 128, 32, 255);

function child(parent: Node, name: string, size: number): Node {
    let node = parent.getChildByName(name);
    if (!node) {
        node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
    }
    const box = parent.getComponent(UITransform)!;
    // 父節點錨點不一定在中間，換算成父節點的正中央
    node.setPosition(box.width * (0.5 - box.anchorX), box.height * (0.5 - box.anchorY), 0);
    node.getComponent(UITransform)!.setContentSize(size, size);
    return node;
}

function star(g: Graphics, r: number): void {
    for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / 5;
        const d = i % 2 === 0 ? r : r * 0.45;
        if (i === 0) g.moveTo(Math.cos(a) * d, Math.sin(a) * d); else g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    g.close();
    g.fill();
}

function person(g: Graphics, x: number, r: number): void {
    g.circle(x, r * 0.38, r * 0.3);
    g.fill();
    g.moveTo(x - r * 0.48, -r * 0.62);
    g.bezierCurveTo(x - r * 0.48, r * 0.16, x + r * 0.48, r * 0.16, x + r * 0.48, -r * 0.62);
    g.close();
    g.fill();
}

/** 以原點為中心、半徑 r 畫一個示意圖 */
function drawGlyph(g: Graphics, icon: GrowthIcon, r: number): void {
    g.lineCap = Graphics.LineCap.ROUND;
    g.lineJoin = Graphics.LineJoin.ROUND;
    switch (icon) {
        case 'check':
            g.strokeColor = GREEN; g.lineWidth = r * 0.34;
            g.moveTo(-r * 0.68, r * 0.02); g.lineTo(-r * 0.2, -r * 0.48); g.lineTo(r * 0.7, r * 0.52); g.stroke();
            break;
        case 'cross':
            g.strokeColor = RED; g.lineWidth = r * 0.34;
            g.moveTo(-r * 0.54, -r * 0.54); g.lineTo(r * 0.54, r * 0.54);
            g.moveTo(-r * 0.54, r * 0.54); g.lineTo(r * 0.54, -r * 0.54); g.stroke();
            break;
        case 'silver':
            g.fillColor = SILVER; g.circle(0, 0, r * 0.82); g.fill();
            g.fillColor = PAPER; g.rect(-r * 0.26, -r * 0.26, r * 0.52, r * 0.52); g.fill();
            break;
        case 'shard':
            g.fillColor = BLUE;
            g.moveTo(0, r * 0.9); g.lineTo(r * 0.62, r * 0.12); g.lineTo(0, -r * 0.9); g.lineTo(-r * 0.62, r * 0.12); g.close(); g.fill();
            break;
        case 'prestige':
            g.fillColor = ORANGE;
            g.rect(-r * 0.62, -r * 0.85, r * 0.16, r * 1.7); g.fill();
            g.moveTo(-r * 0.46, r * 0.85); g.lineTo(r * 0.8, r * 0.45); g.lineTo(-r * 0.46, r * 0.02); g.close(); g.fill();
            break;
        case 'friend':
            g.fillColor = GREEN; person(g, -r * 0.42, r); person(g, r * 0.42, r);
            break;
        case 'luck':
            g.fillColor = ORANGE; star(g, r * 0.95);
            break;
        default: // heart
            g.fillColor = PINK;
            g.moveTo(0, -r * 0.78);
            g.bezierCurveTo(-r * 1.5, r * 0.2, -r * 0.66, r * 1.1, 0, r * 0.38);
            g.bezierCurveTo(r * 0.66, r * 1.1, r * 1.5, r * 0.2, 0, -r * 0.78);
            g.close(); g.fill();
            break;
    }
}

function disc(node: Node, radius: number): Graphics {
    const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
    g.clear();
    g.fillColor = GOLD; g.circle(0, 0, radius); g.fill();
    g.fillColor = PAPER; g.circle(0, 0, radius - 6); g.fill();
    return g;
}

/** 每個放圖的節點記住最後一次要的圖，慢到的舊圖不會蓋掉新的 */
const wanted = new WeakMap<Node, string>();

function setSprite(holder: Node, key: string, size: number, load: () => Promise<SpriteFrame | null>, cover = false): void {
    if (wanted.get(holder) === key) return;
    wanted.set(holder, key);
    const node = child(holder, 'Pic', size);
    const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = null;
    void load().catch(() => null).then((frame) => {
        if (!frame || !node.isValid || wanted.get(holder) !== key) return;
        sprite.spriteFrame = frame;
        const o = frame.originalSize;
        const fit = cover ? Math.max : Math.min;
        const scale = fit(size / Math.max(1, o.width), size / Math.max(1, o.height));
        node.getComponent(UITransform)!.setContentSize(o.width * scale, o.height * scale);
    });
}

function paintIcon(holder: Node | null | undefined, icon: GrowthIcon | undefined, size: number, withDisc: boolean): void {
    if (!holder) return;
    const glyphNode = child(holder, 'Glyph', size);
    let g = glyphNode.getComponent(Graphics) ?? glyphNode.addComponent(Graphics);
    g.clear();
    if (withDisc) g = disc(glyphNode, size / 2);
    const stat = icon ? STAT_ICON[icon] : undefined;
    if (icon && !stat) drawGlyph(g, icon, withDisc ? size * 0.32 : size * 0.46);
    if (stat) {
        setSprite(holder, stat, withDisc ? size * 0.74 : size, () => services().resource.loadSpriteFrame(`icons/academy/academy_attribute_${stat}`));
    } else {
        wanted.set(holder, '');
        const sprite = holder.getChildByName('Pic')?.getComponent(Sprite);
        if (sprite) sprite.spriteFrame = null;
    }
}

function paintAvatar(holder: Node | null | undefined, generalId: string): void {
    if (!holder) return;
    const size = holder.getComponent(UITransform)!.width;
    disc(child(holder, 'Ring', size), size / 2);
    const clip = child(holder, 'Clip', size - 12);
    if (!clip.getComponent(Mask)) clip.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
    setSprite(clip, generalId, size - 12, () => borrowInto(clip, () => borrowGeneralAvatar(generalId)), true);
}

export function paintChildGrowthArt(binder: UITemplateBinder, art: ChildGrowthPopupView['art']): void {
    paintAvatar(binder.getNode('cgAvatar'), art.childId);
    const badge = binder.getNode('cgParent');
    if (badge) badge.active = !!art.parentId;
    if (art.parentId) paintAvatar(badge, art.parentId);
    for (const id of ['A', 'B'] as const) {
        paintIcon(binder.getNode(`cgEmblem${id}`), art[id].emblem, 168, true);
        for (const n of [1, 2]) paintIcon(binder.getNode(`cgEffectIcon${id}${n}`), art[id].effects[n - 1], 56, false);
    }
}
